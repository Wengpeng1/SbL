"""SbL – Sprache für Meldungen der Engine.

Alle Texte stehen in frontend/i18n/<sprache>.json (dieselben Dateien wie für die
Oberfläche, Schlüssel "engine.…"). Die Engine erzeugt Meldungen mit M(schlüssel,
**werte). Das Ergebnis ist ein normaler Text (in der eingestellten Sprache) und trägt
zusätzlich Schlüssel und Werte, damit die Oberfläche in ihrer Sprache neu übersetzen kann.
"""
from __future__ import annotations

import json
import logging
import os
from typing import Any

_LOGGER = logging.getLogger(__name__)

DIR = os.path.join(os.path.dirname(__file__), "frontend", "i18n")

_catalogs: dict[str, dict[str, str]] = {}
_names: dict[str, str] = {}
_lang = "en"


def _load_all() -> None:
    """Liest alle Sprachdateien (beim Import, läuft in HAs Import-Executor)."""
    try:
        files = sorted(f for f in os.listdir(DIR) if f.endswith(".json"))
    except OSError:
        files = []
    for f in files:
        code = f[:-5]
        try:
            with open(os.path.join(DIR, f), encoding="utf-8") as fh:
                data = json.load(fh)
        except (OSError, ValueError) as err:
            _LOGGER.warning("SbL: Sprachdatei %s nicht lesbar: %s", f, err)
            continue
        if isinstance(data, dict):
            _catalogs[code] = {k: v for k, v in data.items() if isinstance(v, str)}
            _names[code] = str(data.get("_meta.name") or code)


_load_all()


def languages() -> list[dict[str, str]]:
    """Verfügbare Sprachen [{code, name}] für den Sprachschalter."""
    return [{"code": c, "name": _names[c]} for c in sorted(_catalogs)]


def set_language(code: str | None) -> None:
    """Sprache der Engine-Texte (HA-Sensoren, Log); unbekannt → Basis-Sprache, sonst Englisch."""
    global _lang
    code = (code or "en").replace("_", "-")
    base = code.split("-")[0].lower()
    _lang = code if code in _catalogs else (base if base in _catalogs else "en")


def language() -> str:
    return _lang


class _Safe(dict):
    def __missing__(self, key: str) -> str:
        return "{" + key + "}"


def text(key: str, params: dict[str, Any] | None = None, lang: str | None = None) -> str:
    cat = _catalogs.get(lang or _lang, {})
    raw = cat.get(key) or _catalogs.get("en", {}).get(key) or _catalogs.get("de", {}).get(key) or key
    try:
        return raw.format_map(_Safe(params or {}))
    except (ValueError, IndexError):
        return raw


class Msg(str):
    """Text mit Schlüssel und Werten (verhält sich sonst wie ein normaler str)."""

    key: str
    params: dict[str, Any]

    def __new__(cls, key: str, params: dict[str, Any]) -> "Msg":
        obj = super().__new__(cls, text(key, params))
        obj.key = key
        obj.params = params
        return obj


def M(key: str, **params: Any) -> Msg:
    return Msg(key, params)


def as_json(value: Any) -> dict | None:
    """{key, params} für die Oberfläche; verschachtelte Meldungen ebenso. Kein Msg → None."""
    if not isinstance(value, Msg):
        return None
    return {"key": value.key, "params": {k: (as_json(v) or (v if isinstance(v, (int, float, bool)) or v is None else str(v)))
                                         for k, v in value.params.items()}}
