"""SbL – Engine: entscheidet pro Zone, wann Licht an- und ausgeht.

Ablauf pro Zone (bei jeder Änderung neu bewertet):

  Sensoren → belegt?
    ja  → Licht schon an? bleiben.  Sonst Prüfungen (Zeitfenster, Helligkeit,
          Zustand gesperrt, Ticket) → Einschaltverzögerung → Szene an
    nein → Ausschaltverzögerung (im Schlafmodus länger, bei Übergabe kürzer) → aus

Übergangszonen (Türen): Beim Betreten bekommen die Nachbarzonen ein Ticket und
werden auf Wunsch schon gedimmt vorbereitet. Schaltet ein Nachbar wirklich ein,
gehen die anderen leeren Nachbarn schneller aus (Übergabe) – das Licht wandert mit.
Jede Zone bewertet nur ihre eigenen Sensoren: Ist dort noch jemand, bleibt das
Licht an. So stören sich zwei Personen in verschiedenen Räumen nicht.
"""
from __future__ import annotations

import json
import logging
import os
import math
import time
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any, Callable

from homeassistant.core import Context, Event, HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import async_call_later, async_track_state_change_event
from homeassistant.util import dt as dt_util

from .const import (
    PHASE_DISABLED,
    PHASE_IDLE,
    PHASE_MANUAL,
    PHASE_ON,
    PHASE_PAUSED,
    PHASE_PENDING_OFF,
    PHASE_PENDING_ON,
    PHASE_PREPARED,
    PHASE_WAITING,
    SIGNAL_GLOBAL_UPDATED,
    SIGNAL_ZONE_UPDATED,
)
from . import i18n
from .i18n import M, as_json
from .store import SblStore

_LOGGER = logging.getLogger(__name__)

BINARY_DOMAINS = ("binary_sensor", "input_boolean", "switch", "light", "fan")
TICKET_DOMAINS = ("binary_sensor", "input_boolean", "switch")
LOG_SIZE = 80


@dataclass
class Timer:
    kind: str                  # on | off | prepare
    until: datetime
    total_ms: int
    cancel: Callable[[], None]


@dataclass
class ZoneRuntime:
    zone_id: str
    occupied: bool = False
    sensor_occupied: bool = False
    override: bool | None = None        # Test: Präsenz erzwingen
    test_state: str | None = None       # Test: Zustand erzwingen (statt Haus-Zustand)
    persons: int = 0
    lit: bool = False
    prepared: bool = False
    manual_pause: bool = False
    applied: set[str] = field(default_factory=set)   # von SbL eingeschaltete Lichter
    ticket_until: datetime | None = None
    ticket_source: str = ""
    timers: dict[str, Timer] = field(default_factory=dict)
    phase: str = PHASE_IDLE
    reason: str = ""
    active_state: str = ""
    used_state: str = ""
    last_anchor: str = ""               # zuletzt belegte Unterzone/Tür im Raum (Mitwandern)
    faded: bool = False                 # Raum leer, Licht klingt aus
    follow_sig: str = ""
    dim: float = 1.0                    # Dimm-Knopf: Faktor auf alle Lichter des Raums
    dim_state: str = ""                 # für diesen Zustand gilt der Faktor
    dim_off: datetime | None = None     # Raum ging aus – Faktor gilt noch bis Merkzeit
    wake_phase: str = ""                # Wecklicht: "" | run | hold
    wake_t0: datetime | None = None     # Beginn der Rampe
    wake_t1: datetime | None = None     # Ende der Rampe (volle Helligkeit)
    wake_scale: float = 1.0             # Test: Rampe gestaucht
    wake_test: bool = False
    wake_day: str = ""                  # an diesem Tag schon geweckt (oder übersprungen)
    wake_pct: int = 0
    wake_lights: set[str] = field(default_factory=set)
    wake_cancel: Callable[[], None] | None = None
    # Anlassen, solange ein Sensor über der Schwelle liegt (z. B. Bad-Lüfter bei Luftfeuchte)
    hold_active: bool = False           # Schwelle überschritten, Haltung läuft
    hold_since: datetime | None = None
    hold_latched: bool = False          # Höchstdauer erreicht → erst wieder unter Aus-Schwelle
    hold_lights: set[str] = field(default_factory=set)   # gerade gehaltene Lichter (Raum ist aus)
    log: deque = field(default_factory=lambda: deque(maxlen=LOG_SIZE))


FOLLOW_HOLD_MS = 120000
# Dimm-Knopf: Aktionen der gängigen Drehknöpfe/Dimmer (Zigbee2MQTT, ZHA-Events)
DIM_ACTIONS = {
    "rotate_left": -1, "rotate_right": 1,
    "brightness_step_down": -1, "brightness_step_up": 1,
    "brightness_move_down": -1, "brightness_move_up": 1,
    "dial_rotate_left_step": -1, "dial_rotate_right_step": 1,
    "dial_rotate_left_slow": -1, "dial_rotate_right_slow": 1,
    "dial_rotate_left_fast": -1, "dial_rotate_right_fast": 1,
    "rotate_left_quick": -1, "rotate_right_quick": 1,
}     # so lange bleibt ein verlassener Platz Bezugspunkt


class SblEngine:
    """Verwaltet alle Zonen-Laufzeiten."""

    def __init__(self, hass: HomeAssistant, store: SblStore) -> None:
        self.hass = hass
        self.store = store
        self.rt: dict[str, ZoneRuntime] = {}
        self._unsub_track: Callable[[], None] | None = None
        self._listeners: set[Callable[[dict], None]] = set()
        self._own_contexts: deque = deque(maxlen=300)
        self._busy: dict[str, float] = {}       # Lampe → bis wann ihr letzter Übergang läuft
        self._global_log: deque = deque(maxlen=300)
        self._started = False
        self._cur_profile = ""

    # ── Lebenszyklus ─────────────────────────────────────────────────────────

    def set_language(self) -> None:
        """Sprache der Engine-Texte (Einstellung, sonst Sprache von Home Assistant)."""
        lang = self.store.settings.get("language") or "auto"
        i18n.set_language(getattr(self.hass.config, "language", None) if lang == "auto" else lang)

    async def async_start(self) -> None:
        self.set_language()
        for zone in self.store.all_zones():
            self.rt.setdefault(zone["id"], ZoneRuntime(zone["id"]))
        await self._restore_runtime()
        self._cur_profile = self._profile()
        self._started = True
        self._resubscribe()
        self._wake_schedule()
        for zid in list(self.rt):
            self._read_sensors(zid)
            self._evaluate(zid)
        for z in self.store.all_zones():
            if (z.get("hold") or {}).get("enabled") and z["id"] in self.rt:
                self._hold_update(z, self.rt[z["id"]])
        self._log(None, "info", M("engine.started", n=len(self.rt)))

    async def async_stop(self) -> None:
        self._started = False
        if self._unsub_track:
            self._unsub_track()
            self._unsub_track = None
        if getattr(self, "_wake_unsub", None):
            self._wake_unsub()
            self._wake_unsub = None
        for rt in self.rt.values():
            self._cancel_all(rt)
            self._wake_cancel_step(rt)

    def reload_zone(self, zone_id: str) -> None:
        """Nach dem Speichern einer Zone: Abos erneuern und neu bewerten."""
        if zone_id in self.store.zones:
            rt = self.rt.setdefault(zone_id, ZoneRuntime(zone_id))
            # geänderte Zeiten greifen beim nächsten Timer; laufende Timer neu starten
            for kind in ("on", "off"):
                self._cancel_timer(rt, kind)
            self._read_sensors(zone_id)
        self._resubscribe()
        if zone_id in self.store.zones:
            self._evaluate(zone_id)
        self._broadcast_global()

    def remove_zone(self, zone_id: str) -> None:
        rt = self.rt.pop(zone_id, None)
        if rt:
            self._cancel_all(rt)
        self._resubscribe()
        self._broadcast({"type": "removed", "zone_id": zone_id})

    # ── Abos ─────────────────────────────────────────────────────────────────

    def _resubscribe(self) -> None:
        if self._unsub_track:
            self._unsub_track()
            self._unsub_track = None
        if not self._started:
            return
        entities: set[str] = set()
        settings = self.store.settings
        if settings.get("state_entity_id"):
            entities.add(settings["state_entity_id"])
        entities.update(p["entity"] for p in settings.get("profiles") or [] if p.get("entity"))
        for z in self.store.all_zones():
            entities.update(s["entity"] for s in z["sensors"])
            if z.get("state_entity"):
                entities.add(z["state_entity"])
            if z["ticket"].get("entity"):
                entities.add(z["ticket"]["entity"])
            for st in z["states"].values():
                entities.update(e for e in st.get("lights", {}) if e.startswith("light."))
            for prof in (z.get("profiles") or {}).values():
                for st in (prof.get("states") or {}).values():
                    if isinstance(st, dict):
                        entities.update(e for e in st.get("lights", {}) if e.startswith("light."))
            if (z.get("hold") or {}).get("enabled") and z["hold"].get("entity"):
                entities.add(z["hold"]["entity"])
            if (z.get("lux") or {}).get("enabled") and self._lux_entity(z):
                entities.add(self._lux_entity(z))
            if (z.get("dimmer") or {}).get("enabled") and z["dimmer"].get("entity"):
                entities.add(z["dimmer"]["entity"])
            if (z.get("wake") or {}).get("enabled"):
                entities.update(l["entity"] for l in z["wake"].get("lights", []) if l.get("entity", "").startswith("light."))
        if entities:
            self._unsub_track = async_track_state_change_event(
                self.hass, sorted(entities), self._on_state_event
            )

    @callback
    def _on_state_event(self, event: Event) -> None:
        entity_id = event.data["entity_id"]
        new = event.data.get("new_state")
        old = event.data.get("old_state")
        new_s = new.state if new else None
        old_s = old.state if old else None
        settings = self.store.settings

        # Haus-Zustand geändert (global oder zonen-eigen)
        state_zones = [
            z["id"] for z in self.store.all_zones()
            if (z.get("state_entity") or settings.get("state_entity_id")) == entity_id
        ]
        if state_zones and new_s != old_s:
            self._on_house_state_change(state_zones, new_s)

        if new_s != old_s and any(p.get("entity") == entity_id for p in settings.get("profiles") or []):
            self._on_profile_change()

        for z in self.store.all_zones():
            zid = z["id"]
            rt = self.rt.get(zid)
            if rt is None:
                continue
            if any(s["entity"] == entity_id for s in z["sensors"]):
                self._read_sensors(zid)
                self._evaluate(zid)
            hd = z.get("hold") or {}
            if hd.get("enabled") and hd.get("entity") == entity_id and new_s != old_s:
                self._hold_update(z, rt)
            if entity_id in rt.hold_lights and new_s == "off" and old_s == "on":
                ctx = event.context
                if not (ctx.id in self._own_contexts or (ctx.parent_id and ctx.parent_id in self._own_contexts)):
                    # von Hand ausgeschaltet → respektieren, nicht wieder einschalten
                    rt.hold_lights.discard(entity_id)
                    self._log(zid, "info", M("engine.hold.manual_off", name=self._name(entity_id)))
                    if not rt.hold_lights:
                        self._evaluate(zid)
            lx = z.get("lux") or {}
            if lx.get("enabled") and self._lux_entity(z) == entity_id and new_s != old_s:
                # dunkel geworden, während jemand im Raum wartet → jetzt einschalten
                if rt.occupied and not rt.lit:
                    self._evaluate(zid)
                else:
                    self._push_zone(zid)
            if z["ticket"].get("entity") == entity_id and new_s == "on" and old_s != "on":
                self._grant_ticket(zid, int(z["ticket"].get("time", 30)), M("engine.ticket.from", name=self._name(entity_id)))
            if entity_id in rt.applied and new_s == "off" and old_s == "on":
                self._maybe_manual_off(z, rt, entity_id, event)
            if rt.wake_phase and entity_id in rt.wake_lights and new_s == "off" and old_s == "on":
                ctx = event.context
                if not (ctx.id in self._own_contexts or (ctx.parent_id and ctx.parent_id in self._own_contexts)):
                    self._wake_end(z, rt, M("engine.manual_off", name=self._name(entity_id)), adopt=True, event="aborted")
            dm = z.get("dimmer") or {}
            if dm.get("enabled") and dm.get("entity") == entity_id and new is not None:
                action = new.attributes.get("event_type") if entity_id.startswith("event.") else new_s
                if entity_id.startswith("event.") and new_s == old_s:
                    action = None
                direction = DIM_ACTIONS.get(str(action or "").lower())
                if direction:
                    self._dim_step(z, rt, direction)

    def _maybe_manual_off(self, zone: dict, rt: ZoneRuntime, entity_id: str, event: Event) -> None:
        ctx = event.context
        if ctx.id in self._own_contexts or (ctx.parent_id and ctx.parent_id in self._own_contexts):
            return
        if not (rt.lit or rt.prepared):
            return
        rt.applied.discard(entity_id)
        if not self.store.settings.get("manual_off_pauses", True):
            return
        if not rt.applied:
            rt.lit = False
            rt.prepared = False
            rt.manual_pause = True
            self._cancel_all(rt)
            self._log(zone["id"], "warn", M("engine.manual_off_pause", name=self._name(entity_id)))
            self._evaluate(zone["id"])

    # ── Sensoren lesen ───────────────────────────────────────────────────────

    def _sensor_info(self, sensor: dict) -> dict:
        entity = sensor["entity"]
        st = self.hass.states.get(entity)
        raw = st.state if st else "nicht gefunden"
        domain = entity.split(".")[0]
        info = {
            "entity": entity,
            "name": self._name(entity),
            "state": raw,
            "kind": "binary",
            "active": None,      # None = unbekannt
            "count": 0,
        }
        if st is None or raw in ("unavailable", "unknown"):
            return info
        if domain in BINARY_DOMAINS or raw in ("on", "off"):
            info["active"] = raw == "on"
            info["count"] = 1 if info["active"] else 0
            return info
        try:
            value = float(raw)
        except ValueError:
            return info
        info["kind"] = "count"
        info["count"] = int(value)
        info["active"] = value >= float(sensor.get("min", 1) or 1)
        unit = st.attributes.get("unit_of_measurement")
        if unit:
            info["state"] = f"{raw} {unit}"
        return info

    def _read_sensors(self, zone_id: str) -> None:
        zone = self.store.zones.get(zone_id)
        rt = self.rt.get(zone_id)
        if not zone or not rt:
            return
        infos = [self._sensor_info(s) for s in zone["sensors"]]
        known = [i for i in infos if i["active"] is not None]
        if known:
            rt.sensor_occupied = any(i["active"] for i in known)
            rt.persons = max((i["count"] for i in known if i["active"]), default=0)
            if rt.sensor_occupied and rt.persons == 0:
                rt.persons = 1
        # alle unbekannt → letzten Wert behalten (kein Ausschalten bei Funkaussetzern)

    # ── Kern: Bewertung ──────────────────────────────────────────────────────

    def _evaluate(self, zone_id: str) -> None:
        zone = self.store.zones.get(zone_id)
        rt = self.rt.get(zone_id)
        if not zone or not rt:
            return

        was_occupied = rt.occupied
        rt.occupied = rt.override if rt.override is not None else rt.sensor_occupied
        rising = rt.occupied and not was_occupied

        if rt.occupied != was_occupied:
            self._log(zone_id, "info", M("engine.presence") if rt.occupied else M("engine.empty_log"))
            if zone.get("type") in ("sub", "transfer"):
                self._anchor_changed(zone, rt.occupied)

        if zone.get("type") == "sub":
            self._evaluate_sub(zone, rt)
            return

        # Übergangszone: Nachbarn beim Betreten vorbereiten
        if rising and zone["transfer"]["neighbors"] and zone.get("features", {}).get("neighbors", True) and self._enabled(zone):
            self._handout_neighbors(zone)

        rt.active_state = self._active_state(zone)

        if not self._enabled(zone):
            self._cancel_timer(rt, "on")
            self._cancel_timer(rt, "off")
            rt.phase = PHASE_DISABLED if not zone.get("enabled", True) else PHASE_PAUSED
            rt.reason = M("engine.reason.zone_off") if not zone.get("enabled", True) else M("engine.reason.global_paused")
            self._push_zone(zone_id)
            return

        if rt.wake_phase:
            self._cancel_timer(rt, "on")
            self._cancel_timer(rt, "off")
            rt.phase = PHASE_ON
            rt.reason = (M("engine.reason.wake_run", pct=rt.wake_pct) if rt.wake_phase == "run"
                         else M("engine.reason.wake_hold"))
            self._push_zone(zone_id)
            return

        if rt.occupied:
            self._cancel_timer(rt, "off")
            if rt.lit:
                if rt.faded:
                    rt.faded = False
                    self._refollow(zone_id, M("engine.follow.reoccupied"), 1)
                rt.phase = PHASE_ON
                rt.reason = M("engine.reason.on", state=rt.used_state or rt.active_state)
            elif rt.manual_pause:
                rt.phase = PHASE_MANUAL
                rt.reason = M("engine.reason.manual")
            elif zone.get("type") == "transfer" and not self._lights_for(zone, *self._state_cfg(zone, rt.active_state)[:2]):
                # Tür ohne eigene Lichter: nur Ticket/Vorbereiten für die Nachbarn
                self._cancel_timer(rt, "on")
                rt.phase = PHASE_IDLE
                rt.reason = M("engine.reason.transfer")
            else:
                ok, why = self._gate(zone, rt)
                if not ok:
                    self._cancel_timer(rt, "on")
                    rt.phase = PHASE_WAITING
                    if rt.reason != why:
                        self._log(zone_id, "info", M("engine.not_on", why=why))
                    rt.reason = why
                elif "on" not in rt.timers:
                    on_ms = int(zone["entprellen"].get("on_ms", 0))
                    if rt.prepared:
                        on_ms = min(on_ms, 300)
                    if on_ms <= 0:
                        self._switch_on(zone, rt)
                        return
                    self._start_timer(rt, "on", on_ms)
                    rt.phase = PHASE_PENDING_ON
                    rt.reason = M("engine.reason.on_delay", s=f"{on_ms / 1000:.1f}")
        else:
            self._cancel_timer(rt, "on")
            if rt.manual_pause and not rt.lit:
                # Pause endet, sobald die Zone leer ist (nach der Ausschaltzeit)
                if "off" not in rt.timers:
                    self._start_timer(rt, "off", self._off_ms(zone, rt))
                rt.phase = PHASE_MANUAL
                rt.reason = M("engine.reason.pause_ends")
            elif rt.lit:
                if "off" not in rt.timers:
                    ms = self._off_ms(zone, rt)
                    self._start_timer(rt, "off", ms)
                    self._log(zone_id, "info", M("engine.off_in", time=self._fmt_ms(ms)))
                    fade = zone.get("fade") or {}
                    if fade.get("enabled") and zone.get("type") == "room" and not rt.faded and ms > 3000:
                        rt.faded = True
                        self._refollow(zone_id, M("engine.follow.fade", pct=int(fade.get("pct", 40))), 3)
                rt.phase = PHASE_PENDING_OFF
                rt.reason = M("engine.reason.off_delay")
            elif rt.prepared:
                rt.phase = PHASE_PREPARED
                rt.reason = M("engine.reason.prepared")
            elif rt.hold_lights:
                rt.phase = PHASE_IDLE
                rt.reason = M("engine.reason.hold", value=self._hold_value(zone), n=len(rt.hold_lights))
            else:
                rt.phase = PHASE_IDLE
                rt.reason = M("engine.reason.empty")
        self._push_zone(zone_id)

    # ── Unterzonen ───────────────────────────────────────────────────────────

    def _children(self, parent_id: str) -> list[dict]:
        return [z for z in self.store.all_zones() if z.get("type") == "sub" and z.get("parent") == parent_id]

    def _compose(self, parent: dict, prt: ZoneRuntime, sid: str, base: dict) -> dict:
        """Szene des Raums + aktive Unterzonen. Unterzonen ändern nur ihre eigenen Lampen;
        stellen zwei aktive Unterzonen dieselbe Lampe ein, gewinnt die hellere."""
        out = {e: dict(c) for e, c in base.items()}
        claimed: dict[str, dict] = {}
        for child in self._children(parent["id"]):
            crt = self.rt.get(child["id"])
            if not crt or not crt.lit or not self._enabled(child):
                continue
            csid, ccfg, _ = self._state_cfg(child, prt.active_state)
            if not ccfg or ccfg.get("blocked"):
                continue
            for e, c in (ccfg.get("lights") or {}).items():
                if not e.startswith("light."):
                    continue
                prev = claimed.get(e)
                if prev is not None:
                    a = 0 if prev.get("active") is False else int(prev.get("brightness") or 100)
                    b = 0 if c.get("active") is False else int(c.get("brightness") or 100)
                    if b <= a:
                        continue
                claimed[e] = c
        for e, c in claimed.items():
            if c.get("active") is False:
                out.pop(e, None)
            else:
                out[e] = dict(c)
        return out

    def _recompose(self, parent_id: str, why: str, transition: float | None = None, level: str = "on") -> None:
        """Unterzone/Position hat gewechselt: Raum-Szene neu zusammensetzen."""
        parent = self.store.zones.get(parent_id)
        prt = self.rt.get(parent_id)
        if not parent or not prt or not prt.lit:
            return
        sid, cfg, _ = self._state_cfg(parent, prt.used_state or prt.active_state)
        base = self._lights_for(parent, sid, cfg) if cfg else {}
        lights = self._dim(parent, prt, sid, self._compose(parent, prt, sid, self._follow(parent, prt, base, sid)))
        old = set(prt.applied)
        tr = transition if transition is not None else ((cfg or {}).get("transition", 1) or 1)
        self._apply(parent, prt, lights, tr)
        gone = old - set(lights) - self._lights_used_elsewhere(parent_id)
        if gone:
            self._call("turn_off", {"entity_id": sorted(gone), "transition": 1})
            prt.applied -= gone
        self._log(parent_id, level, why)
        self._push_zone(parent_id)

    # ── Natürliches Licht: Mitwandern + Ausklingen ───────────────────────────

    def _rect(self, z: dict) -> tuple[float, float, float, float]:
        d = z.get("dashboard") or {}
        p = d.get("position") or {"x": 0, "y": 0}
        s = d.get("size") or {}
        return float(p.get("x", 0)), float(p.get("y", 0)), float(s.get("w") or 168), float(s.get("h") or 84)

    def _anchor_point(self, z: dict) -> tuple[float, float]:
        x, y, w, h = self._rect(z)
        if z.get("type") == "transfer":
            return x + 32, y + 32          # Tür-Symbol (64 px)
        return x + w / 2, y + h / 2

    def _anchors_for(self, room: dict) -> list[dict]:
        """Unterzonen und Türen, die im Raum liegen (oder an seiner Wand)."""
        rx, ry, rw, rh = self._rect(room)
        m = 45
        out = []
        for z in self.store.all_zones():
            if z.get("type") == "sub" and z.get("parent") != room["id"]:
                continue
            if z.get("type") not in ("sub", "transfer") or not z.get("enabled", True):
                continue
            ax, ay = self._anchor_point(z)
            if rx - m <= ax <= rx + rw + m and ry - m <= ay <= ry + rh + m:
                out.append(z)
        return out

    def _rooms_with_anchor(self, anchor: dict) -> list[dict]:
        return [r for r in self.store.all_zones()
                if r.get("type", "room") == "room" and any(a["id"] == anchor["id"] for a in self._anchors_for(r))]

    def _lamp_area(self, entity_id: str) -> str:
        try:
            from homeassistant.helpers import device_registry as dr, entity_registry as er
            ent = er.async_get(self.hass).async_get(entity_id)
            if not ent:
                return ""
            if ent.area_id:
                return ent.area_id
            dev = dr.async_get(self.hass).async_get(ent.device_id) if ent.device_id else None
            return (dev.area_id if dev else "") or ""
        except Exception:  # noqa: BLE001
            return ""

    def _zone_area(self, z: dict) -> str:
        if z.get("area"):
            return z["area"]
        try:
            from homeassistant.helpers import area_registry as ar
            norm = lambda s: "".join(ch for ch in s.lower().replace("ü", "u").replace("ä", "a").replace("ö", "o") if ch.isalnum())
            for a in ar.async_get(self.hass).async_list_areas():
                if norm(a.name) == norm(z.get("name", "")) or a.id == z["id"]:
                    return a.id
        except Exception:  # noqa: BLE001
            pass
        return ""

    def _lamp_points(self) -> dict[str, tuple[float, float]]:
        """Absolute Kartenposition jeder platzierten Lampe (im Heimatraum bevorzugt)."""
        cand: dict[str, list[tuple[dict, dict]]] = {}
        for z in self.store.all_zones():
            if z.get("type", "room") != "room":
                continue
            for e, p in ((z.get("dashboard") or {}).get("lights") or {}).items():
                if isinstance(p, dict) and p.get("x") is not None:
                    cand.setdefault(e, []).append((z, p))
        out = {}
        for e, lst in cand.items():
            z, p = lst[0]
            if len(lst) > 1:
                area = self._lamp_area(e)
                for zz, pp in lst:
                    if area and self._zone_area(zz) == area:
                        z, p = zz, pp
                        break
            x, y, _, _ = self._rect(z)
            out[e] = (x + float(p["x"]), y + float(p["y"]))
        return out

    def _follow_on(self, zone: dict, sid: str | None) -> bool:
        """Licht wandert mit: im Raum an und für diesen Zustand nicht abgeschaltet."""
        f = zone.get("follow") or {}
        return bool(f.get("enabled")) and (sid or "") not in (f.get("off_states") or [])

    def _follow(self, zone: dict, rt: ZoneRuntime, base: dict, sid: str | None = None) -> dict:
        """Szene des Raums an die Position der Person(en) anpassen; beim Ausklingen herunterdimmen."""
        if zone.get("type", "room") != "room" or not base:
            return base
        factors: dict[str, float] = {}
        f = zone.get("follow") or {}
        if self._follow_on(zone, sid):
            anchors = self._anchors_for(zone)
            active = [a for a in anchors if (self.rt.get(a["id"]) and self.rt[a["id"]].occupied)]
            if not active and rt.last_anchor:
                active = [a for a in anchors if a["id"] == rt.last_anchor and a.get("type") == "sub"]
            if active:
                pts = [self._anchor_point(a) for a in active]
                lamps = self._lamp_points()
                radius = max(50.0, float(f.get("radius", 450)))
                mn = max(0.05, min(1.0, float(f.get("min_pct", 30)) / 100))
                for e in base:
                    if e in lamps:
                        lx, ly = lamps[e]
                        d = min(math.hypot(lx - px, ly - py) for px, py in pts)
                        factors[e] = mn + (1 - mn) * max(0.0, 1 - d / radius)
        if rt.faded:
            fp = max(0.05, min(1.0, float((zone.get("fade") or {}).get("pct", 40)) / 100))
            factors = {e: factors.get(e, 1.0) * fp for e in base}
        if not factors:
            return base
        out = {}
        for e, c in base.items():
            c = dict(c)
            if e in factors and c.get("active", True):
                c["brightness"] = max(1, round(int(c.get("brightness") or 100) * factors[e]))
            out[e] = c
        return out

    # ── Dimm-Knopf: alle Lichter des Raums im gleichen Verhältnis ─────────────

    def _dim_check(self, zone: dict, rt: ZoneRuntime, sid: str) -> None:
        """Beim Einschalten: Faktor nur übernehmen, wenn Merkzeit und Zustand passen."""
        if rt.dim == 1.0:
            return
        mem = float((zone.get("dimmer") or {}).get("memory_min", 30))
        expired = rt.dim_off is not None and (dt_util.utcnow() - rt.dim_off).total_seconds() > mem * 60
        if expired or rt.dim_state != sid or not (zone.get("dimmer") or {}).get("enabled"):
            rt.dim, rt.dim_state = 1.0, ""
        rt.dim_off = None

    def _dim(self, zone: dict, rt: ZoneRuntime, sid: str, lights: dict) -> dict:
        """Dimmfaktor anwenden. Verhältnis bleibt; zu dunkle Lampen gehen aus und kommen beim Hochdrehen zurück."""
        if rt.dim == 1.0 or zone.get("type", "room") != "room":
            return lights
        if rt.dim_state != sid or not (zone.get("dimmer") or {}).get("enabled"):
            rt.dim, rt.dim_state = 1.0, ""
            return lights
        out = {}
        for e, c in lights.items():
            c = dict(c)
            if c.get("active", True) and e.startswith("light."):
                b = float(c.get("brightness") or 100) * rt.dim
                if b < 0.5:
                    continue                  # zu dunkel → aus (bleibt Teil der Szene)
                c["brightness"] = max(1, min(100, round(b)))
            out[e] = c
        return out

    def _dim_step(self, zone: dict, rt: ZoneRuntime, direction: int) -> None:
        if zone.get("type", "room") != "room":
            return
        if not rt.lit:
            self._log(zone["id"], "info", M("engine.dim.room_off"))
            return
        sid, cfg, _ = self._state_cfg(zone, rt.used_state or rt.active_state)
        base = self._lights_for(zone, sid, cfg) if cfg else {}
        full = self._compose(zone, rt, sid, self._follow(zone, rt, base, sid))
        top = max([float(c.get("brightness") or 100) for e, c in full.items()
                   if c.get("active", True) and e.startswith("light.")] or [100.0])
        step = max(1.0, float((zone.get("dimmer") or {}).get("step", 10))) / 100
        cur = rt.dim if rt.dim_state == sid else 1.0
        new = cur + direction * step
        new = max(0.02, min(100.0 / top, new))
        if abs(new - cur) < 1e-6:
            return
        rt.dim, rt.dim_state, rt.dim_off = new, sid, None
        self._recompose(zone["id"], M("engine.dim.pct", pct=round(new * 100)), 0.4, "info")

    def dim_reset(self, zone_id: str) -> None:
        zone, rt = self.store.zones.get(zone_id), self.rt.get(zone_id)
        if not zone or not rt or rt.dim == 1.0:
            return
        rt.dim, rt.dim_state, rt.dim_off = 1.0, "", None
        if rt.lit:
            self._recompose(zone_id, M("engine.dim.reset"), 1, "info")
        else:
            self._push_zone(zone_id)

    def _anchor_changed(self, anchor: dict, occupied: bool) -> None:
        """Unterzone/Tür belegt oder frei: Licht in den Räumen drumherum mitwandern lassen."""
        for room in self._rooms_with_anchor(anchor):
            rrt = self.rt.get(room["id"])
            if not rrt:
                continue
            if anchor.get("type") == "sub":
                # Platz (Couch, Tisch …) bleibt kurz der Bezugspunkt, auch wenn der Sensor kurz aussetzt
                if occupied:
                    rrt.last_anchor = anchor["id"]
                    self._cancel_timer(rrt, "follow")
                elif rrt.last_anchor == anchor["id"]:
                    self._start_timer(rrt, "follow", FOLLOW_HOLD_MS)
            if rrt.lit and (room.get("follow") or {}).get("enabled"):
                self._refollow(room["id"], M("engine.follow.to", name=anchor["name"]) if occupied else "", 2)

    def _refollow(self, room_id: str, why: str, transition: float) -> None:
        room = self.store.zones.get(room_id)
        rt = self.rt.get(room_id)
        if not room or not rt or not rt.lit:
            return
        sid, cfg, _ = self._state_cfg(room, rt.used_state or rt.active_state)
        base = self._lights_for(room, sid, cfg) if cfg else {}
        sig = repr(sorted((e, c.get("brightness")) for e, c in self._follow(room, rt, base, sid).items())) + str(rt.faded)
        if sig == rt.follow_sig:
            return
        rt.follow_sig = sig
        self._recompose(room_id, why or M("engine.follow.adjusted"), transition, "info")

    def _evaluate_sub(self, zone: dict, rt: ZoneRuntime) -> None:
        zid = zone["id"]
        parent = self.store.zones.get(zone.get("parent", ""))
        prt = self.rt.get(zone.get("parent", ""))
        rt.active_state = prt.active_state if prt else self._active_state(zone)
        if not parent or not prt:
            rt.phase, rt.reason = PHASE_DISABLED, M("engine.reason.no_room")
            self._push_zone(zid)
            return
        if not self._enabled(zone):
            self._cancel_timer(rt, "on")
            self._cancel_timer(rt, "off")
            if rt.lit:
                rt.lit = False
                self._recompose(parent["id"], M("engine.sub.off_room", name=zone["name"]))
            rt.phase = PHASE_DISABLED if not zone.get("enabled", True) else PHASE_PAUSED
            rt.reason = M("engine.reason.sub_off") if not zone.get("enabled", True) else M("engine.reason.global_paused")
            self._push_zone(zid)
            return
        if rt.occupied:
            self._cancel_timer(rt, "off")
            if rt.lit:
                rt.phase, rt.reason = PHASE_ON, M("engine.reason.sub_on", name=zone["name"])
            elif not prt.lit:
                self._cancel_timer(rt, "on")
                rt.phase, rt.reason = PHASE_WAITING, M("engine.reason.sub_wait", name=parent["name"])
            elif "on" not in rt.timers:
                on_ms = int(zone["entprellen"].get("on_ms", 0))
                if on_ms <= 0:
                    self._on_sub_timer(zone, rt, "on")
                    return
                self._start_timer(rt, "on", on_ms)
                rt.phase, rt.reason = PHASE_PENDING_ON, M("engine.reason.on_delay", s=f"{on_ms / 1000:.1f}")
        else:
            self._cancel_timer(rt, "on")
            if rt.lit and prt.lit:
                if "off" not in rt.timers:
                    self._start_timer(rt, "off", self._off_ms(zone, rt))
                rt.phase, rt.reason = PHASE_PENDING_OFF, M("engine.reason.sub_back", name=parent["name"])
            else:
                rt.lit = False
                rt.phase, rt.reason = PHASE_IDLE, M("engine.reason.empty")
        self._push_zone(zid)

    def _on_sub_timer(self, zone: dict, rt: ZoneRuntime, kind: str) -> None:
        parent_id = zone.get("parent", "")
        prt = self.rt.get(parent_id)
        if kind == "on" and rt.occupied and prt and prt.lit and not rt.lit:
            rt.lit = True
            self._log(zone["id"], "on", M("engine.sub.own_on", name=zone["name"]))
            self._recompose(parent_id, M("engine.sub.occupied", name=zone["name"]))
        elif kind == "off" and not rt.occupied and rt.lit:
            rt.lit = False
            self._log(zone["id"], "off", M("engine.sub.back", name=zone["name"]))
            self._recompose(parent_id, M("engine.sub.empty", name=zone["name"]))
        self._evaluate_sub(zone, rt)

    def _enabled(self, zone: dict) -> bool:
        return bool(self.store.settings.get("enabled", True)) and bool(zone.get("enabled", True))

    def _gate(self, zone: dict, rt: ZoneRuntime, ignore_ticket: bool = False) -> tuple[bool, str]:
        """Darf die Zone jetzt einschalten? (Zeitfenster, Helligkeit, Zustand, Ticket)"""
        # Zeitfenster (global) – außerhalb schaltet der Raum nur, wenn sein Lichtsensor
        # unter dem Schaltpunkt liegt. Kein Messwert (unavailable) → nur Zeitfenster.
        ok, text = self._time_ok(zone)
        if not ok:
            lux = self._lux(zone)
            if not lux["dark"]:
                if lux["enabled"] and lux["value"] is not None:
                    return False, M("engine.gate.time_bright", text=text, value=lux["value"], max=lux["max"])
                return False, M("engine.gate.time", text=text)
        sid, cfg, note = self._state_cfg(zone, rt.active_state)
        if cfg is None or cfg.get("blocked"):
            return False, M("engine.gate.blocked", state=rt.active_state)
        if not self._lights_for(zone, sid, cfg):
            return False, M("engine.gate.no_lights", state=sid)
        if not ignore_ticket and zone["ticket"].get("enabled"):
            if not self._ticket_valid(rt) and not rt.prepared:
                return False, M("engine.gate.no_ticket")
        return True, note

    # ── Ein / Aus / Vorbereiten ──────────────────────────────────────────────

    def _switch_on(self, zone: dict, rt: ZoneRuntime) -> None:
        sid, cfg, note = self._state_cfg(zone, rt.active_state)
        lights = self._lights_for(zone, sid, cfg) if cfg else {}
        if not lights:
            self._evaluate(zone["id"])
            return
        self._cancel_timer(rt, "prepare")
        # belegte Unterzonen (Couch, Tisch …) sofort mit einrechnen
        for child in self._children(zone["id"]):
            crt = self.rt.get(child["id"])
            if crt and crt.occupied and self._enabled(child):
                crt.lit = True
                self._cancel_timer(crt, "on")
        rt.faded = False
        self._dim_check(zone, rt, sid)
        lights = self._dim(zone, rt, sid, self._compose(zone, rt, sid, self._follow(zone, rt, lights, sid)))
        self._apply(zone, rt, lights, cfg.get("transition", 0))
        rt.applied |= {e for e in rt.hold_lights if (s := self.hass.states.get(e)) is not None and s.state == "on"}
        rt.hold_lights = set()
        rt.lit = True
        rt.prepared = False
        rt.used_state = sid
        rt.phase = PHASE_ON
        rt.reason = M("engine.reason.lit_note", state=sid, note=note) if note else M("engine.reason.lit", state=sid)
        self._log(zone["id"], "on", M("engine.on_note", state=sid, n=len(lights), note=note) if note else M("engine.on", state=sid, n=len(lights)))
        if not self._time_ok(zone)[0]:
            lux = self._lux(zone)
            if lux["dark"]:
                self._log(zone["id"], "info", M("engine.on_dark", value=lux["value"], max=lux["max"]))
        self._handoff_from(zone)
        self._push_zone(zone["id"])
        for child in self._children(zone["id"]):
            self._evaluate(child["id"])

    def _switch_off(self, zone: dict, rt: ZoneRuntime, why: str = "") -> None:
        if zone.get("type") == "sub":
            if rt.lit:
                rt.lit = False
                self._recompose(zone.get("parent", ""), M("engine.sub.off_why", name=zone["name"], why=why) if why else M("engine.sub.off_plain", name=zone["name"]))
            return
        sid, cfg, _ = self._state_cfg(zone, rt.used_state or rt.active_state)
        transition = (cfg or {}).get("transition", 0)
        keep = self._lights_used_elsewhere(zone["id"])
        targets = [e for e in rt.applied if e not in keep]
        # Alle Lampen des Raums (Karte) aus, auch von Hand eingeschaltete
        manual = []
        for e in (zone.get("dashboard") or {}).get("lights", {}) or {}:
            if e in keep or e in targets:
                continue
            st = self.hass.states.get(e)
            if st is not None and st.state == "on":
                manual.append(e)
        targets += manual
        held = self._hold_keep(zone, rt, targets)
        if held:
            targets = [e for e in targets if e not in held]
            rt.hold_lights |= held
            self._log(zone["id"], "info", M("engine.hold.keep", names=", ".join(self._name(e) for e in sorted(held)),
                                             value=self._hold_value(zone)))
        if targets:
            data: dict[str, Any] = {"entity_id": targets}
            if transition:
                data["transition"] = transition
            self._call("turn_off", data)
        kept = len(rt.applied) - (len(targets) - len(manual)) - len(held & rt.applied)
        rt.applied.clear()
        rt.lit = False
        rt.prepared = False
        rt.faded = False
        rt.follow_sig = ""
        rt.used_state = ""
        if rt.dim != 1.0:
            rt.dim_off = dt_util.utcnow()
        msg = M("engine.off_full", base=M("engine.off_why", why=why) if why else M("engine.off"),
                manual=M("engine.off_manual", n=len(manual)) if manual else "",
                kept=M("engine.off_kept", n=kept) if kept else "")
        self._log(zone["id"], "off", msg)
        for child in self._children(zone["id"]):
            crt = self.rt.get(child["id"])
            if crt and crt.lit:
                crt.lit = False
                self._cancel_timer(crt, "off")
            self._evaluate(child["id"])

    def _prepare(self, zone: dict, rt: ZoneRuntime, pct: int, seconds: int, source: str) -> None:
        if rt.lit or rt.occupied or pct <= 0 or not self._enabled(zone) or rt.manual_pause:
            return
        rt.active_state = self._active_state(zone)
        ok, _ = self._gate(zone, rt, ignore_ticket=True)
        if not ok:
            return
        sid, cfg, _ = self._state_cfg(zone, rt.active_state)
        lights = self._lights_for(zone, sid, cfg)
        dimmed = {}
        for ent, lc in lights.items():
            lc = dict(lc)
            lc["brightness"] = min(int(lc.get("brightness") or 100), pct)
            dimmed[ent] = lc
        self._apply(zone, rt, dimmed, 1)
        rt.prepared = True
        self._start_timer(rt, "prepare", seconds * 1000)
        self._log(zone["id"], "prep", M("engine.prepared", pct=pct, source=source))

    def _handout_neighbors(self, transfer_zone: dict) -> None:
        t = transfer_zone["transfer"]
        seconds = int(t.get("ticket_s", 30))
        pct = int(t.get("prepare_pct", 0))
        for nid in t["neighbors"]:
            nzone = self.store.zones.get(nid)
            nrt = self.rt.get(nid)
            if not nzone or not nrt:
                continue
            self._grant_ticket(nid, seconds, M("engine.ticket.from", name=transfer_zone["name"]))
            self._prepare(nzone, nrt, pct, seconds, M("engine.prepare.via", name=transfer_zone["name"]))
            self._evaluate(nid)

    def _handoff_from(self, zone: dict) -> None:
        """Zone wurde eingeschaltet: leere Nachbarn über gemeinsame Türen schneller ausschalten."""
        zid = zone["id"]
        partners: set[str] = set()
        for t in self.store.all_zones():
            if not t.get("features", {}).get("neighbors", True):
                continue
            nb = t["transfer"]["neighbors"]
            if zid in nb:
                partners.update(nb)
                partners.add(t["id"])
        partners.discard(zid)
        for pid in partners:
            pz = self.store.zones.get(pid)
            prt = self.rt.get(pid)
            if not pz or not prt or prt.occupied or not prt.lit:
                continue
            handoff = int(pz["entprellen"].get("handoff_off_ms", 10000))
            timer = prt.timers.get("off")
            remaining = (timer.until - dt_util.utcnow()).total_seconds() * 1000 if timer else None
            if remaining is None or remaining > handoff:
                self._cancel_timer(prt, "off")
                self._start_timer(prt, "off", handoff)
                prt.phase = PHASE_PENDING_OFF
                prt.reason = M("engine.reason.handoff", name=zone["name"])
                self._log(pid, "info", M("engine.handoff", name=zone["name"], time=self._fmt_ms(handoff)))
                self._push_zone(pid)

    def _apply(self, zone: dict, rt: ZoneRuntime, lights: dict, transition: float) -> None:
        for entity_id, lc in lights.items():
            if not entity_id.startswith("light.") or not lc.get("active", True):
                continue
            data: dict[str, Any] = {"entity_id": entity_id}
            if lc.get("brightness") is not None:
                data["brightness_pct"] = max(1, min(100, int(lc["brightness"])))
            if lc.get("rgb_color"):
                data["rgb_color"] = list(lc["rgb_color"])[:3]
            elif lc.get("color_temp_kelvin"):
                data["color_temp_kelvin"] = int(lc["color_temp_kelvin"])
            tr = lc.get("transition", transition)
            # Läuft auf der Lampe noch ein Übergang (z. B. Vorbereiten an der Tür), keinen zweiten
            # hinterherschicken: manche Zigbee-Lampen springen dann auf 0 und dimmen neu hoch.
            now = time.monotonic()
            busy_until = self._busy.get(entity_id, 0.0)
            if tr and now < busy_until:
                tr = 0
            self._busy[entity_id] = now + max(float(tr or 0), 0.3) + 0.5
            if tr:
                data["transition"] = tr
            self._call("turn_on", data)
            rt.applied.add(entity_id)

    def _call(self, service: str, data: dict) -> None:
        ctx = Context()
        self._own_contexts.append(ctx.id)
        self.hass.async_create_task(
            self.hass.services.async_call("light", service, data, blocking=False, context=ctx)
        )

    def _lights_used_elsewhere(self, zone_id: str) -> set[str]:
        used: set[str] = set()
        for zid, rt in self.rt.items():
            if zid != zone_id and (rt.lit or rt.prepared):
                used |= rt.applied
        return used

    # ── Haus-Zustand ─────────────────────────────────────────────────────────

    def _on_house_state_change(self, zone_ids: list[str], new_value: str | None) -> None:
        self._log(None, "info", M("engine.house_state", state=new_value))
        reapply = self.store.settings.get("reapply_on_state_change", True)
        for zid in zone_ids:
            self._restate(zid, reapply)
        self._broadcast_global()

    def _restate(self, zid: str, reapply: bool = True) -> None:
        """Zustand der Zone neu bestimmen; leuchtet sie, Szene umstellen oder ausschalten."""
        zone = self.store.zones.get(zid)
        rt = self.rt.get(zid)
        if not zone or not rt:
            return
        if zone.get("type") == "sub":       # Unterzonen folgen ihrem Raum
            self._evaluate(zid)
            return
        if rt.wake_phase:
            st = self._active_state(zone)
            if rt.wake_test or st != ((zone.get("wake") or {}).get("only_state") or "sleep"):
                self._wake_end(zone, rt, M("engine.wake.why_state", state=st), adopt=not rt.wake_test, event="handover", restate=False)
        if True:
            rt.active_state = self._active_state(zone)
            if rt.lit and self._enabled(zone):
                sid, cfg, _ = self._state_cfg(zone, rt.active_state)
                lights = self._lights_for(zone, sid, cfg) if cfg else {}
                if cfg is None or cfg.get("blocked") or not lights:
                    self._cancel_all(rt)
                    self._switch_off(zone, rt, M("engine.state_blocked", state=rt.active_state))
                elif reapply and sid != rt.used_state:
                    old = set(rt.applied)
                    lights = self._dim(zone, rt, sid, self._compose(zone, rt, sid, self._follow(zone, rt, lights, sid)))
                    self._apply(zone, rt, lights, cfg.get("transition", 0))
                    gone = old - set(lights) - self._lights_used_elsewhere(zid)
                    if gone:
                        self._call("turn_off", {"entity_id": sorted(gone)})
                        rt.applied -= gone
                    rt.used_state = sid
                    self._log(zid, "on", M("engine.scene_changed", state=sid))
            self._evaluate(zid)

    def _active_state(self, zone: dict) -> str:
        rt = self.rt.get(zone.get("id", ""))
        if rt and rt.test_state:
            return rt.test_state
        entity_id = zone.get("state_entity") or self.store.settings.get("state_entity_id")
        st = self.hass.states.get(entity_id) if entity_id else None
        if st is None or st.state in ("unknown", "unavailable", ""):
            return self.store.settings.get("fallback_state", "idle")
        value = st.state
        for s in self.store.states:
            if value == s["id"] or value.lower() == str(s.get("label", "")).lower():
                return s["id"]
        return value.lower().replace(" ", "_")

    # ── Profile (z. B. „Mit Besuch“): eigene Szenen, solange eine Person da ist ──

    def _profile(self) -> str:
        """Aktives Profil: das erste, dessen Auslöser gerade zutrifft (sonst "" = normal)."""
        for p in self.store.settings.get("profiles") or []:
            ent = p.get("entity")
            st = self.hass.states.get(ent) if ent else None
            want = str(p.get("state") or "home").lower()
            if st is not None and st.state.lower() == want:
                return p.get("id", "")
        return ""

    def _profile_name(self, pid: str) -> str:
        for p in self.store.settings.get("profiles") or []:
            if p.get("id") == pid:
                return p.get("name") or pid
        return pid

    def _states_of(self, zone: dict) -> dict:
        """Szenen der Zone; im Profil ersetzen dessen Szenen die normalen (fehlende → normal)."""
        states = zone.get("states", {})
        pid = self._profile()
        if pid:
            own = ((zone.get("profiles") or {}).get(pid) or {}).get("states") or {}
            if own:
                states = {**states, **{k: v for k, v in own.items() if isinstance(v, dict)}}
        return states

    def _on_profile_change(self) -> None:
        pid = self._profile()
        if pid == self._cur_profile:
            return
        old, self._cur_profile = self._cur_profile, pid
        self._log(None, "info", M("engine.profile.changed", name=self._profile_name(pid)) if pid
                  else M("engine.profile.normal"))
        for z in self.store.all_zones():
            rt = self.rt.get(z["id"])
            if rt and z.get("type") != "sub":
                rt.used_state = ""      # Szene neu anwenden, auch wenn der Zustand gleich bleibt
                self._restate(z["id"])

    def _state_def(self, state_id: str) -> dict:
        return next((s for s in self.store.states if s.get("id") == state_id), {})

    def _state_cfg(self, zone: dict, state_id: str) -> tuple[str, dict | None, str]:
        states = self._states_of(zone)
        if state_id in states:
            return state_id, states[state_id], ""
        # Ersatz-Zustand des Zustands (Einstellungen), sonst der allgemeine
        own_fb = self._state_def(state_id).get("fallback") or ""
        if own_fb and own_fb in states:
            return own_fb, states[own_fb], M("engine.note.fallback", state=state_id, fb=own_fb)
        fb = self.store.settings.get("fallback_state", "idle")
        if fb in states:
            return fb, states[fb], M("engine.note.fallback", state=state_id, fb=fb)
        return state_id, None, ""

    def _lights_for(self, zone: dict, sid: str, cfg: dict | None) -> dict:
        if not cfg:
            return {}
        lights = {e: c for e, c in (cfg.get("lights") or {}).items() if c.get("active", True)}
        if not lights and cfg.get("fallback"):
            fb = self._states_of(zone).get(cfg["fallback"], {})
            lights = {e: c for e, c in (fb.get("lights") or {}).items() if c.get("active", True)}
        return lights

    # ── Zeitfenster / Helligkeit / Ticket ────────────────────────────────────

    def _time_ok(self, zone: dict) -> tuple[bool, str]:
        if not self.store.settings.get("time_enabled", True):
            return True, M("engine.time.global_off")
        if (zone.get("time_range") or {}).get("day_mode", False):
            return True, M("engine.time.all_day")
        tr = self.store.settings.get("time_window") or {}
        if tr.get("mode") == "manual":
            start, end = tr.get("manual_start", "18:00"), tr.get("manual_end", "07:00")
            now = dt_util.now().strftime("%H:%M")
            inside = (start <= now <= end) if start <= end else (now >= start or now <= end)
            return inside, f"{start}–{end}"
        from homeassistant.helpers.sun import get_astral_event_date

        today = dt_util.now().date()
        sunset = get_astral_event_date(self.hass, "sunset", today)
        sunrise = get_astral_event_date(self.hass, "sunrise", today)
        if not sunset or not sunrise:
            return True, M("engine.time.no_sun")
        so = timedelta(minutes=int(tr.get("sunset_offset", 0)))
        ro = timedelta(minutes=int(tr.get("sunrise_offset", 0)))
        start = sunset + so
        end = sunrise + ro
        now = dt_util.utcnow()
        text = f"{dt_util.as_local(start):%H:%M}–{dt_util.as_local(end):%H:%M}"
        return (now >= start or now <= end), text

    def _lux_entity(self, zone: dict) -> str:
        """Lichtsensor des Raums – eigener oder der eines anderen Raums (lux.from_zone)."""
        cfg = zone.get("lux") or {}
        src = cfg.get("from_zone")
        if src and src != zone.get("id"):
            other = self.store.zones.get(src) or {}
            return str((other.get("lux") or {}).get("entity") or "")
        return str(cfg.get("entity") or "")

    def _lux(self, zone: dict) -> dict:
        cfg = dict(zone.get("lux", {}))
        cfg["entity"] = self._lux_entity(zone)
        """Lichtsensor des Raums: dark = Messwert unter dem Schaltpunkt (max).
        Ohne gültigen Messwert (unavailable/unknown) ist dark False → nur Zeitfenster."""
        out = {"enabled": bool(cfg.get("enabled") and cfg.get("entity")), "value": None,
               "max": cfg.get("max", 30), "ok": None, "dark": False, "entity": cfg.get("entity", ""),
               "from_zone": (zone.get("lux") or {}).get("from_zone", "")}
        if not out["enabled"]:
            return out
        st = self.hass.states.get(cfg["entity"])
        try:
            out["value"] = round(float(st.state), 1) if st else None
            if out["value"] is not None and float(out["value"]).is_integer():
                out["value"] = int(out["value"])
        except (TypeError, ValueError):
            out["value"] = None
        if out["value"] is not None:
            try:
                out["dark"] = out["value"] < float(out["max"])
            except (TypeError, ValueError):
                out["dark"] = False
            out["ok"] = out["dark"]
        return out

    def _ticket_valid(self, rt: ZoneRuntime) -> bool:
        return bool(rt.ticket_until and rt.ticket_until > dt_util.utcnow())

    def _grant_ticket(self, zone_id: str, seconds: int, source: str) -> None:
        rt = self.rt.get(zone_id)
        if not rt:
            return
        rt.ticket_until = dt_util.utcnow() + timedelta(seconds=seconds)
        rt.ticket_source = source
        self._log(zone_id, "ticket", M("engine.ticket.log", source=source, s=seconds))
        # Ablauf: neu bewerten (Anzeige), Ticket selbst prüft Zeitstempel
        self._start_timer(rt, "ticket", seconds * 1000)
        self._evaluate(zone_id)

    # ── Timer ────────────────────────────────────────────────────────────────

    def _off_ms(self, zone: dict, rt: ZoneRuntime) -> int:
        ent = zone["entprellen"]
        # eigene Nachlaufzeit des Zustands (z. B. kuscheln 10 min) geht vor
        own = self._states_of(zone).get(rt.active_state) or {}
        try:
            own_ms = int(own.get("off_ms") or 0)
        except (TypeError, ValueError):
            own_ms = 0
        if own_ms > 0:
            return own_ms
        # Nachlauf des Zustands aus den Einstellungen (gilt für alle Räume ohne eigene Angabe)
        try:
            def_ms = int(self._state_def(rt.active_state).get("off_ms") or 0)
        except (TypeError, ValueError):
            def_ms = 0
        if def_ms > 0:
            return def_ms
        if rt.active_state == "sleep" and int(ent.get("sleep_off_ms", 0)) > 0:
            return int(ent["sleep_off_ms"])
        return int(ent.get("off_ms", 60000))

    def _start_timer(self, rt: ZoneRuntime, kind: str, ms: int) -> None:
        self._cancel_timer(rt, kind)

        @callback
        def _fire(_now) -> None:
            rt.timers.pop(kind, None)
            self._on_timer(rt.zone_id, kind)

        cancel = async_call_later(self.hass, max(ms, 0) / 1000, _fire)
        rt.timers[kind] = Timer(kind, dt_util.utcnow() + timedelta(milliseconds=ms), ms, cancel)

    def _cancel_timer(self, rt: ZoneRuntime, kind: str) -> None:
        t = rt.timers.pop(kind, None)
        if t:
            t.cancel()

    def _cancel_all(self, rt: ZoneRuntime) -> None:
        for kind in list(rt.timers):
            if kind != "state_test":        # Test-Zustand läuft eigenständig ab
                self._cancel_timer(rt, kind)

    def _on_timer(self, zone_id: str, kind: str) -> None:
        zone = self.store.zones.get(zone_id)
        rt = self.rt.get(zone_id)
        if not zone or not rt:
            return
        if zone.get("type") == "sub" and kind in ("on", "off"):
            self._on_sub_timer(zone, rt, kind)
            return
        if kind == "on":
            if rt.occupied and not rt.lit and self._gate(zone, rt)[0]:
                self._switch_on(zone, rt)
                return
        elif kind == "off":
            if not rt.occupied:
                if rt.lit:
                    self._switch_off(zone, rt)
                if rt.manual_pause:
                    rt.manual_pause = False
                    self._log(zone_id, "info", M("engine.pause_ended"))
        elif kind == "prepare":
            if rt.prepared and not rt.lit:
                self._switch_off(zone, rt, M("engine.not_entered"))
        elif kind == "ticket":
            self._log(zone_id, "ticket", M("engine.ticket.expired"))
        elif kind == "follow":
            rt.last_anchor = ""
            self._refollow(zone_id, M("engine.follow.left"), 3)
            return
        elif kind == "state_test":
            self.set_test_state(zone_id, None)
            return
        self._evaluate(zone_id)

    # ── Wecklicht (Sonnenaufgang) ────────────────────────────────────────────
    # Pro Raum einschaltbar. Zwischen Start- und Endzeit fahren die gewählten Lampen
    # (jede mit eigenem Versatz) von 1 % tiefrot über orange auf Endfarbe/-helligkeit.
    # Danach hält das Licht, bis der Haus-Zustand wechselt; dann übernimmt der Raum
    # (Szene des neuen Zustands, normale Präsenz-Logik). Meldet sich als HA-Ereignis
    # „sbl_wake“ (phase: started / done / handover / aborted) – z. B. für Radio und Status.

    WAKE_STOPS = ((0.0, (255, 40, 0)), (0.35, (255, 120, 30)), (0.7, (255, 180, 100)))

    def _wake_schedule(self) -> None:
        if not self._started:
            return

        @callback
        def _tick(_now) -> None:
            self._wake_unsub = None
            try:
                self._wake_tick()
                self._recheck_waiting()
                for z in self.store.all_zones():
                    if (z.get("hold") or {}).get("enabled") and z["id"] in self.rt:
                        self._hold_update(z, self.rt[z["id"]])
            finally:
                self._wake_schedule()

        self._wake_unsub = async_call_later(self.hass, 20, _tick)

    # ── Anlassen, solange ein Sensor über der Schwelle liegt ─────────────────
    # z. B. Bad: Lüfter hängt am Lichtschalter. Über „on_above“ beginnt die Haltung, unter
    # „off_below“ endet sie (Hysterese), spätestens nach „max_min“. Gehalten werden nur die
    # gewählten Lichter, und nur solange sie an sind – SbL schaltet sie dafür nie ein.
    # Von Hand ausgeschaltet → bleibt aus. Sensor ohne Messwert → keine Haltung.

    def _hold_value(self, zone: dict) -> float | None:
        ent = (zone.get("hold") or {}).get("entity")
        st = self.hass.states.get(ent) if ent else None
        try:
            v = round(float(st.state), 1) if st else None
        except (TypeError, ValueError):
            return None
        return int(v) if v is not None and float(v).is_integer() else v

    def _hold_keep(self, zone: dict, rt: ZoneRuntime, targets: list[str]) -> set[str]:
        """Beim Ausschalten: welche der Ziel-Lichter bleiben wegen der Haltung an?"""
        cfg = zone.get("hold") or {}
        if cfg.get("enabled") and not rt.hold_active:
            self._hold_update(zone, rt)          # Wert gerade erst über die Schwelle gegangen?
        if not (cfg.get("enabled") and rt.hold_active):
            return set()
        wanted = set(cfg.get("lights") or [])
        return {e for e in targets if e in wanted and (s := self.hass.states.get(e)) is not None and s.state == "on"}

    def _hold_update(self, zone: dict, rt: ZoneRuntime) -> None:
        cfg = zone.get("hold") or {}
        if not cfg.get("enabled") or not cfg.get("entity"):
            if rt.hold_active or rt.hold_lights:
                self._hold_release(zone, rt, M("engine.hold.why_off"))
            return
        v = self._hold_value(zone)
        on_above, off_below = float(cfg.get("on_above", 70)), float(cfg.get("off_below", 63))
        if v is None:
            if rt.hold_active:
                self._hold_release(zone, rt, M("engine.hold.why_unavailable"))
            return
        if rt.hold_latched and v < off_below:
            rt.hold_latched = False
        now = dt_util.utcnow()
        if not rt.hold_active:
            if v > on_above and not rt.hold_latched:
                rt.hold_active, rt.hold_since = True, now
                self._log(zone["id"], "info", M("engine.hold.start", value=v, on=cfg.get("on_above", 70)))
                self._push_zone(zone["id"])
            return
        max_min = float(cfg.get("max_min", 120) or 0)
        if v < off_below:
            self._hold_release(zone, rt, M("engine.hold.why_below", value=v, off=cfg.get("off_below", 63)))
        elif max_min > 0 and rt.hold_since and now - rt.hold_since >= timedelta(minutes=max_min):
            rt.hold_latched = True
            self._hold_release(zone, rt, M("engine.hold.why_max", min=int(max_min)))
        elif rt.hold_lights and not rt.lit:
            self._evaluate(zone["id"])        # Wert in der Anzeige aktualisieren

    def _hold_release(self, zone: dict, rt: ZoneRuntime, why: str) -> None:
        rt.hold_active, rt.hold_since = False, None
        held, rt.hold_lights = set(rt.hold_lights), set()
        off = sorted(e for e in held - self._lights_used_elsewhere(zone["id"])
                     if (s := self.hass.states.get(e)) is not None and s.state == "on") if not rt.lit else []
        if off:
            self._call("turn_off", {"entity_id": off})
        self._log(zone["id"], "off" if off else "info", M("engine.hold.end", why=why, n=len(off)))
        self._evaluate(zone["id"])

    def _recheck_waiting(self) -> None:
        """Alle 20 s: Räume, in denen jemand wartet, neu prüfen (Zeitfenster öffnet sich)."""
        for zone in self.store.all_zones():
            rt = self.rt.get(zone["id"])
            if rt and rt.occupied and not rt.lit and rt.phase == PHASE_WAITING and zone.get("type") != "sub":
                ok, _ = self._gate(zone, rt)
                if ok:
                    self._evaluate(zone["id"])

    @staticmethod
    def _hm(text: str, default: str) -> tuple[int, int]:
        try:
            h, m = str(text or default).split(":")[:2]
            return int(h), int(m)
        except ValueError:
            h, m = default.split(":")
            return int(h), int(m)

    def _wake_window(self, zone: dict, now: datetime) -> tuple[datetime, datetime]:
        w = zone.get("wake") or {}
        sh, sm = self._hm(w.get("start"), "04:30")
        eh, em = self._hm(w.get("end"), "05:00")
        t0 = now.replace(hour=sh, minute=sm, second=0, microsecond=0)
        t1 = now.replace(hour=eh, minute=em, second=0, microsecond=0)
        if t1 <= t0:
            t1 += timedelta(days=1)
        return t0, t1

    def _wake_skip(self, zone: dict, rt: ZoneRuntime) -> str:
        w = zone.get("wake") or {}
        need = w.get("only_state") or "sleep"
        st = self._active_state(zone)
        if need != "any" and st != need:
            return M("engine.wake.skip_state", state=st, need=need)
        # Ausschluss: Entity an (z. B. Feiertags-Kalender, Urlaubs-Sensor); bei Kalendern
        # optional nur, wenn der laufende Termin ein Stichwort enthält (z. B. „Urlaub“)
        for item in w.get("skip") or []:
            e = item.get("entity", "") if isinstance(item, dict) else str(item)
            word = (item.get("keyword", "") if isinstance(item, dict) else "").strip().lower()
            s = self.hass.states.get(e)
            if s is None or s.state not in ("on", "true", "home"):
                continue
            if word:
                text = f"{s.attributes.get('message', '')} {s.attributes.get('description', '')}".lower()
                if word not in text:
                    continue
                return M("engine.wake.skip_event", name=self._name(e), event=s.attributes.get("message", word))
            return M("engine.wake.skip_on", name=self._name(e))
        return ""

    def _wake_tick(self) -> None:
        now = dt_util.now()
        today = now.strftime("%Y-%m-%d")
        for zone in self.store.all_zones():
            w = zone.get("wake") or {}
            rt = self.rt.get(zone["id"])
            if not rt or not w.get("enabled") or zone.get("type", "room") != "room" or rt.wake_phase:
                continue
            if not self._enabled(zone) or rt.wake_day == today:
                continue
            if now.weekday() not in (w.get("days") if w.get("days") is not None else [0, 1, 2, 3, 4]):
                continue
            t0, t1 = self._wake_window(zone, now)
            if not (t0 <= now < t1):
                continue
            rt.wake_day = today
            why = self._wake_skip(zone, rt)
            if why:
                self._log(zone["id"], "info", M("engine.wake.skipped", why=why))
                continue
            self._wake_start(zone, rt, t0, t1)

    def _wake_start(self, zone: dict, rt: ZoneRuntime, t0: datetime, t1: datetime, test: bool = False) -> None:
        w = zone.get("wake") or {}
        if not [l for l in w.get("lights", []) if l.get("entity", "").startswith("light.")]:
            self._log(zone["id"], "warn", M("engine.wake.no_lights"))
            return
        self._wake_cancel_step(rt)
        cfg_t0, cfg_t1 = self._wake_window(zone, dt_util.now())
        cfg_len = max((cfg_t1 - cfg_t0).total_seconds(), 60)
        rt.wake_phase = "run"
        rt.wake_t0, rt.wake_t1 = t0, t1
        rt.wake_scale = (t1 - t0).total_seconds() / cfg_len
        rt.wake_test = test
        rt.wake_pct = 0
        rt.wake_lights = set()
        self._cancel_timer(rt, "on")
        self._cancel_timer(rt, "off")
        self._log(zone["id"], "on", M("engine.wake.test", time=f"{dt_util.as_local(t1):%H:%M:%S}") if test else
                  M("engine.wake.start", start=f"{dt_util.as_local(t0):%H:%M}", end=f"{dt_util.as_local(t1):%H:%M}"))
        self._wake_event(zone, "started")
        self._wake_step(zone["id"])

    def _wake_color(self, t: float, end: list | tuple) -> list[int]:
        stops = list(self.WAKE_STOPS) + [(1.0, tuple(end))]
        for (a, ca), (b, cb) in zip(stops, stops[1:]):
            if t <= b:
                k = 0 if b == a else (t - a) / (b - a)
                return [round(ca[i] + (cb[i] - ca[i]) * k) for i in range(3)]
        return [int(x) for x in end]

    def _wake_step(self, zone_id: str) -> None:
        zone = self.store.zones.get(zone_id)
        rt = self.rt.get(zone_id)
        if not zone or not rt or rt.wake_phase != "run":
            return
        w = zone.get("wake") or {}
        now = dt_util.utcnow()
        t0, t1 = rt.wake_t0, rt.wake_t1
        total = max((t1 - t0).total_seconds(), 1)
        step = max(0.1, min(30.0, total / 40))
        end_rgb = list(w.get("color") or [255, 214, 170])[:3]
        top = max(1, min(100, int(w.get("brightness", 100))))
        done = now >= t1
        for item in w.get("lights", []):
            ent = item.get("entity", "")
            if not ent.startswith("light."):
                continue
            ls = t0 + timedelta(seconds=float(item.get("offset_min", 0)) * 60 * rt.wake_scale)
            if ls >= t1:
                ls = t1 - timedelta(seconds=min(step, total))
            if now < ls:
                continue
            t = 1.0 if done else max(0.0, min(1.0, (now - ls).total_seconds() / max((t1 - ls).total_seconds(), 0.1)))
            data = {"entity_id": ent, "brightness_pct": max(1, round(1 + (top - 1) * t ** 1.5)),
                    "rgb_color": self._wake_color(t, end_rgb)}
            if not done and ent in rt.wake_lights:
                data["transition"] = round(step, 1)
            self._call("turn_on", data)
            rt.wake_lights.add(ent)
        rt.wake_pct = 100 if done else round(100 * (now - t0).total_seconds() / total)
        if done:
            rt.wake_phase = "hold"
            self._log(zone_id, "on", M("engine.wake.done"))
            self._wake_event(zone, "done")
            hold = 10 if rt.wake_test else float(w.get("hold_min", 120)) * 60
            self._wake_later(rt, hold, lambda: self._wake_hold_over(zone_id))
        else:
            self._wake_later(rt, step, lambda: self._wake_step(zone_id))
        self._evaluate(zone_id)

    def _wake_later(self, rt: ZoneRuntime, seconds: float, fn: Callable[[], None]) -> None:
        self._wake_cancel_step(rt)

        @callback
        def _fire(_now) -> None:
            rt.wake_cancel = None
            fn()

        rt.wake_cancel = async_call_later(self.hass, seconds, _fire)

    def _wake_cancel_step(self, rt: ZoneRuntime) -> None:
        if rt.wake_cancel:
            rt.wake_cancel()
            rt.wake_cancel = None

    def _wake_hold_over(self, zone_id: str) -> None:
        zone = self.store.zones.get(zone_id)
        rt = self.rt.get(zone_id)
        if not zone or not rt or rt.wake_phase != "hold":
            return
        if rt.wake_test:
            self._wake_end(zone, rt, M("engine.wake.why_test_done"), adopt=False, event="aborted", turn_off=True)
        else:
            self._wake_end(zone, rt, M("engine.wake.why_hold_over"), adopt=True, event="handover")

    def _wake_end(self, zone: dict, rt: ZoneRuntime, why: str, adopt: bool, event: str,
                  restate: bool = True, turn_off: bool = False) -> None:
        if not rt.wake_phase:
            return
        self._wake_cancel_step(rt)
        rt.wake_phase = ""
        lights = set(rt.wake_lights)
        rt.wake_lights = set()
        rt.wake_test = False
        on = {e for e in lights if (s := self.hass.states.get(e)) is not None and s.state == "on"}
        if turn_off:
            off = sorted(on - rt.applied - self._lights_used_elsewhere(zone["id"]))
            if off:
                self._call("turn_off", {"entity_id": off, "transition": 2})
            self._log(zone["id"], "off", M("engine.wake.end_off", why=why))
        elif adopt and on:
            rt.lit = True
            rt.prepared = False
            rt.manual_pause = False
            rt.applied |= on
            rt.used_state = ""          # Raum stellt beim nächsten Bewerten seine Szene ein
            self._log(zone["id"], "on", M("engine.wake.end_adopt", why=why, n=len(on)))
        else:
            self._log(zone["id"], "info", M("engine.wake.end", why=why))
        self._wake_event(zone, event)
        if restate:
            self._restate(zone["id"])
        else:
            self._push_zone(zone["id"])

    def _wake_event(self, zone: dict, phase: str) -> None:
        bus = getattr(self.hass, "bus", None)
        if bus is not None:
            bus.async_fire("sbl_wake", {"zone_id": zone["id"], "zone": zone.get("name", ""), "phase": phase})

    def wake_test(self, zone_id: str, seconds: int = 60) -> None:
        zone = self.store.zones.get(zone_id)
        rt = self.rt.get(zone_id)
        if not zone or not rt:
            return
        if rt.wake_phase:
            self._wake_end(zone, rt, M("engine.wake.why_new_test"), adopt=False, event="aborted", turn_off=True)
        now = dt_util.utcnow()
        self._wake_start(zone, rt, now, now + timedelta(seconds=max(3, int(seconds))), test=True)

    def wake_stop(self, zone_id: str) -> None:
        zone = self.store.zones.get(zone_id)
        rt = self.rt.get(zone_id)
        if zone and rt and rt.wake_phase:
            self._wake_end(zone, rt, M("engine.wake.why_cancel"), adopt=not rt.wake_test, event="aborted",
                           turn_off=rt.wake_test)

    def _wake_status(self, zone: dict, rt: ZoneRuntime) -> dict:
        w = zone.get("wake") or {}
        out = {"enabled": bool(w.get("enabled")) and zone.get("type", "room") == "room",
               "phase": rt.wake_phase, "pct": rt.wake_pct, "test": rt.wake_test,
               "start": w.get("start", "04:30"), "end": w.get("end", "05:00"),
               "until": rt.wake_t1.isoformat() if rt.wake_phase and rt.wake_t1 else None, "next": None}
        if out["enabled"] and not rt.wake_phase:
            now = dt_util.now()
            days = w.get("days") if w.get("days") is not None else [0, 1, 2, 3, 4]
            for d in range(8):
                day = now + timedelta(days=d)
                t0, _ = self._wake_window(zone, day)
                if day.weekday() in days and t0 > now and not (d == 0 and rt.wake_day == now.strftime("%Y-%m-%d")):
                    out["next"] = t0.isoformat()
                    break
        return out

    # ── Aktionen von außen (Dashboard, Services) ─────────────────────────────

    def force_presence(self, zone_id: str, value: bool | None) -> None:
        rt = self.rt.get(zone_id)
        if not rt:
            return
        rt.override = value
        self._log(zone_id, "test", M("engine.test.on") if value else (M("engine.test.off") if value is False else M("engine.test.end")))
        self._read_sensors(zone_id)
        self._evaluate(zone_id)

    def set_test_state(self, zone_id: str, state: str | None, minutes: int = 30) -> None:
        """Zone nimmt bis auf Widerruf (max. `minutes`) diesen Zustand statt des Haus-Zustands."""
        rt = self.rt.get(zone_id)
        if not rt:
            return
        rt.test_state = state or None
        self._cancel_timer(rt, "state_test")
        if rt.test_state:
            self._start_timer(rt, "state_test", minutes * 60 * 1000)
            self._log(zone_id, "test", M("engine.test.state", state=rt.test_state, min=minutes))
        else:
            self._log(zone_id, "test", M("engine.test.state_end"))
        self._restate(zone_id)

    def grant_ticket(self, zone_id: str, seconds: int | None = None) -> None:
        zone = self.store.zones.get(zone_id)
        if zone:
            self._grant_ticket(zone_id, int(seconds or zone["ticket"].get("time", 30)), M("engine.ticket.manual"))

    def activate(self, zone_id: str, state: str | None = None) -> None:
        zone = self.store.zones.get(zone_id)
        rt = self.rt.get(zone_id)
        if not zone or not rt:
            return
        sid = state or rt.active_state
        sid, cfg, _ = self._state_cfg(zone, sid)
        lights = self._lights_for(zone, sid, cfg)
        if not lights:
            self._log(zone_id, "warn", M("engine.activate.no_lights", state=sid))
            return
        self._cancel_timer(rt, "prepare")
        self._apply(zone, rt, lights, (cfg or {}).get("transition", 0))
        rt.lit, rt.prepared, rt.manual_pause, rt.used_state = True, False, False, sid
        self._log(zone_id, "on", M("engine.activated", state=sid))
        self._evaluate(zone_id)

    def reset(self, zone_id: str) -> None:
        zone = self.store.zones.get(zone_id)
        rt = self.rt.get(zone_id)
        if not zone or not rt:
            return
        self._cancel_all(rt)
        if rt.wake_phase:
            self._wake_end(zone, rt, M("engine.why_reset"), adopt=True, event="aborted", restate=False)
        if rt.lit or rt.prepared:
            self._switch_off(zone, rt, M("engine.why_reset"))
        rt.ticket_until = None
        rt.manual_pause = False
        rt.override = None
        rt.test_state = None
        self._cancel_timer(rt, "state_test")
        rt.active_state = self._active_state(zone)
        self._log(zone_id, "info", M("engine.reset"))
        self._read_sensors(zone_id)
        rt.occupied = False  # neu erkennen lassen
        self._evaluate(zone_id)

    def set_global_enabled(self, enabled: bool) -> None:
        self._log(None, "info", M("engine.enabled") if enabled else M("engine.paused"))
        for zid in list(self.rt):
            self._evaluate(zid)
        self._broadcast_global()

    def preview_lights(self, lights: dict, transition: float = 0.5) -> None:
        """Live-Vorschau im Editor: Lichter sofort so einstellen."""
        dummy = ZoneRuntime("_preview")
        self._apply({"id": "_preview"}, dummy, lights, transition)

    # ── Status / Live-Daten ──────────────────────────────────────────────────

    def zone_status(self, zone_id: str) -> dict | None:
        zone = self.store.zones.get(zone_id)
        rt = self.rt.get(zone_id)
        if not zone or not rt:
            return None
        now = dt_util.utcnow()
        sid, cfg, note = self._state_cfg(zone, rt.active_state or self._active_state(zone))
        time_ok, time_text = self._time_ok(zone)
        timers = {
            k: {"until": t.until.isoformat(), "total_ms": t.total_ms,
                "remaining_ms": max(0, int((t.until - now).total_seconds() * 1000))}
            for k, t in rt.timers.items()
        }
        ticket_ms = max(0, int((rt.ticket_until - now).total_seconds() * 1000)) if rt.ticket_until else 0
        return {
            "id": zone_id,
            "parent": zone.get("parent", ""),
            "phase": rt.phase,
            "reason": rt.reason,
            "reason_i18n": as_json(rt.reason),
            "occupied": rt.occupied,
            "sensor_occupied": rt.sensor_occupied,
            "override": rt.override,
            "persons": rt.persons if rt.occupied else 0,
            "lit": rt.lit,
            "prepared": rt.prepared,
            "manual_pause": rt.manual_pause,
            "applied": sorted(rt.applied),
            "follow": {
                "enabled": bool((zone.get("follow") or {}).get("enabled")) and zone.get("type", "room") == "room",
                "state_off": rt.lit and (rt.used_state or "") in ((zone.get("follow") or {}).get("off_states") or []),
                "anchors": [a["name"] for a in self._anchors_for(zone)] if zone.get("type", "room") == "room" else [],
                "at": [a["name"] for a in self._anchors_for(zone) if self.rt.get(a["id"]) and self.rt[a["id"]].occupied]
                      if zone.get("type", "room") == "room" else [],
                "last": (self.store.zones.get(rt.last_anchor) or {}).get("name", ""),
                "faded": rt.faded,
            },
            "dim": {
                "enabled": bool((zone.get("dimmer") or {}).get("enabled")) and zone.get("type", "room") == "room",
                "entity": (zone.get("dimmer") or {}).get("entity", ""),
                "pct": round(rt.dim * 100),
                "state": rt.dim_state,
                "until": (rt.dim_off + timedelta(minutes=float((zone.get("dimmer") or {}).get("memory_min", 30)))).isoformat()
                         if rt.dim_off and rt.dim != 1.0 else None,
            },
            "wake": self._wake_status(zone, rt),
            "timers": timers,
            "ticket": {
                "required": bool(zone["ticket"].get("enabled")),
                "valid": ticket_ms > 0,
                "remaining_ms": ticket_ms,
                "source": rt.ticket_source if ticket_ms > 0 else "",
                "source_i18n": as_json(rt.ticket_source) if ticket_ms > 0 else None,
            },
            "sensors": [self._sensor_info(s) for s in zone["sensors"]],
            "state": {
                "active": rt.active_state,
                "used": sid,
                "note": note,
                "note_i18n": as_json(note),
                "blocked": bool(cfg is None or cfg.get("blocked")),
                "has_lights": bool(self._lights_for(zone, sid, cfg)),
                "entity": zone.get("state_entity") or self.store.settings.get("state_entity_id"),
                "test": rt.test_state,
                "profile": self._profile(),
            },
            "time": {"ok": time_ok, "text": time_text, "text_i18n": as_json(time_text)},
            "lux": self._lux(zone),
            "hold": {
                "enabled": bool((zone.get("hold") or {}).get("enabled")),
                "active": rt.hold_active,
                "value": self._hold_value(zone),
                "since": rt.hold_since.isoformat() if rt.hold_since else None,
                "latched": rt.hold_latched,
                "lights": sorted(rt.hold_lights),
            },
            "enabled": self._enabled(zone),
        }

    def global_status(self) -> dict:
        entity = self.store.settings.get("state_entity_id")
        st = self.hass.states.get(entity) if entity else None
        return {
            "enabled": bool(self.store.settings.get("enabled", True)),
            "state_entity": entity,
            "state_raw": st.state if st else None,
            "active_state": self._active_state({"state_entity": ""}),
            "profile": self._profile(),
            "profile_name": self._profile_name(self._profile()) if self._profile() else "",
            "server_time": dt_util.utcnow().isoformat(),
        }

    def snapshot(self) -> dict:
        return {
            "type": "snapshot",
            "global": self.global_status(),
            "zones": {zid: self.zone_status(zid) for zid in self.rt},
        }

    def get_log(self, zone_id: str | None = None) -> list[dict]:
        if zone_id:
            rt = self.rt.get(zone_id)
            return list(rt.log) if rt else []
        return list(self._global_log)

    def add_listener(self, cb: Callable[[dict], None]) -> Callable[[], None]:
        self._listeners.add(cb)

        def _remove() -> None:
            self._listeners.discard(cb)

        return _remove

    def _broadcast(self, msg: dict) -> None:
        for cb in list(self._listeners):
            try:
                cb(msg)
            except Exception as err:  # noqa: BLE001
                _LOGGER.debug("SbL: Listener-Fehler: %s", err)

    # ── Laufzeit über Neustarts retten ─────────────────────────────────────────
    # Welche Zone hat welche Lichter eingeschaltet? Ohne das bleibt Licht nach einem
    # HA-Neustart an, weil SbL nicht mehr weiß, dass es selbst eingeschaltet hat.

    def _runtime_snapshot(self) -> dict:
        snap = {zid: {"applied": sorted(rt.applied), "used_state": rt.used_state}
                for zid, rt in self.rt.items()
                if rt.lit and rt.applied and (self.store.zones.get(zid) or {}).get("type") != "sub"}
        for zid, rt in self.rt.items():
            if rt.hold_lights:
                snap.setdefault(zid, {})["hold"] = {"lights": sorted(rt.hold_lights),
                                                    "since": rt.hold_since.isoformat() if rt.hold_since else None}
        return snap

    def _save_runtime(self) -> None:
        snap = self._runtime_snapshot()
        if snap == getattr(self, "_runtime_saved", None):
            return
        self._runtime_saved = snap
        path = self.store.path("runtime.json")

        def _write() -> None:
            tmp = f"{path}.{time.monotonic_ns()}.tmp"   # eigene Zwischendatei je Speichern (sonst Wettlauf)
            with open(tmp, "w", encoding="utf-8") as fh:
                json.dump(snap, fh)
            os.replace(tmp, path)

        self.hass.async_add_executor_job(_write)

    async def _restore_runtime(self) -> None:
        path = self.store.path("runtime.json")

        def _read() -> dict:
            try:
                with open(path, encoding="utf-8") as fh:
                    return json.load(fh)
            except (FileNotFoundError, ValueError):
                return {}

        data = await self.hass.async_add_executor_job(_read)
        for zid, info in (data or {}).items():
            rt = self.rt.get(zid)
            if not rt or zid not in self.store.zones:
                continue
            hold = info.get("hold") or {}
            hon = {e for e in hold.get("lights", []) if (st := self.hass.states.get(e)) and st.state == "on"}
            if hon:
                rt.hold_lights, rt.hold_active = hon, True
                rt.hold_since = dt_util.parse_datetime(hold["since"]) if hold.get("since") else dt_util.utcnow()
            on = {e for e in info.get("applied", []) if (st := self.hass.states.get(e)) and st.state == "on"}
            if not on:
                continue
            rt.lit = True
            rt.applied = on
            rt.used_state = info.get("used_state", "")
            self._log(zid, "info", M("engine.restored", n=len(on)))
        self._runtime_saved = self._runtime_snapshot()

    def _push_zone(self, zone_id: str) -> None:
        self._save_runtime()
        status = self.zone_status(zone_id)
        if status is None:
            return
        self._broadcast({"type": "zone", "zone": status, "server_time": dt_util.utcnow().isoformat()})
        async_dispatcher_send(self.hass, SIGNAL_ZONE_UPDATED.format(zone_id))

    def _broadcast_global(self) -> None:
        self._broadcast({"type": "global", "global": self.global_status()})
        async_dispatcher_send(self.hass, SIGNAL_GLOBAL_UPDATED)

    def _log(self, zone_id: str | None, level: str, msg: str) -> None:
        entry = {"ts": dt_util.utcnow().isoformat(), "level": level, "msg": str(msg), "zone_id": zone_id}
        if (i18n := as_json(msg)) is not None:
            entry["i18n"] = i18n
        if zone_id and zone_id in self.rt:
            self.rt[zone_id].log.append(entry)
            zone = self.store.zones.get(zone_id)
            _LOGGER.debug("SbL [%s] %s", zone["name"] if zone else zone_id, msg)
        self._global_log.append(entry)
        self._broadcast({"type": "log", "entry": entry})

    # ── Hilfen ───────────────────────────────────────────────────────────────

    def _name(self, entity_id: str) -> str:
        st = self.hass.states.get(entity_id)
        if st and st.attributes.get("friendly_name"):
            return st.attributes["friendly_name"]
        for s in self.store.sensors:
            if s.get("entity_id") == entity_id and s.get("friendly_name"):
                return s["friendly_name"]
        return entity_id

    @staticmethod
    def _fmt_ms(ms: int) -> str:
        s = ms / 1000
        if s < 60:
            return f"{s:.0f} s" if s >= 1 else f"{ms} ms"
        return f"{s / 60:.1f} min"
