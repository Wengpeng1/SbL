// SbL – Karte: Grundriss im Hintergrund, Zonen-Karten darauf, Live-Farben.
// Bedienung mit Maus und Finger (Pointer-Events): ziehen = verschieben, zwei Finger/Mausrad = zoomen.
// Im Bearbeiten-Modus lassen sich die Karten verschieben, sonst öffnet ein Tipp das Live-Panel.
import { LitElement, html, svg, css, unsafeCSS, shared, phaseInfo, fmtMs, remaining, fire, t,
         LAMP_KINDS, homeLights, knownLights, lampHome, lampKind, lightLook, errText,
         radarOf, radarRead, radarTrail, radarSvg, radarCss, radarFit } from "../lib.js";

const ROOM_W = 168, ROOM_H = 84, DOOR = 64, MIN_W = 70, MIN_H = 50, WALL = 6;

// Relativ zum Modul, damit der versionierte Pfad (/sbl_frontend/b<stand>/…) stimmt
const BANNER_URL = new URL("../static/images/sbl-banner.jpg", import.meta.url).href;

// Gemerkte Ansicht (Zoom/Verschieben) der Karte im Browser
const VIEW_KEY = "sbl-map-view";

class SblMap extends LitElement {
    static properties = {
        zones: { type: Array },
        status: { type: Object },
        settings: { type: Object },
        floorplanUrl: { type: String },
        editMode: { type: Boolean },
        focusLamp: { type: String },
        selected: { type: String },
        clockOffset: { type: Number },
        _pan: { state: true },
        _scale: { state: true },
        _drag: { state: true },
        _planEdit: { state: true },
        _planOpacity: { state: true },
        _uploading: { state: true },
        _ldrag: { state: true },
        _plan: { state: true },
        _now: { state: true },
        _imgSize: { state: true },
        _rdrag: { state: true },
        _radarSel: { state: true },
        _rcal: { state: true },
        _calInfo: { state: true },
    };

    constructor() {
        super();
        this.zones = [];
        this.status = {};
        this._pan = { x: 20, y: 20 };
        this._scale = 1;
        this._drag = null;          // { id, x, y }
        this._planEdit = false;     // Grundriss verschieben/skalieren
        this._plan = null;          // lokale Lage des Grundrisses während der Bearbeitung
        this._pointers = new Map();
        this._gesture = null;
        this._imgSize = null;
        this._now = Date.now();
        this._rdrag = null;         // Radar-Symbol beim Ziehen/Drehen: { zoneId, x, y, rot, scale, mirror }
        this._radarSel = null;      // Zone, deren Radar gerade eingestellt wird (über „Radar einmessen“ im Live-Tab)
        this._rtrails = new Map();  // zoneId → Spuren der Ziele
        this._rcal = null;          // Einmessen läuft: { zoneId, pairs: [{ r: {x,y} mm, m: {x,y} px }], msg }
        this._calInfo = null;       // Ergebnis des letzten Einmessens: { zoneId, n, cm }
        try {
            const v = JSON.parse(localStorage.getItem(VIEW_KEY) || "null");
            if (v) { this._pan = v.pan; this._scale = v.scale; this._hasView = true; }
        } catch (_) { /* egal */ }
    }

    // hass kommt bei jeder Zustandsänderung in HA; nur neu zeichnen, wenn sich eine Zonen-Lampe ändert
    set hass(h) {
        this._hass = h;
        const sig = this._lightSig(h) + this._radarSig(h);
        if (sig !== this._lsig) { this._lsig = sig; this.requestUpdate(); }
    }
    get hass() { return this._hass; }

    // Symbole nur im Zuhause der Lampe (Raum mit ihrem HA-Bereich)
    _zoneLights(z) { return (z?.type ?? "room") === "room" ? homeLights(z, this.zones, this._hass) : []; }

    _lightSig(h) {
        let s = "";
        for (const e of knownLights(this.zones, h)) {
            const st = h?.states?.[e];
            const a = st?.attributes ?? {};
            s += `${e}:${st?.state}:${a.brightness}:${a.rgb_color}:${a.color_temp_kelvin};`;
        }
        return s;
    }

    _lightPos(z, e, i) {
        if (this._ldrag?.zoneId === z.id && this._ldrag.entity === e) return this._ldrag;
        const p = z.dashboard?.lights?.[e];
        if (p && p.x != null) return p;
        const sz = this._size(z);
        return { x: 22 + i * 36, y: sz.h - 26 };
    }

    _lightLook(st) { return lightLook(st); }

    // ── Radar-Symbol: Lage, Drehung, Maßstab ─────────────────────────────────

    // Radare der Räume (über die Sensoren der Zone erkannt), neu nur bei geänderten Zonen/Entitäten
    _radars(h = this._hass) {
        const key = (this.zones ?? []).map((z) => `${z.id}:${(z.sensors ?? []).map((x) => x.entity).join(",")}`).join("|");
        if (this._rcKey !== key || this._rcEnts !== h?.entities) {
            this._rcKey = key; this._rcEnts = h?.entities;
            this._rc = new Map();
            for (const z of this.zones ?? []) {
                if ((z.type ?? "room") !== "room") continue;
                const r = radarOf(z, h);
                if (r) this._rc.set(z.id, r);
            }
        }
        return this._rc;
    }

    _radarSig(h) {
        let s = "";
        for (const r of this._radars(h).values()) for (const id of r.ids) s += h?.states?.[id]?.state + ",";
        return s;
    }

    _radarPos(z) {
        if (this._rdrag?.zoneId === z.id) return this._rdrag;
        const r = z.dashboard?.radar;
        const d = { x: Math.round(this._size(z).w / 2), y: 12, rot: 0, scale: 60, mirror: false };
        return r && r.x != null ? { ...d, ...r } : d;
    }

    _setRadar(zoneId, patch, save = true) {
        const z = this.zones.find((zz) => zz.id === zoneId);
        if (!z) return;
        const cur = { ...this._radarPos(z), ...patch };
        if (Array.isArray(cur.affine) && ("x" in patch || "y" in patch)) {
            cur.affine = [...cur.affine];
            cur.affine[2] = cur.x; cur.affine[5] = cur.y;
        }
        cur.rot = ((Math.round(cur.rot) % 360) + 360) % 360;
        cur.scale = Math.min(400, Math.max(5, Math.round(cur.scale * 10) / 10));
        this._rdrag = { zoneId, ...cur };
        if (!save) return;
        clearTimeout(this._rTimer);
        this._rTimer = setTimeout(() => this._saveRadar(zoneId), 400);
    }

    async _saveRadar(zoneId) {
        const z = this.zones.find((zz) => zz.id === zoneId);
        const d = this._rdrag;
        if (!z || d?.zoneId !== zoneId) return;
        const radar = { x: d.x, y: d.y, rot: d.rot, scale: d.scale, mirror: !!d.mirror,
                        affine: Array.isArray(d.affine) ? d.affine : null,
                        pairs: Array.isArray(d.pairs) ? d.pairs : [] };
        z.dashboard = { ...(z.dashboard ?? {}), radar };
        this._rdrag = null;
        try {
            await this.hass.callWS({ type: "sbl/update_zone", zone_id: zoneId, data: { dashboard: { radar } } });
        } catch (err) {
            console.warn("SbL: Radar-Lage speichern fehlgeschlagen", err);
        }
    }

    // Sichtbereich, Zonen und Personen-Punkte des Radars auf der Karte (mm → px über scale = px pro Meter)
    _renderRadarLayer() {
        const out = [];
        const ls = Math.max(1, Math.min(4, 1.3 / (this._scale || 1)));   // wie die Lampen: beim Herauszoomen größer
        for (const [zid, r] of this._radars()) {
            const z = this.zones.find((zz) => zz.id === zid);
            if (!z) continue;
            const read = radarRead(r, this._hass);
            const tr = radarTrail(this._rtrails.get(zid) ?? new Map(), read, 8);
            this._rtrails.set(zid, tr);
            const zp = this._pos(z);
            const ww = this._walls ? WALL : 2;   // Lampen/Radar liegen innerhalb des Rahmens
            const cal = this._rcal?.zoneId === zid ? this._rcal : null;
            let rp = this._radarPos(z);
            if (cal) {
                // beim Einmessen: gesetzte Punkte zeigen, ab 3 Punkten die Vorschau
                out.push(svg`<g class="calpts" transform="translate(${zp.x + ww},${zp.y + ww})">${cal.pairs.map((q, i) => svg`
                    <circle cx=${q.m.x} cy=${q.m.y} r=${9 * ls}></circle><text x=${q.m.x} y=${q.m.y + 4 * ls} style="font-size:${11 * ls}px">${i + 1}</text>`)}</g>`);
                const fit = radarFit(cal.pairs);
                if (!fit) continue;
                rp = { ...rp, affine: fit.m };
            }
            const show = !!cal || this._radarSel === zid;
            if (!show && (!read.targets.length || z.dashboard?.radar?.x == null)) continue;
            const m = Array.isArray(rp.affine) ? rp.affine : null;
            const k = m ? Math.sqrt(Math.abs(m[0] * m[4] - m[1] * m[3])) || 0.06 : rp.scale / 1000;
            const tf = m ? `translate(${zp.x + ww},${zp.y + ww}) matrix(${m[0]},${m[3]},${m[1]},${m[4]},${m[2]},${m[5]})`
                         : `translate(${zp.x + ww + rp.x},${zp.y + ww + rp.y}) rotate(${rp.rot}) scale(${rp.mirror ? -k : k},${k})`;
            out.push(svg`<g class="rlayer ${show ? "" : "dots"}" transform=${tf}>
                ${radarSvg(show ? read : { zones: [], targets: read.targets }, tr, { fan: show, dot: 12 * ls / k })}</g>`);
        }
        return out.length ? svg`<svg class="radars" width="8000" height="8000">${out}</svg>` : "";
    }

    // ── Einmessen über Punktpaare: hinstellen, auf der Karte antippen, wo man steht ──

    _calTargets(zid) {
        const r = this._radars().get(zid);
        return r ? radarRead(r, this._hass).targets : [];
    }

    _calTap(p) {
        const c = this._rcal;
        const z = this.zones.find((zz) => zz.id === c?.zoneId);
        if (!z) return;
        const tg = this._calTargets(z.id);
        if (tg.length !== 1) {
            this._rcal = { ...c, msg: tg.length ? t("map.radar.cal_many", { n: tg.length }) : t("map.radar.cal_none") };
            return;
        }
        const zp = this._pos(z), ww = this._walls ? WALL : 2;
        const m = { x: Math.round((p.x - this._pan.x) / this._scale - zp.x - ww),
                    y: Math.round((p.y - this._pan.y) / this._scale - zp.y - ww) };
        this._rcal = { ...c, msg: "", pairs: [...c.pairs, { r: { x: tg[0].x, y: tg[0].y }, m }] };
    }

    _calSave() {
        const c = this._rcal;
        const fit = radarFit(c?.pairs);
        if (!fit) { this._rcal = { ...c, msg: t("map.radar.cal_line") }; return; }
        const m = fit.m.map((v) => Math.round(v * 1e5) / 1e5);
        const det = m[0] * m[4] - m[1] * m[3];
        const pxm = Math.sqrt(Math.abs(det)) * 1000;   // Bildpunkte pro Meter
        this._setRadar(c.zoneId, { affine: m, x: Math.round(m[2]), y: Math.round(m[5]), pairs: c.pairs,
                                   rot: Math.atan2(-m[1], m[4]) * 180 / Math.PI, scale: pxm });
        this._calInfo = { zoneId: c.zoneId, n: c.pairs.length, cm: Math.round(fit.err / (pxm || 1) * 100) };
        this._rcal = null;
    }

    // Einstieg aus dem Live-Tab: Radar dieser Zone auf der Karte einstellen
    radarConfig(zoneId) {
        const z = this.zones?.find((zz) => zz.id === zoneId);
        if (!z || !this._radars().has(zoneId)) return;
        this._radarSel = zoneId;
        this._calInfo = null;
        const rp = z.dashboard?.radar;
        this._rcal = Array.isArray(rp?.affine) ? null : { zoneId, pairs: [...(rp?.pairs ?? [])], msg: "" };
        requestAnimationFrame(() => this._centerOn(zoneId, true));
    }

    _radarBar() {
        const z = this.zones?.find((zz) => zz.id === this._radarSel);
        if (!z || !this._radars().has(z.id)) return "";
        const rp = this._radarPos(z);
        const cal = this._rcal?.zoneId === z.id ? this._rcal : null;
        const close = () => { this._rcal = null; this._radarSel = null; };
        if (cal) {
            const tg = this._calTargets(z.id);
            const n = cal.pairs.length;
            const f = (v) => (v / 1000).toFixed(1).replace(".", ",");
            return html`<div class="plan-bar radar-bar no-drag">
                <span><ha-icon icon="mdi:crosshairs-gps"></ha-icon> ${t("map.radar.cal_title", { name: z.name })}</span>
                <span>${t("map.radar.cal_step", { n: n + 1 })}</span>
                <span class="cal-live ${tg.length === 1 ? "ok" : "bad"}">${tg.length === 1
                    ? t("map.radar.cal_seen", { x: f(tg[0].x), y: f(tg[0].y) })
                    : tg.length ? t("map.radar.cal_many", { n: tg.length }) : t("map.radar.cal_none")}</span>
                ${cal.msg ? html`<span class="cal-msg">${cal.msg}</span>` : ""}
                <span class="muted">${t("map.radar.cal_count", { n })}</span>
                <div class="pb-row">
                    ${n ? html`<button class="pb-btn" @click=${() => { this._rcal = { ...cal, msg: "", pairs: cal.pairs.slice(0, -1) }; }}>
                        <ha-icon icon="mdi:undo"></ha-icon>${t("map.radar.cal_undo")}</button>` : ""}
                    <button class="pb-btn" @click=${() => { if (Array.isArray(rp.affine)) this._rcal = null; else close(); }}>
                        <ha-icon icon="mdi:close"></ha-icon>${t("map.radar.cal_cancel")}</button>
                    <button class="pb-btn on" ?disabled=${n < 3} @click=${() => this._calSave()}>
                        <ha-icon icon="mdi:check"></ha-icon>${t("map.radar.cal_save")}</button>
                </div>
            </div>`;
        }
        const info = this._calInfo?.zoneId === z.id ? this._calInfo : null;
        const pairs = rp.pairs ?? [];
        return html`<div class="plan-bar radar-bar no-drag">
            <span><ha-icon icon="mdi:radar"></ha-icon> ${t("map.radar.bar_title", { name: z.name })}</span>
            <span>${info ? (info.n > 3 ? t("map.radar.cal_info", { n: info.n, cm: info.cm }) : t("map.radar.cal_info3")) : t("map.radar.cal_on", { n: pairs.length })}</span>
            <div class="pb-row">
                ${pairs.length ? html`<button class="pb-btn" title=${t("map.radar.cal_more_title")}
                    @click=${() => { this._calInfo = null; this._rcal = { zoneId: z.id, pairs: [...pairs], msg: "" }; }}>
                    <ha-icon icon="mdi:map-marker-plus"></ha-icon>${t("map.radar.cal_more")}</button>` : ""}
                <button class="pb-btn" @click=${() => { this._calInfo = null; this._rcal = { zoneId: z.id, pairs: [], msg: "" }; }}>
                    <ha-icon icon="mdi:crosshairs-gps"></ha-icon>${t("map.radar.cal_redo")}</button>
                <button class="pb-btn on" @click=${close}>
                    <ha-icon icon="mdi:check"></ha-icon>${t("map.radar.done")}</button>
            </div>
        </div>`;
    }

    connectedCallback() {
        super.connectedCallback();
        this._timer = setInterval(() => {
            const anyTimer = Object.values(this.status ?? {}).some((s) => s && (Object.keys(s.timers ?? {}).length || s.ticket?.valid));
            if (anyTimer) this._now = Date.now();
        }, 500);
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        clearInterval(this._timer);
    }

    willUpdate(changed) {
        if (changed.has("floorplanUrl") && this.floorplanUrl !== this._imgUrl) this._preloadPlan(this.floorplanUrl);
        if (changed.has("editMode") && !this.editMode) { this._planEdit = false; this._plan = null; }
        // neue Settings vom Server übernehmen, solange gerade nicht am Grundriss gezogen wird
        if (changed.has("settings") && this._gesture?.type !== "plan" && !this._planTimer) this._plan = null;
    }

    updated(changed) {
        // kleine Karte (Handy, Fenster offen): gewählte Zone in die Mitte holen
        if (changed.has("selected") && this.selected) requestAnimationFrame(() => this._centerOn(this.selected));
    }

    _centerOn(id, force = false) {
        const vp = this.renderRoot.querySelector(".viewport");
        const z = this.zones?.find((x) => x.id === id);
        if (!vp || !z) return;
        const r = vp.getBoundingClientRect();
        if (r.height < 40 || (r.height > 450 && !force)) return;
        const p = this._pos(z), s = this._size(z);
        this._pan = { x: r.width / 2 - (p.x + s.w / 2) * this._scale, y: r.height / 2 - (p.y + s.h / 2) * this._scale };
    }

    firstUpdated() {
        const vp = this.renderRoot.querySelector(".viewport");
        vp.addEventListener("wheel", (e) => this._onWheel(e), { passive: false });
        if (!this._hasView) requestAnimationFrame(() => this._fit());
    }

    // ── Ansicht ──────────────────────────────────────────────────────────────

    _saveView() {
        try { localStorage.setItem(VIEW_KEY, JSON.stringify({ pan: this._pan, scale: this._scale })); } catch (_) { /* egal */ }
    }

    _bounds() {
        let minX = 0, minY = 0, maxX = 600, maxY = 400;
        if (this._imgSize && !this._walls) {
            const pl = this._planGeom();
            minX = pl.x; minY = pl.y; maxX = pl.x + this._imgSize.w * pl.scale; maxY = pl.y + this._imgSize.h * pl.scale;
        }
        else if (this.zones?.length) {
            minX = Infinity; minY = Infinity; maxX = -Infinity; maxY = -Infinity;
            for (const z of this.zones) {
                const p = z.dashboard?.position ?? { x: 0, y: 0 };
                minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
                const s = this._size(z);
                maxX = Math.max(maxX, p.x + s.w); maxY = Math.max(maxY, p.y + s.h);
            }
        }
        return { minX, minY, maxX, maxY };
    }

    _fit() {
        const vp = this.renderRoot.querySelector(".viewport");
        if (!vp) return;
        const r = vp.getBoundingClientRect();
        const b = this._bounds();
        const w = b.maxX - b.minX, h = b.maxY - b.minY;
        if (!w || !h || !r.width) return;
        const scale = Math.min(3, Math.max(0.15, Math.min((r.width - 40) / w, (r.height - 90) / h)));
        this._scale = scale;
        this._pan = { x: (r.width - w * scale) / 2 - b.minX * scale, y: (r.height - h * scale) / 2 - b.minY * scale };
        this._saveView();
    }

    // Grundriss vorab laden: das Bild erscheint erst, wenn seine Größe bekannt ist
    // (Android zeichnet ein nachträglich skaliertes Bild sonst nicht neu → versetzt)
    _preloadPlan(url) {
        this._imgUrl = url;
        if (!url) { this._imgSize = null; return; }
        const im = new Image();
        im.onload = () => {
            if (this._imgUrl !== url) return;
            const first = !this._imgSize;
            this._imgSize = { w: im.naturalWidth, h: im.naturalHeight, url };
            if (first && !this._hasView) this._fit();
        };
        im.src = url;
    }

    _onWheel(e) {
        e.preventDefault();
        const r = e.currentTarget.getBoundingClientRect();
        this._zoomAt(e.clientX - r.left, e.clientY - r.top, e.deltaY < 0 ? 1.12 : 1 / 1.12);
        this._saveView();
    }

    _zoomAt(x, y, factor) {
        const ns = Math.min(4, Math.max(0.1, this._scale * factor));
        const k = ns / this._scale;
        this._pan = { x: x - k * (x - this._pan.x), y: y - k * (y - this._pan.y) };
        this._scale = ns;
    }

    // ── Pointer (Maus + Touch) ───────────────────────────────────────────────

    _local(e) {
        const r = this.renderRoot.querySelector(".viewport").getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    _onDown(e) {
        if (e.target.closest(".no-drag")) return;
        const vp = e.currentTarget;
        vp.setPointerCapture(e.pointerId);
        const p = this._local(e);
        this._pointers.set(e.pointerId, p);

        if (this._pointers.size === 2) {
            const [a, b] = [...this._pointers.values()];
            this._gesture = {
                type: "pinch", dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
                mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, scale: this._scale, pan: { ...this._pan },
            };
            this._drag = null;
            return;
        }
        if (this._planEdit && this.editMode) {
            this._gesture = { type: "plan", start: p, plan: { ...this._planGeom() }, moved: 0 };
            return;
        }
        if (this._rcal) {
            // Einmessen: Tippen setzt einen Punkt, Ziehen verschiebt die Karte
            this._gesture = { type: "pan", start: p, pan: { ...this._pan }, zoneId: null, moved: 0, cal: true };
            return;
        }
        const lampEl = e.target.closest("[data-light]");
        if (lampEl && this.editMode) {
            const z = this.zones.find((zz) => zz.id === lampEl.dataset.lzone);
            const ent = lampEl.dataset.light;
            const i = this._zoneLights(z).indexOf(ent);
            this._gesture = { type: "lamp", start: p, zoneId: z.id, entity: ent, orig: { ...this._lightPos(z, ent, i) }, moved: 0 };
            return;
        }
        const handle = e.target.closest("[data-resize]");
        if (handle && this.editMode) {
            const z = this.zones.find((zz) => zz.id === handle.dataset.resize);
            this._gesture = { type: "resize", start: p, zoneId: z.id, pos: { ...this._pos(z) }, size: { ...this._size(z) }, moved: 0 };
            return;
        }
        const cardEl = e.target.closest("[data-zone]");
        const zoneId = cardEl?.dataset.zone ?? null;
        this._gesture = { type: "pan", start: p, pan: { ...this._pan }, zoneId, moved: 0,
                          lamp: lampEl && !this.editMode ? lampEl.dataset.light : null };
        if (zoneId && this.editMode) {
            const z = this.zones.find((zz) => zz.id === zoneId);
            const pos = z?.dashboard?.position ?? { x: 0, y: 0 };
            const cx = (p.x - this._pan.x) / this._scale, cy = (p.y - this._pan.y) / this._scale;
            this._gesture = { type: "card", start: p, zoneId, off: { x: cx - pos.x, y: cy - pos.y }, moved: 0 };
        }
    }

    _onMove(e) {
        if (!this._pointers.has(e.pointerId)) return;
        const p = this._local(e);
        this._pointers.set(e.pointerId, p);
        const g = this._gesture;
        if (!g) return;
        if (g.type === "pinch" && this._pointers.size >= 2) {
            const [a, b] = [...this._pointers.values()];
            const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
            const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
            const ns = Math.min(4, Math.max(0.1, g.scale * dist / g.dist));
            const k = ns / g.scale;
            this._scale = ns;
            this._pan = { x: mid.x - k * (g.mid.x - g.pan.x), y: mid.y - k * (g.mid.y - g.pan.y) };
            return;
        }
        g.moved = Math.max(g.moved, Math.hypot(p.x - g.start.x, p.y - g.start.y));
        if (g.type === "plan") {
            this._plan = { ...g.plan, x: Math.round(g.plan.x + (p.x - g.start.x) / this._scale),
                           y: Math.round(g.plan.y + (p.y - g.start.y) / this._scale) };
        } else if (g.type === "pan") {
            this._pan = { x: g.pan.x + p.x - g.start.x, y: g.pan.y + p.y - g.start.y };
        } else if (g.type === "lamp") {
            const z = this.zones.find((zz) => zz.id === g.zoneId);
            const sz = this._size(z);
            const x = Math.max(0, Math.min(sz.w, Math.round(g.orig.x + (p.x - g.start.x) / this._scale)));
            const y = Math.max(0, Math.min(sz.h, Math.round(g.orig.y + (p.y - g.start.y) / this._scale)));
            this._ldrag = { zoneId: g.zoneId, entity: g.entity, x, y };
        } else if (g.type === "card" && g.moved > 4) {
            const cx = (p.x - this._pan.x) / this._scale - g.off.x;
            const cy = (p.y - this._pan.y) / this._scale - g.off.y;
            const z = this.zones.find((zz) => zz.id === g.zoneId);
            const s = this._size(z);
            const snap = z.type === "transfer" ? { x: Math.round(cx), y: Math.round(cy) } : this._snapMove(g.zoneId, Math.round(cx), Math.round(cy), s.w, s.h);
            this._drag = { id: g.zoneId, ...snap, ...s };
        } else if (g.type === "resize") {
            let w = Math.max(MIN_W, Math.round(g.size.w + (p.x - g.start.x) / this._scale));
            let h = Math.max(MIN_H, Math.round(g.size.h + (p.y - g.start.y) / this._scale));
            const r = this._snapEdge(g.zoneId, g.pos.x + w, "x"), b = this._snapEdge(g.zoneId, g.pos.y + h, "y");
            if (r != null) w = Math.max(MIN_W, r - g.pos.x);
            if (b != null) h = Math.max(MIN_H, b - g.pos.y);
            this._drag = { id: g.zoneId, x: g.pos.x, y: g.pos.y, w, h };
        }
    }

    _onUp(e) {
        this._pointers.delete(e.pointerId);
        const g = this._gesture;
        if (this._pointers.size > 0) {
            // von zwei auf einen Finger: als Verschieben weitermachen
            const [p] = [...this._pointers.values()];
            this._gesture = { type: "pan", start: p, pan: { ...this._pan }, zoneId: null, moved: 99 };
            return;
        }
        this._gesture = null;
        if (!g) return;
        if (g.cal) {
            if (g.moved < 8 && e.type === "pointerup") this._calTap(g.start);
            this._saveView();
            return;
        }
        if (g.type === "plan") {
            this._savePlan();
        } else if (g.type === "lamp") {
            if (this._ldrag) this._saveLamp(g.zoneId, g.entity, this._ldrag);
        } else if ((g.type === "card" || g.type === "resize") && this._drag) {
            const d = this._drag;
            this._saveDash(d.id, d);
        } else if (g.lamp && g.moved < 14 && e.type === "pointerup") {
            // Lampe antippen: nur die Steuerung öffnen (schalten über den Knopf dort)
            fire(this, "sbl-lamp", { entity: g.lamp, zoneId: g.zoneId });
        } else if (g.zoneId && g.moved < 8 && e.type === "pointerup") {
            // auch im Bearbeiten-Modus nur auswählen; der Editor öffnet über den Stift
            fire(this, "sbl-select", { zoneId: g.zoneId });
        } else if (!g.zoneId && g.moved < 8 && g.type === "pan" && e.type === "pointerup") {
            fire(this, "sbl-select", { zoneId: null });
        }
        this._saveView();
    }

    // ── Einrasten an anderen Räumen (Wände teilen, wenn ohne Grundriss) ──────

    _otherRooms(id) {
        return (this.zones ?? []).filter((o) => o.id !== id && o.type !== "transfer" && o.type !== "sub")
            .map((o) => ({ p: this._pos(o), s: this._size(o) }));
    }

    _snapEdge(id, v, axis) {
        const tol = 12 / this._scale, ov = this._walls ? WALL : 0;
        let best = null, bd = tol;
        for (const { p, s } of this._otherRooms(id)) {
            const a = axis === "x" ? p.x : p.y, len = axis === "x" ? s.w : s.h;
            for (const c of [a + ov, a + len]) {
                const d = Math.abs(v - c);
                if (d < bd) { bd = d; best = c; }
            }
        }
        return best;
    }

    _snapMove(id, x, y, w, h) {
        const tol = 12 / this._scale, ov = this._walls ? WALL : 0;
        const pick = (v, len, axis) => {
            let best = v, bd = tol;
            for (const { p, s } of this._otherRooms(id)) {
                const a = axis === "x" ? p.x : p.y, olen = axis === "x" ? s.w : s.h;
                // links/oben bündig, rechts/unten bündig, direkt daneben (Wand teilen)
                for (const c of [a, a + olen - len, a + olen - ov, a - len + ov]) {
                    const d = Math.abs(v - c);
                    if (d < bd) { bd = d; best = c; }
                }
            }
            return Math.round(best);
        };
        return { x: pick(x, w, "x"), y: pick(y, h, "y") };
    }

    async _saveLamp(zoneId, entity, pos) {
        const z = this.zones.find((zz) => zz.id === zoneId);
        const old = z?.dashboard?.lights?.[entity] ?? {};
        const lights = { ...(z?.dashboard?.lights ?? {}), [entity]: { ...old, x: pos.x, y: pos.y } };
        if (z) z.dashboard = { ...(z.dashboard ?? {}), lights };
        this._ldrag = null;
        try {
            await this.hass.callWS({ type: "sbl/update_zone", zone_id: zoneId, data: { dashboard: { lights } } });
        } catch (err) {
            console.warn("SbL: Lampen-Position speichern fehlgeschlagen", err);
        }
    }

    _planGeom() {
        if (this._plan) return this._plan;
        const fp = this.settings?.floorplan ?? {};
        return { x: fp.x ?? 0, y: fp.y ?? 0, scale: fp.scale || 1 };
    }

    _setPlanScale(ns) {
        const pl = this._planGeom();
        ns = Math.min(5, Math.max(0.1, Math.round(ns * 1000) / 1000));
        // um die Bildmitte skalieren, damit der Plan nicht wegspringt
        const w = this._imgSize?.w ?? 0, h = this._imgSize?.h ?? 0;
        this._plan = { x: Math.round(pl.x + (w * pl.scale - w * ns) / 2), y: Math.round(pl.y + (h * pl.scale - h * ns) / 2), scale: ns };
        clearTimeout(this._planTimer);
        this._planTimer = setTimeout(() => { this._planTimer = null; this._savePlan(); }, 400);
    }

    async _savePlan() {
        const pl = this._plan;
        if (!pl) return;
        if (this.settings) this.settings = { ...this.settings, floorplan: { ...(this.settings.floorplan ?? {}), ...pl } };
        try {
            await this.hass.callWS({ type: "sbl/save_settings", settings: { floorplan: { x: pl.x, y: pl.y, scale: pl.scale } } });
        } catch (err) {
            console.warn("SbL: Grundriss speichern fehlgeschlagen", err);
        }
    }

    // Grundriss-Optionen (Anzeigen, Deckkraft) sofort übernehmen und speichern
    async _savePlanOpt(opt) {
        if (this.settings) this.settings = { ...this.settings, floorplan: { ...(this.settings.floorplan ?? {}), ...opt } };
        try {
            await this.hass.callWS({ type: "sbl/save_settings", settings: { floorplan: opt } });
        } catch (err) {
            console.warn("SbL: Grundriss speichern fehlgeschlagen", err);
        }
        if ("opacity" in opt) this._planOpacity = undefined;
    }

    async _uploadPlan(e) {
        const file = e.target.files?.[0];
        if (!file) return;
        this._uploading = true;
        try {
            const fd = new FormData();
            fd.append("file", file, file.name);
            const res = await this.hass.fetchWithAuth("/api/sbl/floorplan", { method: "POST", body: fd });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error ?? res.status);
            this._imgSize = null;
            this._imgUrl = null;
            fire(this, "sbl-reload");
        } catch (err) {
            alert(t("map.plan.upload_failed", { error: errText(err) }));
        }
        this._uploading = false;
        e.target.value = "";
    }

    async _saveDash(id, d) {
        const z = this.zones.find((zz) => zz.id === id);
        const dash = { position: { x: d.x, y: d.y } };
        if (z?.type !== "transfer") dash.size = { w: d.w, h: d.h };
        if (z) z.dashboard = { ...(z.dashboard ?? {}), ...dash };  // sofort lokal halten
        try {
            await this.hass.callWS({ type: "sbl/update_zone", zone_id: id, data: { dashboard: dash } });
        } catch (err) {
            console.warn("SbL: Position speichern fehlgeschlagen", err);
        }
        this._drag = null;
    }

    // ── Render ───────────────────────────────────────────────────────────────

    _pos(z) {
        if (this._drag?.id === z.id) return { x: this._drag.x, y: this._drag.y };
        return z.dashboard?.position ?? { x: 40, y: 40 };
    }

    _size(z) {
        if (this._drag?.id === z?.id && this._drag.w) return { w: this._drag.w, h: this._drag.h };
        const s = z?.dashboard?.size;
        return s?.w && s?.h ? { w: s.w, h: s.h } : { w: ROOM_W, h: ROOM_H };
    }

    _center(z) {
        const p = this._pos(z);
        if (z.type === "transfer") return { x: p.x + DOOR / 2, y: p.y + DOOR / 2 };
        const s = this._size(z);
        return { x: p.x + s.w / 2, y: p.y + s.h / 2 };
    }

    // Kurzer Grund, warum eine belegte Zone kein Licht macht
    _whyShort(s) {
        // Grund über den Schlüssel der Engine (sprachunabhängig), sonst alter deutscher Text
        const SHORT = { "engine.gate.no_ticket": "no_ticket", "engine.gate.time": "daytime", "engine.gate.time_bright": "too_bright", "engine.gate.bright": "too_bright",
            "engine.gate.blocked": "state_locked", "engine.reason.sub_wait": "room_off", "engine.gate.no_lights": "no_lamps" };
        const k = SHORT[s?.reason_i18n?.key];
        if (k) return t(`map.why.${k}`);
        const r = (s?.reason ?? "").toLowerCase();
        if (r.includes("ticket")) return t("map.why.no_ticket");
        if (r.includes("zeit") || r.includes("tag")) return t("map.why.daytime");
        if (r.includes("hell") || r.includes("lux")) return t("map.why.too_bright");
        if (r.includes("gesperrt") || r.includes("zustand")) return t("map.why.state_locked");
        if (r.includes("wartet auf den raum")) return t("map.why.room_off");
        if (r.includes("keine lichter")) return t("map.why.no_lamps");
        return t("map.why.no_light");
    }

    _timerText(s) {
        const tmr = s?.timers ?? {};
        const off = this.clockOffset ?? 0;
        if (tmr.on) return t("map.timer.on", { time: fmtMs(remaining(tmr.on, off)) });
        if (tmr.off) return t("map.timer.off", { time: fmtMs(remaining(tmr.off, off)) });
        if (tmr.prepare) return t("map.timer.prepare", { time: fmtMs(remaining(tmr.prepare, off)) });
        if (tmr.ticket) return t("map.timer.ticket", { time: fmtMs(remaining(tmr.ticket, off)) });
        return "";
    }

    _renderLinks() {
        const byId = Object.fromEntries((this.zones ?? []).map((z) => [z.id, z]));
        const lines = [];
        for (const z of this.zones ?? []) {
            for (const nid of z.transfer?.neighbors ?? []) {
                const n = byId[nid];
                if (!n) continue;
                const a = this._center(z), b = this._center(n);
                const active = this.status?.[nid]?.ticket?.valid;
                lines.push(svg`<line x1=${a.x} y1=${a.y} x2=${b.x} y2=${b.y}
                    class="link ${active ? "active" : ""}"></line>`);
            }
        }
        // leuchtende Zone → Lampen aus anderen Räumen, die sie gerade mitschaltet
        for (const z of this.zones ?? []) {
            const s = this.status?.[z.id];
            if (!s?.lit) continue;
            const roomId = z.type === "sub" ? z.parent : z.id;
            for (const e of s.applied ?? []) {
                const home = lampHome(e, this.zones, this._hass);
                if (!home || home === roomId) continue;
                const hz = byId[home];
                if (!hz) continue;
                const list = this._zoneLights(hz);
                const lp = this._lightPos(hz, e, list.indexOf(e));
                const hp = this._pos(hz);
                const a = this._center(z);
                lines.push(svg`<line x1=${a.x} y1=${a.y} x2=${hp.x + lp.x} y2=${hp.y + lp.y} class="link lamp-link"></line>`);
            }
        }
        return svg`<svg class="links" width="8000" height="8000">${lines}</svg>`;
    }

    _editBtn(z, sel) {
        if (!this.editMode || !sel) return "";
        return html`<button class="editbtn no-drag" title=${t("map.zone.edit")}
            @click=${(e) => { e.stopPropagation(); fire(this, "sbl-edit-zone", { zoneId: z.id }); }}>
            <ha-icon icon="mdi:pencil"></ha-icon></button>`;
    }

    _layer(z) { return z.type === "transfer" ? 2 : z.type === "sub" ? 1 : 0; }

    _renderZone(z) {
        const s = this.status?.[z.id];
        const ph = phaseInfo(s?.phase);
        const p = this._pos(z);
        const sel = this.selected === z.id;
        const timer = this._timerText(s);
        const persons = s?.persons ?? 0;
        if (z.type === "transfer") {
            return html`
                <div class="door ${sel ? "sel" : ""} ${s?.occupied ? "occ" : ""}" data-zone=${z.id}
                     style="left:${p.x}px;top:${p.y}px;--ph:${ph.color}">
                    <ha-icon icon=${z.icon || "mdi:door"}></ha-icon>
                    <div class="door-name">${z.name}</div>
                    ${timer ? html`<div class="door-timer">${timer}</div>` : ""}
                    ${this._editBtn(z, sel)}
                </div>`;
        }
        if (z.type === "sub") {
            return html`
            <div class="room subz ${sel ? "sel" : ""} ${s?.lit ? "lit" : ""} ${this.editMode ? "edit" : ""}"
                 data-zone=${z.id} style="left:${p.x}px;top:${p.y}px;width:${this._size(z).w}px;height:${this._size(z).h}px;--ph:${ph.color}">
                <div class="r-head">
                    <ha-icon class="r-icon" icon=${z.icon || "mdi:sofa-outline"}></ha-icon>
                    <span class="r-name">${z.name}</span>
                    ${s?.override != null || s?.state?.test ? html`<ha-icon class="flag" icon="mdi:flask-outline"></ha-icon>` : ""}
                </div>
                <div class="r-info"><span class="ph"><ha-icon icon=${ph.icon}></ha-icon>${ph.label}</span></div>
                ${timer ? html`<div class="r-timer">${timer}</div>` : ""}
                ${this.editMode ? html`<div class="handle" data-resize=${z.id} title=${t("map.zone.resize")}><ha-icon icon="mdi:resize-bottom-right"></ha-icon></div>` : ""}
                ${this._editBtn(z, sel)}
            </div>`;
        }
        const lamps = this._zoneLights(z).map((e, i) => {
            const lp = this._lightPos(z, e, i);
            const st = this.hass?.states?.[e];
            const look = this._lightLook(st);
            const name = st?.attributes?.friendly_name ?? e;
            const kind = lampKind(z, e, this.hass);
            return html`<div class="lamp k-${kind} ${look ? "on" : ""} ${this.editMode ? "edit" : ""} ${this.focusLamp === e ? "focus" : ""}" data-light=${e} data-lzone=${z.id}
                title=${look ? t("map.lamp.title_on", { name, kind: LAMP_KINDS[kind]?.label ?? "", brightness: Math.round(look.b * 100) }) : t("map.lamp.title_off", { name, kind: LAMP_KINDS[kind]?.label ?? "" })}
                style="left:${lp.x}px;top:${lp.y}px;${look ? `--lc:rgb(${look.rgb.join(",")});--lb:${(0.25 + 0.75 * look.b).toFixed(2)}` : ""}">
                <ha-icon icon=${LAMP_KINDS[kind]?.icon ?? "mdi:lightbulb"}></ha-icon></div>`;
        });
        if (this._walls) {
            return html`
            <div class="room wall ${sel ? "sel" : ""} ${s?.lit ? "lit" : ""} ${s?.prepared ? "prep" : ""} ${this.editMode ? "edit" : ""}"
                 data-zone=${z.id} style="left:${p.x}px;top:${p.y}px;width:${this._size(z).w}px;height:${this._size(z).h}px;--ph:${ph.color}">
                <div class="w-label">
                    <span class="w-name">${z.name}</span>
                    <span class="w-ph"><ha-icon icon=${ph.icon}></ha-icon>${ph.label}${persons ? html` · <ha-icon icon=${persons > 1 ? "mdi:account-multiple" : "mdi:account"}></ha-icon>${persons}` : ""}</span>
                    <span class="w-timer">${timer || ""}</span>
                </div>
                ${s?.override != null || s?.state?.test ? html`<ha-icon class="flag w-flag" icon="mdi:flask-outline" title=${s?.state?.test ? t("map.zone.test_active_state", { state: s.state.test }) : t("map.zone.test_active")}></ha-icon>` : ""}
                ${lamps}
                ${this.editMode ? html`<div class="handle" data-resize=${z.id} title=${t("map.zone.resize")}><ha-icon icon="mdi:resize-bottom-right"></ha-icon></div>` : ""}
                ${this._editBtn(z, sel)}
            </div>`;
        }
        return html`
            <div class="room ${sel ? "sel" : ""} ${s?.lit ? "lit" : ""} ${s?.prepared ? "prep" : ""} ${this.editMode ? "edit" : ""}"
                 data-zone=${z.id} style="left:${p.x}px;top:${p.y}px;width:${this._size(z).w}px;height:${this._size(z).h}px;--ph:${ph.color}">
                ${lamps}
                <div class="bar"></div>
                <div class="r-head">
                    <ha-icon class="r-icon" icon=${z.icon || "mdi:texture-box"}></ha-icon>
                    <span class="r-name">${z.name}</span>
                    ${s?.override != null || s?.state?.test ? html`<ha-icon class="flag" icon="mdi:flask-outline" title=${s?.state?.test ? t("map.zone.test_active_state", { state: s.state.test }) : t("map.zone.test_active")}></ha-icon>` : ""}
                </div>
                <div class="r-info">
                    <span class="ph"><ha-icon icon=${ph.icon}></ha-icon>${ph.label}</span>
                    ${persons ? html`<span class="persons"><ha-icon icon=${persons > 1 ? "mdi:account-multiple" : "mdi:account"}></ha-icon>${persons}</span>` : ""}
                </div>
                <div class="r-timer">${timer || (s?.phase === "gesperrt" ? this._whyShort(s) : "")}</div>
                ${this.editMode ? html`<div class="handle" data-resize=${z.id} title=${t("map.zone.resize")}><ha-icon icon="mdi:resize-bottom-right"></ha-icon></div>` : ""}
                ${this._editBtn(z, sel)}
            </div>`;
    }

    render() {
        const fp = this.settings?.floorplan ?? {};
        const pl = this._planGeom();
        const planMode = this._planEdit && this.editMode;
        const showPlan = !!this.floorplanUrl && fp.show !== false;
        this._walls = !showPlan;
        const planReady = showPlan && this._imgSize?.url === this.floorplanUrl;
        return html`
            <div class="viewport ${this.editMode ? "editing" : ""}"
                 @pointerdown=${this._onDown} @pointermove=${this._onMove}
                 @pointerup=${this._onUp} @pointercancel=${this._onUp}>
                <div class="canvas" style="transform: translate(${this._pan.x}px, ${this._pan.y}px) scale(${this._scale}); --ls: ${Math.max(1, Math.min(4, 1.3 / (this._scale || 1))).toFixed(2)};">
                    ${planReady ? html`<img class="plan ${this._planEdit && this.editMode ? "pe" : ""}" src=${this.floorplanUrl} draggable="false"
                        width=${this._imgSize.w} height=${this._imgSize.h}
                        style="opacity:${this._planOpacity ?? fp.opacity ?? 0.6};left:${pl.x}px;top:${pl.y}px;width:${this._imgSize.w * pl.scale}px;height:${this._imgSize.h * pl.scale}px">` : showPlan ? "" : !(this.zones?.length) ? html`
                        <div class="banner"></div>` : ""}
                    ${this._renderLinks()}
                    ${[...(this.zones ?? [])].sort((a, b) => this._layer(a) - this._layer(b)).map((z) => this._renderZone(z))}
                    ${this._renderRadarLayer()}
                </div>
                ${!(this.zones?.length) ? html`
                    <div class="empty">
                        <ha-icon icon="mdi:floor-plan"></ha-icon>
                        <p>${t("map.empty.no_zones")}<br>${t("map.empty.add_zone")}<br>
                        ${t("map.empty.floorplan_hint")}</p>
                    </div>` : ""}
                <div class="toolbar no-drag">
                    <button class="tb ${this.editMode ? "on" : ""}" title=${t("map.toolbar.move_cards")}
                            @click=${() => fire(this, "sbl-toggle-edit")}>
                        <ha-icon icon=${this.editMode ? "mdi:check" : "mdi:cursor-move"}></ha-icon>
                    </button>
                    ${this.editMode ? html`
                    <button class="tb ${planMode ? "on" : ""}" title=${t("map.toolbar.adjust_plan")}
                            @click=${() => { this._planEdit = !this._planEdit; this._plan = null; }}>
                        <ha-icon icon="mdi:floor-plan"></ha-icon>
                    </button>` : ""}
                    <button class="tb" title=${t("map.toolbar.fit")} @click=${() => this._fit()}>
                        <ha-icon icon="mdi:fit-to-screen-outline"></ha-icon>
                    </button>
                </div>
                ${!planMode ? this._radarBar() : ""}
                ${planMode ? html`
                    <div class="plan-bar no-drag">
                        ${showPlan ? html`
                        <span>${t("map.plan.drag_hint")}</span>
                        <div class="pb-row">
                            <button @click=${() => this._setPlanScale(pl.scale / 1.05)}>−</button>
                            <input type="range" min="0.2" max="3" step="0.01" .value=${String(pl.scale)}
                                   @input=${(e) => this._setPlanScale(Number(e.target.value))}>
                            <button @click=${() => this._setPlanScale(pl.scale * 1.05)}>+</button>
                            <b>${Math.round(pl.scale * 100)} %</b>
                        </div>` : html`<span>${fp.file ? t("map.plan.hidden") : t("map.plan.none")}</span>`}
                        <div class="pb-row">
                            <label class="pb-btn" title=${t("map.plan.upload_title")}>
                                <ha-icon icon="mdi:upload"></ha-icon>
                                ${this._uploading ? t("map.plan.uploading") : fp.file ? t("map.plan.replace") : t("map.plan.upload")}
                                <input type="file" accept="image/png,image/jpeg,image/webp" hidden @change=${this._uploadPlan}>
                            </label>
                            ${fp.file ? html`
                            <button class="pb-btn ${fp.show !== false ? "on" : ""}" title=${t("map.plan.show_title")}
                                    @click=${() => this._savePlanOpt({ show: fp.show === false })}>
                                <ha-icon icon=${fp.show !== false ? "mdi:eye-outline" : "mdi:eye-off-outline"}></ha-icon>
                                ${fp.show !== false ? t("map.plan.shown") : t("map.plan.hidden_short")}
                            </button>` : ""}
                        </div>
                        ${showPlan ? html`
                        <div class="pb-row" title=${t("map.plan.opacity_title")}>
                            <ha-icon icon="mdi:circle-opacity"></ha-icon>
                            <input type="range" min="0.1" max="1" step="0.05" .value=${String(this._planOpacity ?? fp.opacity ?? 0.6)}
                                   @input=${(e) => { this._planOpacity = Number(e.target.value); }}
                                   @change=${(e) => this._savePlanOpt({ opacity: Number(e.target.value) })}>
                            <b>${Math.round((this._planOpacity ?? fp.opacity ?? 0.6) * 100)} %</b>
                        </div>` : ""}
                    </div>`
                : this.editMode && !this._radarSel ? html`<div class="edit-hint no-drag">${t("map.edit.hint")}</div>` : ""}
            </div>`;
    }

    static styles = [shared, radarCss, css`
        .radars { position: absolute; left: 0; top: 0; pointer-events: none; overflow: visible; z-index: 3; }
        .rlayer.dots .rorigin { display: none; }
        .rlayer .rdot { stroke-width: 2.5; }
        .calpts circle { fill: #ffeb3b; stroke: #000; stroke-width: 1.5; }
        .calpts text { font: bold 11px sans-serif; text-anchor: middle; fill: #000; }
        .radar-bar .cal-live.ok { color: #8bc34a; }
        .radar-bar .cal-live.bad, .radar-bar .cal-msg { color: var(--sbl-warn-text); }
        .radar-bar .pb-btn[disabled] { opacity: .4; }
        .radar-bar .muted { font-size: 11px; opacity: .75; }
        :host { display: block; width: 100%; height: 100%; }
        .viewport { position: relative; width: 100%; height: 100%; overflow: hidden; touch-action: none; user-select: none;
                    -webkit-user-select: none; background-color: var(--sbl-map); cursor: grab; isolation: isolate; z-index: 0;
                    background-image: radial-gradient(circle, var(--sbl-raised) 1px, transparent 1px); background-size: 28px 28px; }
        .viewport.editing { background-color: var(--sbl-map-edit); }
        .canvas { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
        .plan { position: absolute; left: 0; top: 0; pointer-events: none; max-width: none; }
        .plan.pe { outline: 2px dashed var(--sbl-accent); outline-offset: 4px; }
        .plan-bar { position: absolute; top: 10px; left: 12px; right: 12px; margin: 0 auto; width: fit-content; box-sizing: border-box; z-index: 10; background: var(--sbl-glass);
                    border: 1px solid var(--sbl-accent); border-radius: 14px; padding: 8px 12px; display: flex; flex-direction: column;
                    gap: 6px; align-items: center; color: var(--sbl-text); font-size: 13px; max-width: calc(100% - 24px); text-align: center; }
        .pb-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: center; }
        .pb-btn { display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 12px; border-radius: 10px;
                  border: 1px solid var(--sbl-faint); background: var(--sbl-card); color: var(--sbl-text); font-size: 13px; cursor: pointer; }
        .pb-btn.on { border-color: var(--sbl-accent); color: var(--sbl-accent); }
        .pb-btn ha-icon, .pb-row > ha-icon { --mdc-icon-size: 18px; }
        .pb-row input { width: 180px; max-width: 42vw; }
        .pb-row button:not(.pb-btn) { width: 36px; height: 36px; border-radius: 10px; border: 1px solid var(--sbl-line); background: var(--sbl-card);
                         color: #fff; font-size: 20px; cursor: pointer; }
        .pb-row b { min-width: 48px; text-align: right; }
        .banner { position: absolute; left: 0; top: -240px; width: 650px; height: 235px; opacity: .35; pointer-events: none;
                  background: url("${unsafeCSS(BANNER_URL)}") left center / contain no-repeat; }
        .links { position: absolute; left: 0; top: 0; pointer-events: none; overflow: visible; }
        .link { stroke: #4a6a8a; stroke-width: 2; stroke-dasharray: 6 6; }
        .lamp-link { stroke: #ffd54f; stroke-width: 1.5; stroke-dasharray: 3 5; opacity: .8; }
        .room.subz { background: rgba(120,120,160,.12); border: 2px dashed var(--ph); border-radius: 8px; box-shadow: none;
                     padding: 4px 8px; z-index: 1; }
        .room.subz.lit { background: rgba(255,213,79,.18); box-shadow: inset 0 0 24px rgba(255,213,79,.35); }
        .room.subz .r-name { font-size: 12px; }
        .link.active { stroke: #42a5f5; stroke-width: 3; stroke-dasharray: none; }

        .room { position: absolute; background: var(--sbl-room); border: 2px solid var(--ph); border-radius: 10px;
                padding: 6px 10px 6px 12px; overflow: hidden; box-shadow: 0 4px 14px rgba(0,0,0,.35); cursor: pointer;
                transition: border-color .3s, box-shadow .3s, background .4s; backdrop-filter: none; }
        .room .r-head, .room .r-info, .room .r-timer { position: relative; z-index: 1; width: fit-content; max-width: 100%;
                background: var(--sbl-glass); border-radius: 6px; padding: 1px 6px; }
        .room .r-info { gap: 8px; }
        .handle { position: absolute; right: 0; bottom: 0; width: 34px; height: 34px; display: flex; align-items: center;
                  justify-content: center; background: var(--sbl-accent); color: #000; border-radius: 10px 0 8px 0; cursor: nwse-resize; z-index: 2; }
        .handle ha-icon { --mdc-icon-size: 20px; }
        .editbtn { position: absolute; right: 6px; top: 6px; z-index: 3; width: 38px; height: 38px; border-radius: 50%;
                   border: none; background: var(--sbl-accent); color: #000; display: flex; align-items: center;
                   justify-content: center; cursor: pointer; box-shadow: 0 2px 8px rgba(0,0,0,.5); }
        .editbtn ha-icon { --mdc-icon-size: 20px; }
        .door .editbtn { right: -18px; top: -18px; width: 30px; height: 30px; }
        .room .bar { position: absolute; left: 0; top: 0; bottom: 0; width: 5px; background: var(--ph); }
        .room.lit { box-shadow: 0 0 30px rgba(255, 213, 79, .6), inset 0 0 40px rgba(255, 213, 79, .35); background: rgba(255, 213, 79, .28); }
        .room.prep { box-shadow: 0 0 16px rgba(66,165,245,.5); background: rgba(66,165,245,.18); }
        .room.sel { outline: 3px solid #fff; outline-offset: 2px; }
        .room.wall { border: ${WALL}px solid var(--sbl-wall); border-radius: 0; background: var(--sbl-card); padding: 0;
                     box-shadow: inset 0 0 0 2px var(--ph); }
        .room.wall.lit { background: rgba(255, 213, 79, .26); box-shadow: inset 0 0 0 2px var(--ph), inset 0 0 60px rgba(255, 213, 79, .45); }
        .room.wall.prep { background: rgba(66,165,245,.18); }
        .room.wall.edit { border-style: solid; outline: 1px dashed var(--sbl-accent); outline-offset: -12px; }
        .room.wall.sel { outline: 3px solid #fff; outline-offset: 2px; }
        .w-label { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
                   gap: 4px; pointer-events: none; text-align: center; padding: 6px; }
        .w-name { font-size: 20px; font-weight: 600; color: var(--sbl-text); }
        .w-ph { display: inline-flex; align-items: center; gap: 3px; font-size: 12px; color: var(--sbl-text2); }
        .w-ph ha-icon { --mdc-icon-size: 14px; }
        .w-timer { font-size: 12px; color: var(--sbl-warn-text); min-height: 14px; font-variant-numeric: tabular-nums; }
        .w-flag { position: absolute; top: 6px; right: 8px; }
        /* --ls hält die Symbole auch herausgezoomt (Handy) groß genug zum Antippen */
        .lamp { position: absolute; width: 28px; height: 28px; transform: translate(-50%, -50%) scale(var(--ls, 1)); border-radius: 50%;
                background: var(--sbl-header); border: 1px solid var(--sbl-faint); color: var(--sbl-muted); display: flex; align-items: center;
                justify-content: center; z-index: 2; transition: background .4s, box-shadow .4s; }
        .lamp ha-icon { --mdc-icon-size: 16px; pointer-events: none; }
        .lamp::after { content: ""; position: absolute; inset: -8px; border-radius: 50%; }
        .viewport:not(.editing) .lamp { cursor: pointer; }
        .lamp.focus { outline: 2px solid #fff; outline-offset: 3px; }
        .lamp.k-ceiling, .lamp.k-pendant { width: 34px; height: 34px; }
        .lamp.k-ceiling ha-icon, .lamp.k-pendant ha-icon { --mdc-icon-size: 20px; }
        .lamp.k-ambient, .lamp.k-spot { width: 24px; height: 24px; }
        .lamp.k-ambient ha-icon, .lamp.k-spot ha-icon { --mdc-icon-size: 14px; }
        .lamp.k-strip { width: 56px; height: 16px; border-radius: 8px; }
        .lamp.k-strip ha-icon { --mdc-icon-size: 13px; }
        .lamp.on { background: var(--lc); color: rgba(0,0,0,.65); border-color: rgba(255,255,255,.8);
                   box-shadow: 0 0 calc(6px + 26px * var(--lb)) calc(2px + 10px * var(--lb)) var(--lc); }
        .lamp.edit { cursor: move; outline: 1px dashed var(--sbl-accent); outline-offset: 2px; }
        .room.edit { cursor: move; border-style: dashed; }
        .r-head { display: flex; align-items: center; gap: 6px; }
        .r-icon { --mdc-icon-size: 18px; color: var(--sbl-text2); }
        .room.lit .r-icon { color: var(--sbl-lamp-text); }
        .r-name { font-weight: 600; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: 1; }
        .flag { --mdc-icon-size: 16px; color: var(--sbl-test-text); }
        .r-info { display: flex; justify-content: space-between; align-items: center; margin-top: 6px; font-size: 12px; color: var(--sbl-text2); }
        .r-info ha-icon { --mdc-icon-size: 15px; margin-right: 3px; }
        .ph, .persons { display: inline-flex; align-items: center; }
        .persons { background: var(--sbl-raised); border-radius: 999px; padding: 1px 7px 1px 4px; }
        .r-timer { font-size: 12px; color: var(--sbl-warn-text); margin-top: 3px; height: 15px; font-variant-numeric: tabular-nums; }

        .door { position: absolute; width: ${DOOR}px; height: ${DOOR}px; border-radius: 50%; border: 3px solid var(--ph);
                background: var(--sbl-glass); display: flex; align-items: center; justify-content: center;
                box-shadow: 0 3px 10px rgba(0,0,0,.5); cursor: pointer; }
        .door.occ { background: rgba(21,101,192,.85); }
        .door.sel { outline: 3px solid #fff; outline-offset: 2px; }
        .door ha-icon { --mdc-icon-size: 26px; color: var(--sbl-text); }
        .door-name { position: absolute; top: 100%; margin-top: 3px; font-size: 11px; white-space: nowrap; color: var(--sbl-text2);
                     background: rgba(0,0,0,.55); padding: 1px 6px; border-radius: 6px; }
        .door-timer { position: absolute; bottom: 100%; margin-bottom: 3px; font-size: 11px; color: var(--sbl-info-text); white-space: nowrap; }

        .toolbar { position: absolute; left: 12px; bottom: 16px; display: flex; flex-direction: column; gap: 8px; z-index: 10; }
        .tb { width: 48px; height: 48px; border-radius: 12px; border: 1px solid var(--sbl-line); background: var(--sbl-glass);
              color: var(--sbl-text2); cursor: pointer; display: flex; align-items: center; justify-content: center; }
        .tb.on { background: var(--sbl-accent); color: #000; border-color: var(--sbl-accent); }
        .edit-hint { position: absolute; top: 10px; left: 12px; right: 12px; margin: 0 auto; width: fit-content; text-align: center;
                     background: rgba(0,200,83,.9); color: #000; padding: 6px 12px; border-radius: 16px; font-size: 13px; font-weight: 600; z-index: 10; }
        .empty { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
                 color: var(--sbl-faint); text-align: center; pointer-events: none; padding: 20px; }
        .empty ha-icon { --mdc-icon-size: 56px; }
        .empty p { line-height: 1.6; }
    `];
}

if (!customElements.get("sbl-map")) customElements.define("sbl-map", SblMap);
