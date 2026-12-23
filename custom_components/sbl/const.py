"""SbL – Konstanten und Standardwerte."""
from __future__ import annotations

DOMAIN = "sbl"
VERSION = "0.2.0"

PLATFORMS = ["select", "switch", "sensor", "number"]

# Speicherort: <config>/.storage/sbl/
STORAGE_DIR = "sbl"
ZONES_INDEX_FILE = "zones.json"
STATES_FILE = "states.json"
SETTINGS_FILE = "settings.json"
SENSORS_FILE = "sensors.json"
FLOORPLAN_BASENAME = "floorplan"
FLOORPLAN_MAX_BYTES = 15 * 1024 * 1024
FLOORPLAN_TYPES = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
}

# Globale State-Entity, die SbL selbst bereitstellt
DEFAULT_STATE_ENTITY_ID = "select.sbl_active_state"
LEGACY_STATE_ENTITY_ID = "input_select.sbl_active_state"

# Dispatcher-Signale
SIGNAL_ZONE_UPDATED = "sbl_zone_updated_{}"      # Format mit zone_id
SIGNAL_GLOBAL_UPDATED = "sbl_global_updated"

# Phasen einer Zone (für Anzeige und Sensor-Entity)
PHASE_DISABLED = "deaktiviert"
PHASE_PAUSED = "pausiert"
PHASE_IDLE = "leer"
PHASE_WAITING = "gesperrt"
PHASE_PENDING_ON = "einschalten"
PHASE_ON = "an"
PHASE_PENDING_OFF = "ausschalten"
PHASE_PREPARED = "vorbereitet"
PHASE_MANUAL = "manuell"

# Eingebaute Grund-Zustände; alle weiteren legt man in den Einstellungen an (states.json).
PROTECTED_STATES = ("off", "idle", "sleep", "nothome", "awake")

DEFAULT_STATES = [
    {"id": "idle", "label": "Idle", "icon": "mdi:home-outline"},
    {"id": "off", "label": "Off", "icon": "mdi:lightbulb-off-outline"},
    {"id": "sleep", "label": "Sleep", "icon": "mdi:sleep"},
    {"id": "nothome", "label": "Not Home", "icon": "mdi:home-off-outline"},
    {"id": "awake", "label": "Awake", "icon": "mdi:weather-sunset-up"},
]

# Haus-Zustand von Hand wählen (Status-Knopf im Panel), settings.status_request.mode:
#   "entity": SbL setzt die Zustands-Entity selbst (select / input_select / input_text)
#   "event":  SbL feuert nur REQUEST_STATUS_EVENT {status, user}; eine eigene Automation setzt ihn
REQUEST_STATUS_EVENT = "sbl_status_request"
REQUEST_MODES = ("entity", "event")

# Nur für die Übernahme aus 0.2.0: das Status-Menü hatte eine feste Liste. Werte daraus, die noch
# nicht als Zustand angelegt sind, werden einmalig als eigene Zustände übernommen.
LEGACY_MENU_STATES = ["idle", "work", "musik", "gamingtv", "kuscheln", "chakalaka", "angekommen",
                      "sleep", "awake", "nothome", "urlaub"]

DEFAULT_SETTINGS = {
    "enabled": True,
    "state_entity_id": DEFAULT_STATE_ENTITY_ID,
    # Unbekannter Zustand (z. B. "awake") → Szene dieses Zustands verwenden
    "fallback_state": "idle",
    # Bei Wechsel des Haus-Zustands leuchtende Zonen neu einstellen
    "reapply_on_state_change": True,
    # Manuelles Ausschalten pausiert die Zone, bis sie leer ist
    "manual_off_pauses": True,
    # Zeitfenster beachten (aus = rund um die Uhr, z. B. zum Testen)
    "time_enabled": True,
    # Ein Zeitfenster für alle Räume (Räume mit time_range.day_mode schalten immer).
    # Außerhalb schaltet ein Raum nur, wenn sein Lichtsensor (zone.lux) unter dem Schaltpunkt liegt.
    "time_window": {
        "mode": "sun",           # sun | manual
        "sunset_offset": -30,    # Minuten, negativ = früher
        "sunrise_offset": 30,    # Minuten, positiv = länger
        "manual_start": "18:00",
        "manual_end": "07:00",
    },
    # Sprache der Oberfläche und der Engine-Texte: "auto" = Sprache von Home Assistant
    "language": "auto",
    "profiles": [],         # z. B. [{"id": "besuch", "name": "Mit Besuch", "entity": "person.xyz", "state": "home"}]
    # Status-Knopf: Zustands-Entity direkt setzen oder nur Ereignis für eine eigene Automation
    "status_request": {"mode": "entity"},
    # Farb-Favoriten der Lampensteuerung: [{"rgb": [r,g,b]} | {"kelvin": k}]
    "color_favorites": [],
    "floorplan": {
        "file": "",
        "version": 0,
        "opacity": 0.6,
        "x": 0,
        "y": 0,
        "scale": 1.0,
        "show": True,
        "width": 0,
        "height": 0,
    },
    "defaults": {
        "on_ms": 0,
        "off_ms": 60000,
        "sleep_off_ms": 300000,
        "handoff_off_ms": 10000,
        "ticket_s": 30,
        "prepare_pct": 15,
    },
}


def default_zone(settings: dict | None = None) -> dict:
    """Frische Zone mit Standardwerten (Werte aus den globalen Defaults)."""
    d = dict(DEFAULT_SETTINGS["defaults"])
    if settings:
        d.update(settings.get("defaults", {}))
    return {
        "id": "",
        "name": "",
        "icon": "mdi:texture-box",
        "area": "",
        "parent": "",
        "type": "room",              # room | transfer
        "enabled": True,
        "sensors": [],               # [{entity, min}]
        "state_entity": "",          # leer = globale State-Entity
        "entprellen": {
            "on_ms": d["on_ms"],
            "off_ms": d["off_ms"],
            "sleep_off_ms": d["sleep_off_ms"],
            "handoff_off_ms": d["handoff_off_ms"],
        },
        "ticket": {
            "enabled": False,        # Zone schaltet nur mit gültigem Ticket ein
            "entity": "",            # optional: externer Ticket-Geber
            "time": d["ticket_s"],
        },
        "transfer": {
            "neighbors": [],         # Zonen, die beim Betreten Ticket/Vorbereitung bekommen
            "ticket_s": d["ticket_s"],
            "prepare_pct": d["prepare_pct"],   # 0 = nicht vorbereiten
        },
        # Zeitfenster kommt aus settings.time_window; day_mode = Raum schaltet immer (z. B. ohne Fenster)
        "time_range": {
            "day_mode": False,
        },
        # Anlassen, solange ein Sensor über der Schwelle liegt (z. B. Bad-Lüfter am Lichtschalter):
        # über on_above beginnt die Haltung, unter off_below endet sie, spätestens nach max_min.
        # Gehalten werden nur „lights“ (und nur, wenn sie an sind); Raum leer → sie bleiben an.
        "hold": {
            "enabled": False,
            "entity": "",
            "on_above": 70,
            "off_below": 63,
            "max_min": 120,
            "lights": [],
        },
        # Lichtsensor des Raums: unter dem Schaltpunkt (max, lx) geht das Licht auch außerhalb des Zeitfensters an
        "lux": {
            "enabled": False,
            "entity": "",
            "max": 30,
        },
        # Natürliches Licht: Lampen nahe der Person heller, entfernte gedimmt (Positionen von der Karte)
        "follow": {
            "enabled": True,
            "min_pct": 30,           # entfernteste Lampen: so viel % der Szenen-Helligkeit
            "radius": 450,           # ab dieser Entfernung (Karten-Pixel) gilt min_pct
            "off_states": [],        # in diesen Zuständen nicht mitwandern (volle Szene), z. B. ["work"]
        },
        # Verlassen: erst sanft herunterdimmen, dann nach der Ausschaltzeit aus
        "fade": {
            "enabled": True,
            "pct": 40,
        },
        # Dimm-Knopf (z. B. Drehknopf an der Couch): alle Lichter des Raums im Verhältnis heller/dunkler
        "dimmer": {
            "enabled": False,
            "entity": "",            # Aktions-Sensor oder event.* des Knopfs
            "step": 10,              # % pro Rastung
            "memory_min": 30,        # so lange nach dem Ausschalten gilt der Dimmwert noch
        },
        # Wecklicht: Sonnenaufgang vor dem Wecken (Lampen mit Versatz, Endfarbe), danach übernimmt der Raum
        "wake": {
            "enabled": False,
            "start": "04:30",
            "end": "05:00",
            "days": [0, 1, 2, 3, 4],     # Mo=0 … So=6
            "lights": [],                # [{entity, offset_min}]
            "color": [255, 205, 65],
            "brightness": 100,
            "only_state": "sleep",       # nur wecken, wenn der Haus-Zustand so ist ("any" = immer)
            "skip": [],                  # [{entity, keyword}] an → heute nicht wecken
            "hold_min": 120,             # so lange hält das Licht nach dem Ende, falls kein Zustandswechsel kommt
        },
        "states": {
            "idle": {"blocked": False, "transition": 1, "fallback": "", "lights": {}},
            "sleep": {"blocked": False, "transition": 2, "fallback": "", "lights": {}},
            "nothome": {"blocked": True, "transition": 0, "fallback": "", "lights": {}},
            "off": {"blocked": True, "transition": 0, "fallback": "", "lights": {}},
        },
        "dashboard": {"position": {"x": 40, "y": 40}},
    }
