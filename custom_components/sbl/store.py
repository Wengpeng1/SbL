"""SbL – Speicher: hält Zonen, States und Settings im Speicher und schreibt sie nach .storage/sbl/."""
from __future__ import annotations

import copy
import math
import json
import logging
import os
import re
import unicodedata
from datetime import datetime

from homeassistant.core import HomeAssistant

from .const import (
    DEFAULT_SETTINGS,
    DEFAULT_STATE_ENTITY_ID,
    DEFAULT_STATES,
    LEGACY_MENU_STATES,
    LEGACY_STATE_ENTITY_ID,
    PROTECTED_STATES,
    REQUEST_MODES,
    SENSORS_FILE,
    SETTINGS_FILE,
    STATES_FILE,
    STORAGE_DIR,
    ZONES_INDEX_FILE,
    default_zone,
)

_LOGGER = logging.getLogger(__name__)


def deep_merge(base: dict, patch: dict) -> dict:
    """Patch rekursiv in eine Kopie von base mischen (Listen werden ersetzt)."""
    out = copy.deepcopy(base)
    for key, val in (patch or {}).items():
        if isinstance(val, dict) and isinstance(out.get(key), dict):
            # "lights" und "states" komplett ersetzen, sonst bleiben gelöschte Lichter hängen
            if key in ("lights",):
                out[key] = copy.deepcopy(val)
            else:
                out[key] = deep_merge(out[key], val)
        else:
            out[key] = copy.deepcopy(val)
    return out


def slugify(name: str) -> str:
    name = (name or "").strip().lower()
    for a, b in (("ä", "ae"), ("ö", "oe"), ("ü", "ue"), ("ß", "ss")):
        name = name.replace(a, b)
    name = unicodedata.normalize("NFKD", name)
    name = "".join(c for c in name if not unicodedata.combining(c))
    name = re.sub(r"[^a-z0-9]+", "_", name).strip("_")
    return name or "zone"


def normalize_state(st: dict) -> dict:
    """Zustand: id, Name, Symbol, Farbe, Ersatz-Zustand, Nachlauf (ms, 0 = Raum-Einstellung)."""
    sid = str(st.get("id") or "").strip().lower()
    color = str(st.get("color") or "").strip()
    try:
        off_ms = max(0, int(st.get("off_ms") or 0))
    except (TypeError, ValueError):
        off_ms = 0
    return {
        "id": sid,
        "label": str(st.get("label") or sid),
        "icon": str(st.get("icon") or "mdi:circle-outline"),
        "color": color if color.startswith("#") and len(color) in (4, 7) else "",
        "fallback": str(st.get("fallback") or "").strip().lower(),
        "off_ms": off_ms,
        "protected": sid in PROTECTED_STATES,
    }


def normalize_zone(zone: dict, settings: dict | None = None) -> dict:
    """Zone auf die aktuelle Struktur bringen (auch alte Dateien aus 0.1.0)."""
    z = deep_merge(default_zone(settings), zone or {})

    # 0.1.0: ein einzelner Sensor in sensor_entity
    legacy = z.pop("sensor_entity", None)
    if legacy and not any(s.get("entity") == legacy for s in z["sensors"]):
        z["sensors"].insert(0, {"entity": legacy, "min": 1})
    z["sensors"] = [
        {"entity": s.get("entity", ""), "min": float(s.get("min", 1) or 1)}
        for s in z["sensors"]
        if isinstance(s, dict) and s.get("entity")
    ]

    # Zeitfenster ist global (settings.time_window); pro Raum nur noch „immer schalten“
    z["time_range"] = {"day_mode": bool((z.get("time_range") or {}).get("day_mode", False))}
    lux = z.get("lux") or {}
    try:
        lux_max = float(lux.get("max", 30))
    except (TypeError, ValueError):
        lux_max = 30.0
    z["lux"] = {"enabled": bool(lux.get("enabled")), "entity": str(lux.get("entity") or ""),
                "max": int(lux_max) if lux_max.is_integer() else lux_max,
                # Lichtsensor eines anderen Raums mitbenutzen (dann zählt dessen entity, Schaltpunkt bleibt eigener)
                "from_zone": str(lux.get("from_zone") or "") if str(lux.get("from_zone") or "") != z.get("id") else ""}

    hold = z.get("hold") or {}
    def _f(v, d):
        try:
            return float(v)
        except (TypeError, ValueError):
            return float(d)
    z["hold"] = {"enabled": bool(hold.get("enabled")), "entity": str(hold.get("entity") or ""),
                 "on_above": _f(hold.get("on_above"), 70), "off_below": _f(hold.get("off_below"), 63),
                 "max_min": max(0, int(_f(hold.get("max_min"), 120))),
                 "lights": [str(e) for e in (hold.get("lights") or []) if e]}
    for k in ("on_above", "off_below"):
        if z["hold"][k].is_integer():
            z["hold"][k] = int(z["hold"][k])

    # alte Felder entfernen
    for key in ("delay", "logs", "updated_at_legacy"):
        z.pop(key, None)
    z["entprellen"].pop("enabled", None)

    # Profile (z. B. „Mit Besuch“): nur geänderte Szenen; None = Profil-Szene gelöscht
    profs = z.get("profiles") if isinstance(z.get("profiles"), dict) else {}
    z["profiles"] = {
        str(pid): {"states": {sid: st for sid, st in ((p or {}).get("states") or {}).items() if isinstance(st, dict)}}
        for pid, p in profs.items() if pid
    }
    z["profiles"] = {pid: p for pid, p in z["profiles"].items() if p["states"]}

    # Lichter: color_temp (Mired) → color_temp_kelvin
    all_states = list(z.get("states", {}).values()) + [st for p in z["profiles"].values() for st in p["states"].values()]
    for st in all_states:
        st.setdefault("blocked", False)
        st.setdefault("transition", 0)
        try:
            st["off_ms"] = max(0, int(st.get("off_ms") or 0))   # 0 = Ausschaltzeit des Raums
        except (TypeError, ValueError):
            st["off_ms"] = 0
        st.setdefault("fallback", "")
        lights = st.get("lights") or {}
        for cfg in lights.values():
            mired = cfg.pop("color_temp", None)
            if mired and not cfg.get("color_temp_kelvin"):
                try:
                    cfg["color_temp_kelvin"] = int(round(1000000 / float(mired)))
                except (ValueError, ZeroDivisionError):
                    pass
            cfg.setdefault("active", True)
        st["lights"] = lights

    if z.get("type") not in ("room", "transfer", "sub"):
        z["type"] = "room"
    # Unterzone (z. B. Couch im Wohnzimmer): gehört zu einem Raum
    z["parent"] = str(z.get("parent") or "") if z["type"] == "sub" else ""
    if z["parent"] == z["id"]:
        z["parent"] = ""
    z["transfer"]["neighbors"] = [n for n in z["transfer"].get("neighbors", []) if n and n != z["id"]]

    # Zusatzfunktionen ohne eigenen Schalter (die übrigen haben „enabled“ im eigenen Block).
    # Fehlt der Block (Dateien vor 0.3), gilt: an, wenn schon benutzt – am Verhalten ändert sich nichts.
    ep = z["entprellen"]
    has_lamps = any((st or {}).get("lights") for st in (z.get("states") or {}).values())
    raw_feat = (zone or {}).get("features")
    if isinstance(raw_feat, dict):
        feat = dict(raw_feat)
        feat.setdefault("own_light", has_lamps)
    else:
        feat = {
            "neighbors": bool(z["transfer"]["neighbors"]),
            "extra_times": ep.get("sleep_off_ms") != ep.get("off_ms") or ep.get("handoff_off_ms") != ep.get("off_ms"),
            "own_state": bool(z.get("state_entity")),
            "own_light": has_lamps,
        }
    z["features"] = {k: bool(feat.get(k)) for k in ("neighbors", "extra_times", "own_state", "own_light")}
    f = z["features"]
    if z["type"] == "transfer":
        f["neighbors"] = True                      # eine Tür ohne Nachbarn ergibt keinen Sinn
        if not f["own_light"]:                     # Tür ohne Lampen: Zeiten und Zustand spielen keine Rolle
            f["extra_times"] = f["own_state"] = False
    else:
        f["own_light"] = False                     # nur für Türen; Räume haben immer Licht
    if z["type"] == "sub":                         # Unterzonen übernehmen das vom Raum
        f["neighbors"] = f["extra_times"] = f["own_state"] = False
    if not f["extra_times"]:
        ep["sleep_off_ms"] = ep["handoff_off_ms"] = ep["off_ms"]   # aus = überall die normale Ausschaltzeit
    if not f["own_state"]:
        z["state_entity"] = ""
    dash = z.get("dashboard", {}) or {}
    pos = dash.get("position") or {"x": 40, "y": 40}
    z["dashboard"] = {"position": {"x": round(float(pos.get("x", 40))), "y": round(float(pos.get("y", 40)))}}
    size = dash.get("size")
    if isinstance(size, dict) and size.get("w") and size.get("h"):
        z["dashboard"]["size"] = {"w": max(40, round(float(size["w"]))), "h": max(40, round(float(size["h"])))}
    # Lage der Licht-Symbole in der Raumfläche (relativ zur Ecke oben links)
    lpos = dash.get("lights")
    if isinstance(lpos, dict):
        z["dashboard"]["lights"] = {
            str(e): {"x": round(float(p.get("x", 0))), "y": round(float(p.get("y", 0))),
                     **({"kind": str(p["kind"])} if p.get("kind") else {})}
            for e, p in lpos.items() if isinstance(p, dict)
        }
    # Radar-Symbol: Lage im Raum, Blickrichtung (Grad, 0 = nach unten), Maßstab (px pro Meter), gespiegelt
    rad = dash.get("radar")
    if isinstance(rad, dict) and rad.get("x") is not None:
        try:
            z["dashboard"]["radar"] = {
                "x": round(float(rad.get("x", 0))), "y": round(float(rad.get("y", 0))),
                "rot": round(float(rad.get("rot", 0))) % 360,
                "scale": max(5.0, min(400.0, round(float(rad.get("scale", 60)), 1))),
                "mirror": bool(rad.get("mirror", False)),
            }
            # eingemessen: Radar-mm -> Raum-px als [a, b, c, d, e, f] (X = a*x + b*y + c, Y = d*x + e*y + f)
            aff = rad.get("affine")
            if isinstance(aff, list) and len(aff) == 6:
                aff = [float(v) for v in aff]
                if all(math.isfinite(v) for v in aff) and abs(aff[0] * aff[4] - aff[1] * aff[3]) > 1e-9:
                    z["dashboard"]["radar"]["affine"] = [round(v, 6) for v in aff]
            # Punktpaare des Einmessens (zum Ergänzen/Wiederholen): Radar-mm r, Karten-px m
            pairs = []
            for p in rad.get("pairs") or []:
                try:
                    pairs.append({"r": {"x": round(float(p["r"]["x"])), "y": round(float(p["r"]["y"]))},
                                  "m": {"x": round(float(p["m"]["x"])), "y": round(float(p["m"]["y"]))}})
                except (KeyError, TypeError, ValueError):
                    continue
            if pairs:
                z["dashboard"]["radar"]["pairs"] = pairs[:12]
        except (TypeError, ValueError):
            pass
    return z


class SblStore:
    """Alle SbL-Daten. Nur diese Klasse liest und schreibt Dateien."""

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self.zones: dict[str, dict] = {}
        self.order: list[str] = []
        self.states: list[dict] = []
        self.settings: dict = {}
        self.sensors: list[dict] = []

    # ── Pfade ────────────────────────────────────────────────────────────────

    def path(self, filename: str) -> str:
        return self.hass.config.path(".storage", STORAGE_DIR, filename)

    def _read(self, filename: str):
        try:
            with open(self.path(filename), encoding="utf-8") as fh:
                return json.load(fh)
        except FileNotFoundError:
            return None
        except Exception as err:  # noqa: BLE001
            _LOGGER.error("SbL: %s nicht lesbar: %s", filename, err)
            return None

    def _write(self, filename: str, data) -> None:
        path = self.path(filename)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        tmp = f"{path}.tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(data, fh, indent=2, ensure_ascii=False)
        os.replace(tmp, path)

    def _delete(self, filename: str) -> None:
        try:
            os.remove(self.path(filename))
        except FileNotFoundError:
            pass

    async def _async_write(self, filename: str, data) -> None:
        await self.hass.async_add_executor_job(self._write, filename, copy.deepcopy(data))

    # ── Laden ────────────────────────────────────────────────────────────────

    async def async_load(self) -> None:
        await self.hass.async_add_executor_job(self._load_all)

    def _load_all(self) -> None:
        raw_settings = self._read(SETTINGS_FILE)
        settings = raw_settings or {}
        self.settings = deep_merge(DEFAULT_SETTINGS, settings)
        # 0.2.0 → Status-Knopf war fest auf „Ereignis“ (eigene Automation setzt den Zustand): so lassen
        legacy_menu = raw_settings is not None and "status_request" not in settings
        if legacy_menu:
            self.settings["status_request"] = {"mode": "event"}
        if (self.settings.get("status_request") or {}).get("mode") not in REQUEST_MODES:
            self.settings["status_request"] = {"mode": "entity"}
        if self.settings.get("state_entity_id") in ("", None, LEGACY_STATE_ENTITY_ID):
            self.settings["state_entity_id"] = DEFAULT_STATE_ENTITY_ID
        self._write(SETTINGS_FILE, self.settings)

        states = [normalize_state(s) for s in ((self._read(STATES_FILE) or {}).get("states") or []) if isinstance(s, dict)]
        ids = {s["id"] for s in states}
        for st in DEFAULT_STATES:
            if st["id"] not in ids:
                states.append(normalize_state(st))
                ids.add(st["id"])
        self.states = states

        self.sensors = (self._read(SENSORS_FILE) or {}).get("sensors") or []

        index = (self._read(ZONES_INDEX_FILE) or {}).get("zones") or []
        raws: list[tuple[str, str, dict]] = []
        for entry in index:
            zid = entry.get("id")
            if not zid:
                continue
            fname = entry.get("file") or f"zone_{zid}.json"
            raw = self._read(fname) or {}
            raw.setdefault("id", zid)
            raw.setdefault("name", entry.get("name", zid))
            if "dashboard" not in raw and entry.get("dashboard"):
                raw["dashboard"] = entry["dashboard"]
            raws.append((zid, fname, raw))

        # 0.2.x: Zeitfenster pro Zone → ein globales (Wohnzimmer bzw. erste Zone mit Zeitfenster)
        migrate = "time_window" not in settings
        if migrate:
            src = next((r.get("time_range") for zid, _, r in raws
                        if zid == "wohnzimmer" and isinstance(r.get("time_range"), dict)), None)
            if src is None or src.get("day_mode", True):
                src = next((r["time_range"] for _, _, r in raws
                            if isinstance(r.get("time_range"), dict) and not r["time_range"].get("day_mode", True)), None)
            if src:
                tw = dict(self.settings["time_window"])
                tw.update({k: src[k] for k in tw if k in src})
                self.settings["time_window"] = tw
            self.settings.get("defaults", {}).pop("sunset_offset", None)
            self.settings.get("defaults", {}).pop("sunrise_offset", None)
            self._write(SETTINGS_FILE, self.settings)
            _LOGGER.info("SbL: Zeitfenster global übernommen: %s", self.settings["time_window"])

        # 0.2.0: Werte des alten festen Status-Menüs und Zustände, für die Zonen Szenen haben,
        # als eigene Zustände übernehmen (Szenen, Nachlauf und Profile bleiben unverändert)
        if legacy_menu:
            extra = list(LEGACY_MENU_STATES)
            for _, _, r in raws:
                extra += [k for k in (r.get("states") or {}) if isinstance(k, str)]
            added = []
            for sid in extra:
                if sid and sid not in ids:
                    states.append(normalize_state({"id": sid, "label": sid.capitalize()}))
                    ids.add(sid)
                    added.append(sid)
            self._write(STATES_FILE, {"states": states})
            self._write(SETTINGS_FILE, self.settings)
            _LOGGER.info("SbL: Status-Knopf bleibt auf Ereignis; als eigene Zustände übernommen: %s", added or "–")

        self.zones, self.order = {}, []
        for zid, fname, raw in raws:
            # alte Zonen ohne Angabe waren „immer“ (day_mode True war der Standard)
            if migrate:
                raw["time_range"] = {"day_mode": bool((raw.get("time_range") or {}).get("day_mode", True))}
            self.zones[zid] = normalize_zone(raw, self.settings)
            if migrate:
                self._write(fname, self.zones[zid])
            self.order.append(zid)
        _LOGGER.info("SbL: %d Zone(n) geladen", len(self.zones))

    # ── Zonen ────────────────────────────────────────────────────────────────

    def all_zones(self) -> list[dict]:
        return [self.zones[z] for z in self.order if z in self.zones]

    def device_zones(self) -> list[dict]:
        """Zonen mit eigenem HA-Gerät: Räume und Unterzonen, keine Türen (Übergänge)."""
        return [z for z in self.all_zones() if z.get("type") != "transfer"]

    def new_zone_id(self, name: str) -> str:
        base = slugify(name)
        zid, n = base, 2
        while zid in self.zones:
            zid, n = f"{base}_{n}", n + 1
        return zid

    async def _save_index(self) -> None:
        index = {
            "zones": [
                {"id": z, "name": self.zones[z]["name"], "file": f"zone_{z}.json"}
                for z in self.order if z in self.zones
            ]
        }
        await self._async_write(ZONES_INDEX_FILE, index)

    async def async_save_zone(self, zone: dict) -> tuple[dict, bool]:
        """Zone komplett speichern. Gibt (zone, neu_angelegt) zurück."""
        zid = zone.get("id") or self.new_zone_id(zone.get("name", ""))
        created = zid not in self.zones
        zone = dict(zone, id=zid)
        if not created and "dashboard" not in zone:
            zone["dashboard"] = self.zones[zid]["dashboard"]
        z = normalize_zone(zone, self.settings)
        z["updated_at"] = datetime.now().isoformat(timespec="seconds")
        self.zones[zid] = z
        if created:
            self.order.append(zid)
        await self._async_write(f"zone_{zid}.json", z)
        await self._save_index()
        return z, created

    async def async_patch_zone(self, zone_id: str, patch: dict) -> dict | None:
        if zone_id not in self.zones:
            return None
        z = normalize_zone(deep_merge(self.zones[zone_id], patch), self.settings)
        z["id"] = zone_id
        z["updated_at"] = datetime.now().isoformat(timespec="seconds")
        self.zones[zone_id] = z
        await self._async_write(f"zone_{zone_id}.json", z)
        if "name" in patch:
            await self._save_index()
        return z

    async def async_delete_zone(self, zone_id: str) -> bool:
        if zone_id not in self.zones:
            return False
        self.zones.pop(zone_id)
        self.order = [z for z in self.order if z != zone_id]
        # aus Nachbarlisten anderer Zonen entfernen
        for other in self.zones.values():
            nb = other["transfer"]["neighbors"]
            if zone_id in nb:
                other["transfer"]["neighbors"] = [n for n in nb if n != zone_id]
                await self._async_write(f"zone_{other['id']}.json", other)
        await self.hass.async_add_executor_job(self._delete, f"zone_{zone_id}.json")
        await self._save_index()
        return True

    # ── States / Settings / Sensoren ─────────────────────────────────────────

    async def async_save_states(self, states: list[dict]) -> None:
        clean, seen = [], set()
        for st in states:
            if not isinstance(st, dict):
                continue
            n = normalize_state({**st, "id": slugify(st.get("id") or st.get("label", ""))})
            if not n["id"] or n["id"] in seen:
                continue
            seen.add(n["id"])
            clean.append(n)
        ids = {s["id"] for s in clean}
        for st in clean:                 # Ersatz nur auf vorhandene, andere Zustände
            if st["fallback"] not in ids or st["fallback"] == st["id"]:
                st["fallback"] = ""
        for st in DEFAULT_STATES:
            if st["id"] not in seen:
                clean.append(normalize_state(st))
        self.states = clean
        await self._async_write(STATES_FILE, {"states": clean})

    async def async_save_settings(self, patch: dict) -> dict:
        self.settings = deep_merge(self.settings, patch)
        if not self.settings.get("state_entity_id"):
            self.settings["state_entity_id"] = DEFAULT_STATE_ENTITY_ID
        await self._async_write(SETTINGS_FILE, self.settings)
        return self.settings

    async def async_save_sensors(self, sensors: list[dict]) -> None:
        self.sensors = [
            {"entity_id": s.get("entity_id"), "friendly_name": s.get("friendly_name", "")}
            for s in sensors if s.get("entity_id")
        ]
        await self._async_write(SENSORS_FILE, {"sensors": self.sensors})

    # ── Grundriss ────────────────────────────────────────────────────────────

    def floorplan_path(self) -> str | None:
        name = self.settings.get("floorplan", {}).get("file")
        return self.path(name) if name else None

    async def async_save_floorplan(self, data: bytes, ext: str) -> dict:
        old = self.settings.get("floorplan", {}).get("file")
        name = f"floorplan.{ext}"

        def _store():
            path = self.path(name)
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "wb") as fh:
                fh.write(data)
            if old and old != name:
                self._delete(old)

        await self.hass.async_add_executor_job(_store)
        fp = dict(self.settings.get("floorplan", {}))
        fp["file"] = name
        fp["version"] = int(fp.get("version", 0)) + 1
        fp["width"] = 0
        fp["height"] = 0
        return await self.async_save_settings({"floorplan": fp})

    async def async_delete_floorplan(self) -> dict:
        old = self.settings.get("floorplan", {}).get("file")
        if old:
            await self.hass.async_add_executor_job(self._delete, old)
        return await self.async_save_settings({"floorplan": {"file": "", "width": 0, "height": 0}})
