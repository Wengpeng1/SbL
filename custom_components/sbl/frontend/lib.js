// SbL – gemeinsame Bausteine für das Dashboard
export { LitElement, html, css, nothing, svg } from "https://unpkg.com/lit@2.8.0/index.js?module";
import { css, svg as _svg } from "https://unpkg.com/lit@2.8.0/index.js?module";

// ── Radar (LD2450 über ESPHome) ─────────────────────────────────────────────
// Erkennt am Gerät eines Zonen-Sensors die Ziel-Koordinaten (sensor.*_ziel_N_x/y)
// und Zonen-Grenzen (number.*_zone_N_x1/y1/x2/y2). Werte in mm, Radar-Sicht:
// Sensor im Ursprung, +y nach vorn, +x nach rechts (wie die Plotly-Karte im Dashboard).
export function radarOf(z, hass) {
    const ents = hass?.entities;
    if (!ents) return null;
    for (const s of z?.sensors ?? []) {
        const dev = ents[s.entity]?.device_id;
        if (!dev) continue;
        const tg = {}, zn = {};
        for (const [id, e] of Object.entries(ents)) {
            if (e.device_id !== dev) continue;
            let m = id.match(/^sensor\..+_(?:ziel|target)_(\d)_(x|y)$/);
            if (m) { (tg[m[1]] ??= {})[m[2]] = id; continue; }
            m = id.match(/^number\..+_zone_(\d)_(x1|y1|x2|y2)$/);
            if (m) (zn[m[1]] ??= {})[m[2]] = id;
        }
        const targets = Object.keys(tg).sort().map((k) => tg[k]).filter((q) => q.x && q.y);
        if (!targets.length) continue;
        const zones = Object.keys(zn).sort().map((k) => ({ n: Number(k), ...zn[k] }))
            .filter((q) => q.x1 && q.y1 && q.x2 && q.y2);
        return { device: dev, targets, zones, ids: [...targets.flatMap((q) => [q.x, q.y]), ...zones.flatMap((q) => [q.x1, q.y1, q.x2, q.y2])] };
    }
    return null;
}

export function radarRead(r, hass) {
    const num = (id) => { const v = parseFloat(hass?.states?.[id]?.state); return Number.isFinite(v) ? v : null; };
    return {
        targets: r.targets.map((q, i) => ({ i, x: num(q.x), y: num(q.y) }))
            .filter((p) => p.x != null && p.y != null && (p.x !== 0 || p.y !== 0)),
        zones: r.zones.map((q) => ({ n: q.n, x1: num(q.x1), y1: num(q.y1), x2: num(q.x2), y2: num(q.y2) }))
            .filter((q) => [q.x1, q.y1, q.x2, q.y2].every((v) => v != null) && (q.x1 || q.x2 || q.y1 || q.y2)),
    };
}

// Einmessen: Radar-Punkt (mm) → Karten-Punkt (px im Raum) über m = [a,b,c,d,e,f]:
// X = a·x + b·y + c, Y = d·x + e·y + f (Drehung, Spiegelung, Maßstab je Richtung, Verschiebung)
export const radarMap = (m, p) => ({ x: m[0] * p.x + m[1] * p.y + m[2], y: m[3] * p.x + m[4] * p.y + m[5] });

// Beste Abbildung aus Punktpaaren { r: {x,y} mm, m: {x,y} px } (kleinste Quadrate, ab 3 Paaren).
// Ergebnis { m, err } mit err = mittlere Abweichung in px; null, wenn die Punkte fast auf einer Linie liegen.
export function radarFit(pairs) {
    if (!pairs || pairs.length < 3) return null;
    const n = pairs.length;
    let sxx = 0, sxy = 0, syy = 0, sx = 0, sy = 0;
    const bx = [0, 0, 0], by = [0, 0, 0];
    for (const p of pairs) {
        const x = p.r.x / 1000, y = p.r.y / 1000;   // in Metern rechnen
        sxx += x * x; sxy += x * y; syy += y * y; sx += x; sy += y;
        bx[0] += x * p.m.x; bx[1] += y * p.m.x; bx[2] += p.m.x;
        by[0] += x * p.m.y; by[1] += y * p.m.y; by[2] += p.m.y;
    }
    const A = [[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, n]];
    const det = (M) => M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1])
        - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0])
        + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
    const D = det(A);
    // bei 3 Punkten ist D = (2 · Dreiecksfläche)²; unter ~0,1 m² Fläche ist das Ergebnis Zufall
    if (!(Math.abs(D) > 0.04 * Math.max(1, n - 2))) return null;
    const solve = (b) => [0, 1, 2].map((c) => det(A.map((row, i) => row.map((v, j) => (j === c ? b[i] : v)))) / D);
    const [a, b, c] = solve(bx), [d, e, f] = solve(by);
    const m = [a / 1000, b / 1000, c, d / 1000, e / 1000, f];
    let s = 0;
    for (const p of pairs) { const q = radarMap(m, p.r); s += (q.x - p.m.x) ** 2 + (q.y - p.m.y) ** 2; }
    return { m, err: Math.sqrt(s / n) };
}

// Spuren je Ziel (die letzten Punkte), damit man sieht, wie der Punkt läuft
export function radarTrail(store, read, keep = 12) {
    const now = new Set(read.targets.map((p) => p.i));
    for (const k of [...store.keys()]) if (!now.has(k)) store.delete(k);
    for (const p of read.targets) {
        const tr = store.get(p.i) ?? [];
        const last = tr[tr.length - 1];
        if (!last || last.x !== p.x || last.y !== p.y) tr.push({ x: p.x, y: p.y });
        if (tr.length > keep) tr.splice(0, tr.length - keep);
        store.set(p.i, tr);
    }
    return store;
}

export const RADAR_RANGE = 6000, RADAR_FOV = 60;
const ZONE_RGB = ["20,200,0", "200,0,255", "230,140,55"];
export const TARGET_RGB = ["66,165,245", "255,112,67", "255,213,79"];

// Zeichnung im Radar-Koordinatensystem (mm). opts: { fan, grid, dot (Radius in mm), stroke (px) }
export function radarSvg(read, trails, opts = {}) {
    const R = RADAR_RANGE, a = RADAR_FOV * Math.PI / 180, sx = Math.round(R * Math.sin(a)), sy = Math.round(R * Math.cos(a));
    const dot = opts.dot ?? 140;
    const grid = [];
    if (opts.grid) {
        for (let m = 1; m * 1000 <= R; m++) {
            const r = m * 1000, gx = Math.round(r * Math.sin(a)), gy = Math.round(r * Math.cos(a));
            grid.push(_svg`<path class="rg" d="M${-gx},${gy} A${r},${r} 0 0 0 ${gx},${gy}"></path>`);
        }
    }
    return _svg`
        ${opts.fan !== false ? _svg`<path class="rfan" d="M0,0 L${-sx},${sy} A${R},${R} 0 0 0 ${sx},${sy} Z"></path>` : ""}
        ${grid}
        ${read.zones.map((q) => _svg`<rect class="rzone" x=${Math.min(q.x1, q.x2)} y=${Math.min(q.y1, q.y2)}
            width=${Math.abs(q.x2 - q.x1)} height=${Math.abs(q.y2 - q.y1)}
            style="fill:rgba(${ZONE_RGB[(q.n - 1) % 3]},.14);stroke:rgba(${ZONE_RGB[(q.n - 1) % 3]},.7)"></rect>`)}
        ${[...(trails?.entries() ?? [])].map(([i, tr]) => tr.length > 1 ? _svg`<polyline class="rtrail"
            points=${tr.map((p) => `${p.x},${p.y}`).join(" ")} style="stroke:rgba(${TARGET_RGB[i % 3]},.55)"></polyline>` : "")}
        ${read.targets.map((p) => _svg`<circle class="rdot" cx=${p.x} cy=${p.y} r=${dot} style="fill:rgb(${TARGET_RGB[p.i % 3]})"></circle>`)}
        <circle class="rorigin" cx="0" cy="0" r=${dot * 0.8}></circle>`;
}

export const radarCss = css`
    .rfan { fill: rgba(168,216,234,.08); stroke: rgba(168,216,234,.45); stroke-dasharray: 4 4; vector-effect: non-scaling-stroke; }
    .rg { fill: none; stroke: rgba(200,200,200,.15); vector-effect: non-scaling-stroke; }
    .rzone { stroke-width: 1.5; vector-effect: non-scaling-stroke; }
    .rtrail { fill: none; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
    .rdot { stroke: #fff; stroke-width: 1.5; vector-effect: non-scaling-stroke; }
    .rorigin { fill: #9e9e9e; }
`;

// Fehler lesbar machen (HA liefert Objekte wie {code, message} oder nur einen Code)
export function errText(e) {
    if (e == null) return "?";
    if (typeof e === "string") return e;
    if (typeof e === "number") return e === 3 ? t("dash.conn_lost") : `Code ${e}`;
    if (e.message) return e.message;
    if (e.error?.message) return e.error.message;
    if (e.code) return String(e.code);
    try { return JSON.stringify(e); } catch (x) { return String(e); }
}

// ── Sprache ──────────────────────────────────────────────────────────────
// Texte stehen in frontend/i18n/<sprache>.json (flach: "bereich.name": "Text mit {platzhalter}").
// Fehlt ein Text, gilt Englisch, dann Deutsch, dann der Schlüssel selbst.
const _cat = { lang: "en", main: {}, en: {}, de: {} };
const _load = async (code) => {
    try {
        const r = await fetch(new URL(`./i18n/${code}.json`, import.meta.url), { cache: "no-cache" });
        return r.ok ? await r.json() : null;
    } catch (e) { return null; }
};

// Sprache bestimmen: Einstellung ("auto" = Sprache des HA-Benutzers), sonst Englisch
export function pickLanguage(setting, hass, available) {
    const codes = (available ?? []).map((l) => l.code);
    const want = setting && setting !== "auto" ? setting : (hass?.locale?.language ?? hass?.language ?? "en");
    const base = String(want).toLowerCase().split(/[-_]/)[0];
    if (!codes.length || codes.includes(want)) return want;
    return codes.includes(base) ? base : "en";
}

export async function loadLanguage(code) {
    code = code || "en";
    if (_cat.lang === code && Object.keys(_cat.main).length) return;
    const [main, en, de] = await Promise.all([
        _load(code),
        Object.keys(_cat.en).length ? _cat.en : _load("en"),
        Object.keys(_cat.de).length ? _cat.de : _load("de"),
    ]);
    _cat.en = en ?? {}; _cat.de = de ?? {};
    _cat.main = main ?? _cat.en;
    _cat.lang = main ? code : "en";
}

export const lang = () => _cat.lang;
// Für Datum/Uhrzeit (toLocaleTimeString usw.)
export const locale = () => _cat.lang;

const _fill = (text, params) => String(text).replace(/\{(\w+)\}/g, (m, k) => {
    const v = params?.[k];
    return v == null ? m : tm(v);
});

// Text zum Schlüssel, Platzhalter {name} aus params
export function t(key, params) {
    const text = _cat.main[key] ?? _cat.en[key] ?? _cat.de[key];
    return text == null ? key : _fill(text, params);
}

// Meldung der Engine übersetzen: {key, params}, sonst den mitgelieferten Text
export function tm(m, fallback) {
    if (m == null) return fallback ?? "";
    if (typeof m === "object" && m.key) {
        const text = _cat.main[m.key] ?? _cat.en[m.key] ?? _cat.de[m.key];
        return text == null ? (fallback ?? m.text ?? m.key) : _fill(text, m.params);
    }
    return String(m);
}

const _ph = (color, key, icon) => ({ color, icon, get label() { return t(`phase.${key}`); } });
export const PHASES = {
    "deaktiviert": _ph("#555", "disabled", "mdi:power-off"),
    "pausiert":    _ph("#666", "paused", "mdi:pause-circle-outline"),
    "leer":        _ph("#3a3a3a", "idle", "mdi:lightbulb-outline"),
    "gesperrt":    _ph("#c62828", "waiting", "mdi:lightbulb-question-outline"),
    "einschalten": _ph("#f9a825", "pending_on", "mdi:timer-sand"),
    "an":          _ph("#2e7d32", "on", "mdi:lightbulb-on"),
    "ausschalten": _ph("#ef6c00", "pending_off", "mdi:timer-sand-complete"),
    "vorbereitet": _ph("#1565c0", "prepared", "mdi:lightbulb-on-30"),
    "manuell":     _ph("#6a1b9a", "manual", "mdi:hand-back-left-outline"),
};

export const phaseInfo = (p) => PHASES[p] ?? { color: "#444", label: p ?? "–", icon: "mdi:help-circle-outline" };

export function fmtMs(ms) {
    if (ms == null) return "–";
    const s = ms / 1000;
    if (s < 1) return `${Math.round(ms)} ms`;
    if (s < 60) return `${s < 10 ? s.toFixed(1) : Math.round(s)} s`;
    const m = Math.floor(s / 60), r = Math.round(s % 60);
    return r ? `${m} min ${r} s` : `${m} min`;
}

export function entityName(hass, id) {
    return hass?.states?.[id]?.attributes?.friendly_name ?? id;
}

export function fire(el, type, detail = {}) {
    el.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
}

export function clone(o) {
    return JSON.parse(JSON.stringify(o ?? null));
}

// Rest-Zeit eines Timers aus dem Live-Status, mit Uhrenabgleich zum Server
export function remaining(timer, clockOffset = 0) {
    if (!timer) return 0;
    const until = Date.parse(timer.until);
    return Math.max(0, until - (Date.now() + clockOffset));
}

// ── Lampen ───────────────────────────────────────────────────────────────
const _lk = (key, icon) => ({ icon, get label() { return t(`lamp.${key}`); } });
export const LAMP_KINDS = {
    ceiling: _lk("ceiling", "mdi:ceiling-light"),
    pendant: _lk("pendant", "mdi:ceiling-light-multiple-outline"),
    ambient: _lk("ambient", "mdi:lamp-outline"),
    strip: _lk("strip", "mdi:led-strip-variant"),
    floor: _lk("floor", "mdi:floor-lamp-outline"),
    wall: _lk("wall", "mdi:wall-sconce-flat-outline"),
    spot: _lk("spot", "mdi:spotlight-beam"),
    bulb: _lk("bulb", "mdi:lightbulb-outline"),
};

export function guessLampKind(entity, name = "") {
    const s = `${entity} ${name}`.toLowerCase();
    if (/strip|stripe|streifen|\bled\b/.test(s)) return "strip";
    if (/ambient/.test(s)) return "ambient";
    if (/steh|floor/.test(s)) return "floor";
    if (/wand|wall/.test(s)) return "wall";
    if (/spot/.test(s)) return "spot";
    if (/h(ä|ae)nge|pendel|pendant/.test(s)) return "pendant";
    if (/decke|ceiling|lichtschalter|schalter/.test(s)) return "ceiling";
    return "bulb";
}

const norm = (s) => (s ?? "").toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]/g, "");

// HA-Bereich der Zone: eingestellt oder über den Namen erraten
export function zoneArea(z, hass) {
    if (z?.area) return z.area;
    const areas = Object.values(hass?.areas ?? {});
    const n = norm(z?.name);
    if (!n) return "";
    const hit = areas.find((a) => norm(a.name) === n)
        ?? areas.find((a) => norm(a.name) && (n.includes(norm(a.name)) || norm(a.name).includes(n)));
    return hit?.area_id ?? "";
}

// Lampen eines HA-Bereichs (Entity-Bereich, sonst Geräte-Bereich)
export function areaLights(areaId, hass) {
    if (!areaId || !hass?.entities) return [];
    return Object.values(hass.entities)
        // Hintergrundbeleuchtung von Lichtschaltern ist keine Raumlampe
        .filter((en) => en.entity_id.startsWith("light.") && !en.hidden && !/hintergrundbeleuchtung|backlight|_dnd$/.test(en.entity_id)
            && (en.area_id ?? hass.devices?.[en.device_id]?.area_id) === areaId)
        .map((en) => en.entity_id);
}

// Lampen, die in den Szenen einer Zone vorkommen
export function sceneLights(z) {
    const out = new Set();
    for (const st of Object.values(z?.states ?? {})) {
        for (const e of Object.keys(st?.lights ?? {})) if (e.startsWith("light.")) out.add(e);
    }
    return [...out];
}

export function lampArea(e, hass) {
    const en = hass?.entities?.[e];
    return en?.area_id ?? hass?.devices?.[en?.device_id]?.area_id ?? "";
}

const isRoom = (z) => (z?.type ?? "room") === "room";

// Zuhause einer Lampe: der Raum mit ihrem HA-Bereich, sonst der erste Raum, dessen Szene sie nutzt
export function lampHome(e, zones, hass) {
    const area = lampArea(e, hass);
    const rooms = (zones ?? []).filter(isRoom);
    if (area) {
        const r = rooms.find((z) => zoneArea(z, hass) === area);
        if (r) return r.id;
    }
    for (const z of zones ?? []) {
        if (sceneLights(z).includes(e)) return isRoom(z) ? z.id : (z.type === "sub" ? z.parent : "");
    }
    return "";
}

// Alle Lampen, die zu irgendeinem Raum gehören (Bereich oder Szene)
export function knownLights(zones, hass) {
    const out = new Set();
    for (const z of zones ?? []) {
        if (isRoom(z)) areaLights(zoneArea(z, hass), hass).forEach((e) => out.add(e));
        sceneLights(z).forEach((e) => out.add(e));
    }
    return [...out].sort();
}

// Lampen, deren Symbol in diesem Raum steht
export function homeLights(z, zones, hass) {
    const roomId = z?.type === "sub" ? z.parent : z?.id;
    return knownLights(zones, hass).filter((e) => lampHome(e, zones, hass) === roomId);
}

// Lampen aus anderen Räumen, die die Szenen dieser Zone mitschalten
export function foreignLights(z, zones, hass) {
    const roomId = z?.type === "sub" ? z.parent : z?.id;
    return sceneLights(z).filter((e) => lampHome(e, zones, hass) !== roomId);
}

// Alle Lampen einer Zone (eigene + fremde)
export function zoneLights(z, hass, zones) {
    if (!zones) {
        const out = new Set(areaLights(zoneArea(z, hass), hass));
        sceneLights(z).forEach((e) => out.add(e));
        return [...out];
    }
    return [...new Set([...homeLights(z, zones, hass), ...foreignLights(z, zones, hass)])];
}

// Alle Lampen in HA nach Bereich (für „Lampe aus anderem Raum“)
export function lightsByArea(hass) {
    const groups = {};
    for (const en of Object.values(hass?.entities ?? {})) {
        if (!en.entity_id.startsWith("light.") || en.hidden || /hintergrundbeleuchtung|backlight|_dnd$/.test(en.entity_id)) continue;
        const area = lampArea(en.entity_id, hass);
        const name = hass?.areas?.[area]?.name ?? t("common.no_area");
        (groups[name] ??= []).push(en.entity_id);
    }
    return groups;
}

export function lampKind(z, entity, hass) {
    return z?.dashboard?.lights?.[entity]?.kind
        ?? guessLampKind(entity, hass?.states?.[entity]?.attributes?.friendly_name ?? "");
}

export function kelvinRgb(k) {
    const t = k / 100;
    const r = t <= 66 ? 255 : Math.min(255, Math.max(0, 329.7 * Math.pow(t - 60, -0.1332)));
    const g = t <= 66 ? Math.min(255, Math.max(0, 99.47 * Math.log(t) - 161.12)) : Math.min(255, Math.max(0, 288.12 * Math.pow(t - 60, -0.0755)));
    const b = t >= 66 ? 255 : t <= 19 ? 0 : Math.min(255, Math.max(0, 138.52 * Math.log(t - 10) - 305.04));
    return [Math.round(r), Math.round(g), Math.round(b)];
}

// Ist-Zustand einer Lampe: null = aus, sonst Farbe + Helligkeit 0..1
export function lightLook(st) {
    if (!st || st.state !== "on") return null;
    const a = st.attributes ?? {};
    let rgb = a.rgb_color;
    if (!rgb && a.color_temp_kelvin) rgb = kelvinRgb(a.color_temp_kelvin);
    if (!rgb) rgb = [255, 214, 150];
    return { rgb, b: a.brightness != null ? a.brightness / 255 : 1 };
}

// Soll-Farbe aus einer Szenen-Einstellung
export function cfgRgb(c) {
    if (c?.rgb_color) return c.rgb_color;
    if (c?.color_temp_kelvin) return kelvinRgb(c.color_temp_kelvin);
    return [255, 214, 150];
}

export const shared = css`
    /* Farben kommen aus dem Panel (sbl-dashboard: Hell/Dunkel), hier nur Ersatzwerte für sich allein */
    :host { color: var(--sbl-text, var(--sbl-text));
            font-family: var(--paper-font-body1_-_font-family, Roboto, sans-serif); }
    * { box-sizing: border-box; }
    button { font: inherit; }
    .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 40px;
           padding: 0 14px; border-radius: 10px; border: 1px solid var(--sbl-line); background: var(--sbl-raised);
           color: var(--sbl-text); cursor: pointer; font-size: 14px; touch-action: manipulation; }
    .btn:hover { background: var(--sbl-hover); }
    .btn.primary { background: var(--sbl-accent); border-color: var(--sbl-accent); color: #000; font-weight: 600; }
    .btn.danger { color: var(--sbl-danger); border-color: #6b2a2a; }
    .btn.small { min-height: 32px; padding: 0 10px; font-size: 13px; }
    .btn ha-icon { --mdc-icon-size: 18px; }
    .btn[disabled] { opacity: .4; pointer-events: none; }
    input, select, textarea { font: inherit; font-size: 15px; color: var(--sbl-text); background: var(--sbl-input);
           border: 1px solid var(--sbl-line); border-radius: 8px; padding: 8px 10px; min-height: 40px; width: 100%; }
    input[type=checkbox] { width: 22px; height: 22px; min-height: 0; accent-color: var(--sbl-accent); }
    input[type=range] { padding: 0; accent-color: var(--sbl-accent); }
    label.field { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--sbl-muted); }
    label.check { display: flex; align-items: center; gap: 10px; font-size: 14px; min-height: 40px; cursor: pointer; }
    .row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
    .grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; }
    .card { background: var(--sbl-card); border: 1px solid var(--sbl-line); border-radius: 12px; padding: 14px; }
    .muted { color: var(--sbl-muted); font-size: 13px; }
    .hint { color: var(--sbl-muted); font-size: 12px; line-height: 1.4; }
    h3 { margin: 0 0 10px; font-size: 16px; font-weight: 600; }
    .chip { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 999px;
            font-size: 12px; background: var(--sbl-raised); border: 1px solid var(--sbl-line); }
`;

// ── Entity-Picker: jedes Feld zeigt nur, was hineingehört ─────────────────────
// Jeder Filter bekommt (entity_id, stateObj) und sagt, ob die Entity in die Auswahl kommt.
const _dom = (e) => e.split(".")[0];
const _dc = (s) => s?.attributes?.device_class ?? "";
const _unit = (s) => s?.attributes?.unit_of_measurement ?? "";
const _num = (s) => s && s.state !== "" && !isNaN(Number(s.state));
export const PICK = {
    // Personen (Profile): nur person.*
    person: (e) => _dom(e) === "person",
    // Präsenz/Belegung: Melder (binary_sensor Präsenz/Belegung/Bewegung) oder Zähl-Sensoren (Zielanzahl/Personen)
    presence: (e, s) => {
        const id = e.toLowerCase();
        if (_dom(e) === "binary_sensor") {
            return ["occupancy", "presence", "motion", "moving"].includes(_dc(s))
                || /presen|prasenz|praesenz|occup|belegt|anwesen|motion|bewegung/.test(id);
        }
        if (_dom(e) === "sensor") {
            return !_unit(s) && /ziel|target|presen|prasenz|praesenz|anwesen/.test(id) && (_num(s) || s?.state === "unavailable");
        }
        return false;
    },
    // Ticket-Geber: Tür-/Präsenzmelder
    ticket: (e, s) => _dom(e) === "binary_sensor" && (PICK.presence(e, s) || ["door", "opening"].includes(_dc(s))),
    // Haus-Zustand: Text-/Auswahl-Helfer oder Select (z. B. input_text.haus_status, select.sbl_active_state)
    state: (e) => ["input_text", "input_select", "select"].includes(_dom(e)),
    // Luftfeuchte (Anlassen/Lüften)
    humidity: (e, s) => _dom(e) === "sensor" && (_dc(s) === "humidity" || (_unit(s) === "%" && /humid|feucht/.test(e))),
    // Lichtsensor: nur Helligkeit
    illuminance: (e, s) => _dom(e) === "sensor" && (_dc(s) === "illuminance" || _unit(s) === "lx"),
    // Dimm-Knopf: Aktions-Sensor (…_action) oder event.*
    button: (e) => (_dom(e) === "event" && !/backup|repair|update/.test(e)) || (_dom(e) === "sensor" && /_action$/.test(e)),
    // Wecklicht-Ausschluss: Kalender, Schalter-Helfer, Ein/Aus-Sensoren (z. B. Urlaub)
    wake_skip: (e) => ["calendar", "input_boolean", "binary_sensor"].includes(_dom(e)),
    // Lampen
    light: (e) => _dom(e) === "light",
};

/** Entities für einen Picker, nach Name sortiert. filter = Schlüssel aus PICK oder Funktion. */
export function pickEntities(hass, filter) {
    const fn = typeof filter === "function" ? filter : PICK[filter];
    return Object.keys(hass?.states ?? {})
        .filter((e) => fn(e, hass.states[e]))
        .sort((a, b) => entityName(hass, a).localeCompare(entityName(hass, b), locale()));
}

// ── Darstellung: Hell / Dunkel (nur SbL-Panel, pro Gerät gemerkt) ─────────────────
export const THEME_KEY = "sbl-theme";
export function themeMode() { try { return localStorage.getItem(THEME_KEY) || "auto"; } catch (_) { return "auto"; } }
export function setThemeMode(mode) { try { localStorage.setItem(THEME_KEY, mode); } catch (_) { /* egal */ } }
export const palette = css`
    :host { --sbl-bg: #1e1e1e; --sbl-header: #262626; --sbl-card: #2a2a2a; --sbl-raised: #333; --sbl-hover: #3c3c3c;
            --sbl-input: #181818; --sbl-line: #3d3d3d; --sbl-line2: #2e2e2e; --sbl-faint: #555; --sbl-muted: #9a9a9a;
            --sbl-text2: #c4c4c4; --sbl-text: #e0e0e0; --sbl-accent: #00c853; --sbl-danger: #e05555;
            --sbl-map: #1a1a1a; --sbl-map-edit: #17201a; --sbl-room: rgba(30,30,30,.55); --sbl-glass: rgba(36,36,36,.94); --sbl-wall: #cfcfcf;
            --sbl-warn-text: #ffcc80; --sbl-lamp-text: #ffd54f; --sbl-info-text: #90caf9; --sbl-test-text: #ce93d8; color-scheme: dark; }
    :host([theme="light"]) { --sbl-bg: #f3f4f6; --sbl-header: #ffffff; --sbl-card: #ffffff; --sbl-raised: #eceef1; --sbl-hover: #e1e4e8;
            --sbl-input: #ffffff; --sbl-line: #d3d7dc; --sbl-line2: #e6e8eb; --sbl-faint: #aab0b7; --sbl-muted: #69707a;
            --sbl-text2: #3b4047; --sbl-text: #1c1f24; --sbl-accent: #00a845; --sbl-danger: #c62828;
            --sbl-map: #e9ebee; --sbl-map-edit: #e3efe6; --sbl-room: rgba(255,255,255,.6); --sbl-glass: rgba(255,255,255,.95); --sbl-wall: #7d838b;
            --sbl-warn-text: #b25e00; --sbl-lamp-text: #b8860b; --sbl-info-text: #1565c0; --sbl-test-text: #7b1fa2; color-scheme: light; }
`;
