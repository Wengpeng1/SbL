"""SbL – Sensor Based Lighting: Licht folgt der Präsenz, Zone für Zone."""
from __future__ import annotations

import logging
import mimetypes
import os
import re

import voluptuous as vol
from aiohttp import web

from homeassistant.components import websocket_api
from homeassistant.components.frontend import async_register_built_in_panel, async_remove_panel
from homeassistant.components.http import HomeAssistantView
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import entity_registry as er

from . import i18n
from .const import (
    DOMAIN,
    FLOORPLAN_MAX_BYTES,
    FLOORPLAN_TYPES,
    PLATFORMS,
    VERSION,
)
from .engine import SblEngine
from .entity import get_zone_device, register_global_device
from .services import async_register_services, async_unregister_services
from .store import SblStore

_LOGGER = logging.getLogger(__name__)

PANEL_URL = "sbl"

# Nur über die Oberfläche einzurichten (kein YAML)
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)


# ── Frontend-Dateien ───────────────────────────────────────────────────────────

def _frontend_build(root: str) -> int:
    """Stand der Oberfläche: jüngste Änderungszeit aller Dateien (ändert die Modul-URL)."""
    newest = 0.0
    for base, _dirs, files in os.walk(root):
        for f in files:
            newest = max(newest, os.path.getmtime(os.path.join(base, f)))
    return int(newest)


class SblFrontendView(HomeAssistantView):
    """Liefert die Dashboard-Dateien aus (nur aus dem frontend-Ordner)."""

    url = "/sbl_frontend/{filename:.+}"
    name = "sbl_frontend"
    requires_auth = False   # Browser lädt JS-Module ohne Token; nur statische Dateien

    def __init__(self, root: str) -> None:
        self.root = os.path.realpath(root)

    async def get(self, request: web.Request, filename: str) -> web.StreamResponse:
        # Versionierter Pfad /sbl_frontend/b<stand>/… → neue Module nach jedem Update (Handy-App-Cache)
        m = re.match(r"^b\d+/(.+)$", filename)
        if m:
            filename = m.group(1)
        path = os.path.realpath(os.path.join(self.root, filename))
        # Schutz gegen ../ : nur Dateien unterhalb des frontend-Ordners
        if not path.startswith(self.root + os.sep) or not os.path.isfile(path):
            return web.Response(status=404)
        mime, _ = mimetypes.guess_type(path)
        if path.endswith(".js"):
            mime = "application/javascript"
        return web.FileResponse(
            path,
            headers={"Content-Type": mime or "application/octet-stream", "Cache-Control": "no-cache"},
        )


class SblFloorplanView(HomeAssistantView):
    """Grundriss-Bild: lesen (auch per signiertem Pfad) und hochladen."""

    url = "/api/sbl/floorplan"
    name = "api:sbl:floorplan"
    requires_auth = True

    async def get(self, request: web.Request) -> web.StreamResponse:
        hass: HomeAssistant = request.app["hass"]
        data = hass.data.get(DOMAIN, {})
        store: SblStore | None = data.get("store")
        path = store.floorplan_path() if store else None
        if not path or not os.path.isfile(path):
            return web.Response(status=404)
        return web.FileResponse(path, headers={"Cache-Control": "private, max-age=3600"})

    async def post(self, request: web.Request) -> web.Response:
        hass: HomeAssistant = request.app["hass"]
        if not request["hass_user"].is_admin:
            return web.json_response({"error": "Nur Administratoren"}, status=403)
        store: SblStore | None = hass.data.get(DOMAIN, {}).get("store")
        if store is None:
            return web.json_response({"error": "SbL nicht geladen"}, status=503)
        reader = await request.multipart()
        field = await reader.next()
        while field is not None and field.name != "file":
            field = await reader.next()
        if field is None:
            return web.json_response({"error": "Keine Datei"}, status=400)
        ctype = (field.headers.get("Content-Type") or "").split(";")[0].strip().lower()
        ext = FLOORPLAN_TYPES.get(ctype)
        if not ext:
            return web.json_response({"error": "Nur PNG, JPG oder WebP"}, status=400)
        chunks, size = [], 0
        while chunk := await field.read_chunk(256 * 1024):
            size += len(chunk)
            if size > FLOORPLAN_MAX_BYTES:
                return web.json_response({"error": "Datei zu groß (max. 15 MB)"}, status=413)
            chunks.append(chunk)
        settings = await store.async_save_floorplan(b"".join(chunks), ext)
        _notify_settings(hass)
        return web.json_response({"floorplan": settings["floorplan"]})


# ── Setup ──────────────────────────────────────────────────────────────────────

async def async_setup(hass: HomeAssistant, config: dict) -> bool:
    hass.data.setdefault(DOMAIN, {})
    hass.http.register_view(SblFrontendView(hass.config.path("custom_components/sbl/frontend")))
    hass.http.register_view(SblFloorplanView())
    for cmd in WS_COMMANDS:
        websocket_api.async_register_command(hass, cmd)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    data = hass.data.setdefault(DOMAIN, {})
    data["entry_id"] = entry.entry_id

    store = SblStore(hass)
    await store.async_load()
    engine = SblEngine(hass, store)
    data["store"] = store
    data["engine"] = engine

    register_global_device(hass, entry)   # vor den Plattformen: Zonen verweisen auf seine id
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    # Türen (Übergänge) haben kein eigenes Gerät mehr: Reste aus früheren Versionen entfernen
    for z in store.all_zones():
        if z.get("type") == "transfer":
            _remove_zone_entities(hass, z["id"])
    await engine.async_start()
    await async_register_services(hass)

    build = await hass.async_add_executor_job(_frontend_build, os.path.join(os.path.dirname(__file__), "frontend"))
    try:
        async_register_built_in_panel(
            hass,
            component_name="custom",
            sidebar_title="Sensor Based Lighting",
            sidebar_icon="mdi:lightbulb-auto-outline",
            frontend_url_path=PANEL_URL,
            config={
                "_panel_custom": {
                    "name": "sbl-dashboard",
                    "module_url": f"/sbl_frontend/b{build}/sbl-dashboard.js",
                    "embed_iframe": False,
                    "trust_external_script": False,
                }
            },
            require_admin=False,
        )
    except ValueError:
        _LOGGER.debug("SbL-Panel bereits registriert")

    _LOGGER.info("SbL %s geladen", VERSION)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    data = hass.data.get(DOMAIN, {})
    engine: SblEngine | None = data.get("engine")
    if engine:
        await engine.async_stop()
    await async_unregister_services(hass)
    ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    try:
        async_remove_panel(hass, PANEL_URL)
    except Exception:  # noqa: BLE001
        pass
    for key in ("engine", "store", "adders", "entities", "global_device_id"):
        data.pop(key, None)
    return ok


# ── Hilfen ─────────────────────────────────────────────────────────────────────

def _ctx(hass: HomeAssistant) -> tuple[SblStore, SblEngine]:
    data = hass.data.get(DOMAIN, {})
    if "store" not in data or "engine" not in data:
        raise RuntimeError("SbL ist nicht geladen")
    return data["store"], data["engine"]


def _notify_settings(hass: HomeAssistant) -> None:
    engine: SblEngine | None = hass.data.get(DOMAIN, {}).get("engine")
    if engine:
        engine._broadcast({"type": "settings"})


async def _add_zone_entities(hass: HomeAssistant, zone: dict) -> None:
    """Entities einer neuen Zone auf allen Plattformen anlegen (Türen bekommen keine)."""
    if zone.get("type") == "transfer":
        return
    for factory in hass.data[DOMAIN].get("adders", {}).values():
        await factory(zone)


def _remove_zone_entities(hass: HomeAssistant, zone_id: str) -> None:
    ent_reg = er.async_get(hass)
    entry_id = hass.data[DOMAIN].get("entry_id", "")
    for ent in er.async_entries_for_config_entry(ent_reg, entry_id):
        if ent.unique_id.startswith(f"sbl_{zone_id}_"):
            ent_reg.async_remove(ent.entity_id)
    device = get_zone_device(hass, zone_id)
    if device:
        dr.async_get(hass).async_remove_device(device.id)


async def _sync_zone_device(hass: HomeAssistant, zone: dict, created: bool) -> None:
    """Gerät/Entities passend zum Zonentyp: Türen ohne, Räume/Unterzonen mit."""
    if zone.get("type") == "transfer":
        _remove_zone_entities(hass, zone["id"])
        return
    has_device = get_zone_device(hass, zone["id"]) is not None
    if created or not has_device:
        await _add_zone_entities(hass, zone)
    else:
        _rename_zone_device(hass, zone)


def _rename_zone_device(hass: HomeAssistant, zone: dict) -> None:
    device = get_zone_device(hass, zone["id"])
    if device and device.name != f"SbL {zone['name']}":
        dr.async_get(hass).async_update_device(device.id, name=f"SbL {zone['name']}")


def _ws_admin_error(connection, msg) -> bool:
    if not connection.user.is_admin:
        connection.send_error(msg["id"], "unauthorized", "Nur Administratoren dürfen ändern")
        return True
    return False


# ── WebSocket: Lesen ───────────────────────────────────────────────────────────

@websocket_api.websocket_command({vol.Required("type"): "sbl/get_config"})
@callback
def ws_get_config(hass, connection, msg):
    store, _ = _ctx(hass)
    connection.send_result(msg["id"], {
        "version": VERSION,
        "zones": store.all_zones(),
        "states": store.states,
        "settings": store.settings,
        "sensors": store.sensors,
        "is_admin": connection.user.is_admin,
        "languages": i18n.languages(),
    })


@websocket_api.websocket_command({vol.Required("type"): "sbl/get_zones"})
@callback
def ws_get_zones(hass, connection, msg):
    store, _ = _ctx(hass)
    connection.send_result(msg["id"], {"zones": store.all_zones()})


@websocket_api.websocket_command({vol.Required("type"): "sbl/get_zone", vol.Required("zone_id"): str})
@callback
def ws_get_zone(hass, connection, msg):
    store, _ = _ctx(hass)
    zone = store.zones.get(msg["zone_id"])
    if not zone:
        connection.send_error(msg["id"], "not_found", "Zone nicht gefunden")
        return
    connection.send_result(msg["id"], {"zone": zone})


@websocket_api.websocket_command({vol.Required("type"): "sbl/subscribe"})
@callback
def ws_subscribe(hass, connection, msg):
    """Live-Status aller Zonen: erst ein Snapshot, dann jede Änderung."""
    _, engine = _ctx(hass)

    @callback
    def forward(payload: dict) -> None:
        connection.send_message(websocket_api.event_message(msg["id"], payload))

    connection.subscriptions[msg["id"]] = engine.add_listener(forward)
    connection.send_result(msg["id"])
    forward(engine.snapshot())


@websocket_api.websocket_command({vol.Required("type"): "sbl/get_log", vol.Optional("zone_id"): str})
@callback
def ws_get_log(hass, connection, msg):
    _, engine = _ctx(hass)
    connection.send_result(msg["id"], {"log": engine.get_log(msg.get("zone_id"))})


# ── WebSocket: Schreiben ───────────────────────────────────────────────────────

@websocket_api.websocket_command({vol.Required("type"): "sbl/save_zone", vol.Required("zone"): dict})
@websocket_api.async_response
async def ws_save_zone(hass, connection, msg):
    if _ws_admin_error(connection, msg):
        return
    store, engine = _ctx(hass)
    zone, created = await store.async_save_zone(msg["zone"])
    await _sync_zone_device(hass, zone, created)
    engine.reload_zone(zone["id"])
    engine._broadcast({"type": "config"})
    connection.send_result(msg["id"], {"zone": zone, "created": created, "zone_id": zone["id"]})


@websocket_api.websocket_command({
    vol.Required("type"): "sbl/update_zone",
    vol.Required("zone_id"): str,
    vol.Required("data"): dict,
})
@websocket_api.async_response
async def ws_update_zone(hass, connection, msg):
    if _ws_admin_error(connection, msg):
        return
    store, engine = _ctx(hass)
    zone = await store.async_patch_zone(msg["zone_id"], msg["data"])
    if not zone:
        connection.send_error(msg["id"], "not_found", "Zone nicht gefunden")
        return
    if set(msg["data"]) - {"dashboard"}:
        engine.reload_zone(zone["id"])
        if "name" in msg["data"] or "type" in msg["data"]:
            await _sync_zone_device(hass, zone, False)
    engine._broadcast({"type": "config"})
    connection.send_result(msg["id"], {"zone": zone})


@websocket_api.websocket_command({vol.Required("type"): "sbl/delete_zone", vol.Required("zone_id"): str})
@websocket_api.async_response
async def ws_delete_zone(hass, connection, msg):
    if _ws_admin_error(connection, msg):
        return
    store, engine = _ctx(hass)
    zid = msg["zone_id"]
    engine.reset(zid)
    if not await store.async_delete_zone(zid):
        connection.send_error(msg["id"], "not_found", "Zone nicht gefunden")
        return
    engine.remove_zone(zid)
    _remove_zone_entities(hass, zid)
    engine._broadcast({"type": "config"})
    connection.send_result(msg["id"], {"success": True})


@websocket_api.websocket_command({vol.Required("type"): "sbl/get_states"})
@callback
def ws_get_states(hass, connection, msg):
    store, _ = _ctx(hass)
    connection.send_result(msg["id"], {"states": store.states})


@websocket_api.websocket_command({vol.Required("type"): "sbl/save_states", vol.Required("states"): list})
@websocket_api.async_response
async def ws_save_states(hass, connection, msg):
    if _ws_admin_error(connection, msg):
        return
    store, engine = _ctx(hass)
    await store.async_save_states(msg["states"])
    select = hass.data[DOMAIN].get("entities", {}).get("select")
    if select:
        select.refresh_options()
    engine._broadcast({"type": "config"})
    connection.send_result(msg["id"], {"states": store.states})


@websocket_api.websocket_command({vol.Required("type"): "sbl/get_settings"})
@callback
def ws_get_settings(hass, connection, msg):
    store, _ = _ctx(hass)
    connection.send_result(msg["id"], {"settings": store.settings})


@websocket_api.websocket_command({vol.Required("type"): "sbl/request_status", vol.Required("status"): str})
@websocket_api.async_response
async def ws_request_status(hass, connection, msg):
    """Haus-Zustand von Hand wählen: je nach Einstellung Zustands-Entity setzen oder nur Ereignis feuern."""
    from .const import REQUEST_STATUS_EVENT
    store, _engine = _ctx(hass)
    status = str(msg["status"]).strip().lower()
    st_def = next((s for s in store.states if s.get("id") == status and status != "off"), None)
    if not st_def:
        connection.send_error(msg["id"], "invalid_status", f"Unbekannter Zustand: {status}")
        return
    mode = (store.settings.get("status_request") or {}).get("mode", "entity")
    if mode == "event":
        user = connection.user
        hass.bus.async_fire(REQUEST_STATUS_EVENT, {"status": status, "user": user.name if user else ""},
                            context=connection.context(msg))
        connection.send_result(msg["id"], {"status": status, "mode": mode})
        return
    entity_id = store.settings.get("state_entity_id") or ""
    domain = entity_id.split(".", 1)[0]
    st = hass.states.get(entity_id)
    if st is None:
        connection.send_error(msg["id"], "no_entity", f"Zustands-Entity nicht gefunden: {entity_id}")
        return
    if domain == "input_text":
        service, data = "set_value", {"value": status}
    elif domain in ("select", "input_select"):
        # Option passend zur id oder zum Namen des Zustands (Groß/Klein egal)
        want = {status, str(st_def.get("label", "")).lower()}
        opt = next((o for o in (st.attributes.get("options") or []) if str(o).lower() in want), None)
        if opt is None:
            connection.send_error(msg["id"], "no_option", f"{entity_id} kennt „{st_def.get('label')}“ nicht")
            return
        service, data = "select_option", {"option": opt}
    else:
        connection.send_error(msg["id"], "unsupported", f"{entity_id} lässt sich nicht setzen (nur select, input_select, input_text)")
        return
    await hass.services.async_call(domain, service, {"entity_id": entity_id, **data}, blocking=True,
                                   context=connection.context(msg))
    connection.send_result(msg["id"], {"status": status, "mode": mode})


@websocket_api.websocket_command({vol.Required("type"): "sbl/save_settings", vol.Required("settings"): dict})
@websocket_api.async_response
async def ws_save_settings(hass, connection, msg):
    if _ws_admin_error(connection, msg):
        return
    store, engine = _ctx(hass)
    patch = dict(msg["settings"])
    patch.pop("enabled", None)          # nur über switch.sbl_enabled
    if "profiles" in patch:
        patch["profiles"] = [
            {"id": str(p.get("id") or "").strip(), "name": str(p.get("name") or "").strip(),
             "entity": str(p.get("entity") or "").strip(), "state": str(p.get("state") or "home").strip()}
            for p in (patch["profiles"] or []) if isinstance(p, dict) and str(p.get("id") or "").strip()
        ]
    if "floorplan" in patch:
        patch["floorplan"] = {k: v for k, v in patch["floorplan"].items() if k in ("opacity", "width", "height", "x", "y", "scale", "show")}
    if "status_request" in patch:
        mode = (patch["status_request"] or {}).get("mode")
        patch["status_request"] = {"mode": mode if mode in ("entity", "event") else "entity"}
    if "time_window" in patch:
        tw, clean = patch["time_window"] or {}, {}
        if tw.get("mode") in ("sun", "manual"):
            clean["mode"] = tw["mode"]
        for k in ("sunset_offset", "sunrise_offset"):
            if k in tw:
                try:
                    clean[k] = max(-600, min(600, int(tw[k])))
                except (TypeError, ValueError):
                    pass
        for k in ("manual_start", "manual_end"):
            if isinstance(tw.get(k), str) and len(tw[k]) >= 4 and ":" in tw[k]:
                clean[k] = tw[k][:5]
        patch["time_window"] = clean
    await store.async_save_settings(patch)
    if "language" in patch:
        engine.set_language()
    if set(patch) <= {"color_favorites", "language"}:   # nur Oberfläche/Texte, Engine-Logik unberührt
        engine._broadcast({"type": "config"})
        connection.send_result(msg["id"], {"settings": store.settings})
        return
    engine.reload_zone("")              # Abos neu (State-Entity kann sich geändert haben)
    for zid in list(engine.rt):
        engine._evaluate(zid)
    if "profiles" in patch:             # Auslöser/Profile geändert → ggf. Szenen umstellen
        engine._on_profile_change()
    engine._broadcast({"type": "config"})
    connection.send_result(msg["id"], {"settings": store.settings})


@websocket_api.websocket_command({vol.Required("type"): "sbl/delete_floorplan"})
@websocket_api.async_response
async def ws_delete_floorplan(hass, connection, msg):
    if _ws_admin_error(connection, msg):
        return
    store, engine = _ctx(hass)
    await store.async_delete_floorplan()
    engine._broadcast({"type": "config"})
    connection.send_result(msg["id"], {"settings": store.settings})


@websocket_api.websocket_command({vol.Required("type"): "sbl/get_sensors"})
@callback
def ws_get_sensors(hass, connection, msg):
    store, _ = _ctx(hass)
    connection.send_result(msg["id"], {"sensors": store.sensors})


@websocket_api.websocket_command({vol.Required("type"): "sbl/save_sensors", vol.Required("sensors"): list})
@websocket_api.async_response
async def ws_save_sensors(hass, connection, msg):
    if _ws_admin_error(connection, msg):
        return
    store, _ = _ctx(hass)
    await store.async_save_sensors(msg["sensors"])
    connection.send_result(msg["id"], {"sensors": store.sensors})


# ── WebSocket: Live-Bedienung / Test ───────────────────────────────────────────

@websocket_api.websocket_command({
    vol.Required("type"): "sbl/zone_action",
    vol.Required("zone_id"): str,
    vol.Required("action"): vol.In(["presence_on", "presence_off", "presence_clear",
                                    "ticket", "activate", "reset", "test_state", "dim_reset",
                                    "wake_test", "wake_stop"]),
    vol.Optional("state"): str,
    vol.Optional("seconds"): vol.Coerce(int),
})
@callback
def ws_zone_action(hass, connection, msg):
    if _ws_admin_error(connection, msg):
        return
    store, engine = _ctx(hass)
    zid, action = msg["zone_id"], msg["action"]
    if zid not in store.zones:
        connection.send_error(msg["id"], "not_found", "Zone nicht gefunden")
        return
    if action == "presence_on":
        engine.force_presence(zid, True)
    elif action == "presence_off":
        engine.force_presence(zid, False)
    elif action == "presence_clear":
        engine.force_presence(zid, None)
    elif action == "ticket":
        engine.grant_ticket(zid, msg.get("seconds"))
    elif action == "activate":
        engine.activate(zid, msg.get("state"))
    elif action == "reset":
        engine.reset(zid)
    elif action == "test_state":
        engine.set_test_state(zid, msg.get("state") or None)
    elif action == "dim_reset":
        engine.dim_reset(zid)
    elif action == "wake_test":
        engine.wake_test(zid, msg.get("seconds") or 60)
    elif action == "wake_stop":
        engine.wake_stop(zid)
    connection.send_result(msg["id"], {"status": engine.zone_status(zid)})


@websocket_api.websocket_command({
    vol.Required("type"): "sbl/preview_lights",
    vol.Required("lights"): dict,
})
@callback
def ws_preview_lights(hass, connection, msg):
    if _ws_admin_error(connection, msg):
        return
    _, engine = _ctx(hass)
    engine.preview_lights(msg["lights"])
    connection.send_result(msg["id"], {"success": True})


WS_COMMANDS = [
    ws_get_config, ws_get_zones, ws_get_zone, ws_subscribe, ws_get_log,
    ws_save_zone, ws_update_zone, ws_delete_zone,
    ws_get_states, ws_save_states, ws_get_settings, ws_save_settings, ws_delete_floorplan,
    ws_get_sensors, ws_save_sensors, ws_zone_action, ws_preview_lights, ws_request_status,
]
