// SbL – Live-Panel einer Zone: zeigt in Echtzeit, was die Zone gerade prüft und warum,
// erlaubt Tests (Präsenz simulieren, Ticket, Licht an, Reset) und schnelles Nachstellen der Zeiten.
import { LitElement, html, css, shared, phaseInfo, fmtMs, remaining, entityName, fire,
         LAMP_KINDS, zoneLights, zoneArea, lampKind, lightLook, cfgRgb,
         homeLights, foreignLights, lightsByArea, lampArea, kelvinRgb, t, tm, locale, errText,
         svg, radarOf, radarRead, radarTrail, radarSvg, radarCss, RADAR_RANGE, TARGET_RGB } from "../lib.js";

const LEVEL_ICON = {
    on: "mdi:lightbulb-on", off: "mdi:lightbulb-off-outline", prep: "mdi:lightbulb-on-30",
    ticket: "mdi:ticket-outline", test: "mdi:flask-outline", warn: "mdi:alert-outline", info: "mdi:information-outline",
};

class SblZonePanel extends LitElement {
    static properties = {
        hass: { attribute: false },
        tick: { type: Number },
        narrow: { type: Boolean },
        lamp: { type: String },
        favorites: { attribute: false },
        zone: { type: Object },
        zones: { type: Array },
        status: { type: Object },
        states: { type: Array },
        clockOffset: { type: Number },
        isAdmin: { type: Boolean },
        fallback: { type: String },
        allStatus: { attribute: false },
        profiles: { attribute: false },   // [{id, name, entity, state}] aus den Einstellungen
        activeProfile: { type: String },  // gerade aktives Profil ("" = normal)
        _prof: { state: true },
        sheetTop: { type: Number },       // Handy: Oberkante des Fensters in % (0 = ganzer Bildschirm)           // im Szene-Tab gewähltes Profil (null = das aktive) // Live-Status aller Zonen (für „in Szene übernehmen“ anderer Räume)     // allgemeiner Fallback-Zustand (Einstellungen), Standard idle
        logEvent: { type: Object },
        _log: { state: true },
        _now: { state: true },
        _tab: { state: true },
        _busy: { state: true },
        _selState: { state: true },
        _editing: { state: true },
        _help: { state: true },
    };

    constructor() {
        super();
        this._log = [];
        this._tab = "live";
        this._help = new Set();     // offene ?-Erklärungen im Tab Einstellen
        this._now = Date.now();
        this._rtrail = new Map();   // Spuren der Radar-Ziele (nur Anzeige)
    }

    connectedCallback() {
        super.connectedCallback();
        this._timer = setInterval(() => { this._now = Date.now(); }, 250);
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        clearInterval(this._timer);
    }

    updated(changed) {
        if (changed.has("zone") && this.zone?.id !== this._loadedFor) this._loadLog();
        if (changed.has("logEvent") && this.logEvent?.zone_id === this.zone?.id) {
            this._log = [...this._log.slice(-79), this.logEvent];
        }
    }

    async _loadLog() {
        this._loadedFor = this.zone?.id;
        if (!this.zone) return;
        try {
            const res = await this.hass.callWS({ type: "sbl/get_log", zone_id: this.zone.id });
            this._log = res.log ?? [];
        } catch (_) { this._log = []; }
    }

    async _action(action, extra = {}) {
        this._busy = action;
        try {
            await this.hass.callWS({ type: "sbl/zone_action", zone_id: this.zone.id, action, ...extra });
        } catch (e) {
            alert(t("panel.error.action", { error: errText(e) }));
        }
        this._busy = null;
    }

    // Lampen ausschalten wie per Hand: SbL pausiert die Räume dann (bis sie leer sind)
    async _lightsOff(list) {
        if (!list.length) return;
        try {
            await this.hass.callService("light", "turn_off", { entity_id: list });
        } catch (e) { alert(errText(e)); }
    }

    // Griff zum Hoch-/Runterziehen (Handy). Ziehen: live, beim Loslassen rastet die nächste Stufe ein; Tippen: nächste Stufe
    _renderGrab() {
        if (!this.narrow) return "";
        const move = (ev, final) => {
            const host = this.getBoundingClientRect();
            const pct = Math.max(0, Math.min(80, ((ev.clientY - host.top) / (host.height || 1)) * 100));
            fire(this, "sbl-sheet", { pct, final });
        };
        return html`
            <div class="grab"
                @pointerdown=${(ev) => { ev.currentTarget.setPointerCapture(ev.pointerId); this._grab = { y: ev.clientY, moved: false }; }}
                @pointermove=${(ev) => {
                    if (!this._grab) return;
                    if (Math.abs(ev.clientY - this._grab.y) > 6) this._grab.moved = true;
                    if (this._grab.moved) move(ev, false);
                }}
                @pointerup=${(ev) => {
                    const g = this._grab; this._grab = null;
                    if (!g) return;
                    if (g.moved) move(ev, true); else fire(this, "sbl-sheet", { cycle: true });
                }}
                @pointercancel=${() => { this._grab = null; fire(this, "sbl-sheet", { pct: this.sheetTop ?? 32, final: true }); }}
                title=${t("panel.sheet.grab")}><span></span></div>`;
    }

    // Schnell übernehmen: aktuellen Zustand der Lampe in die laufende Szene einer Zone –
    // eigene Zone und jede Zone, in der gerade jemand ist oder Licht brennt (z. B. Lampe strahlt ins Schlafzimmer)
    _renderSaveTargets(e, st) {
        if (!this.isAdmin || this._editing || !st || st.state === "unavailable") return "";
        const on = st.state === "on";
        const all = this.allStatus ?? {};
        const own = this.zone;
        const others = (this.zones ?? []).filter((z) => z.id !== own?.id && z.type !== "transfer" && z.enabled !== false
            && (all[z.id]?.occupied || all[z.id]?.lit));
        // belegte Räume zuerst (dort bist du gerade); fremde Zonen nur, wenn die Lampe an ist
        others.sort((a, b) => (all[b.id]?.occupied ? 1 : 0) - (all[a.id]?.occupied ? 1 : 0));
        const targets = [...(on ? others : []), own].filter(Boolean);
        return html`${targets.map((z, i) => {
            const zs = z.id === own?.id ? this.status : all[z.id];
            const sid = zs?.state?.used ?? zs?.state?.active;
            if (!sid) return "";
            const name = (this.states ?? []).find((x) => x.id === sid)?.label ?? sid;
            if (this._merged(z, this.activeProfile || "")[sid]?.blocked) return html`<div class="hint">${t("panel.lamp.scene_blocked", { name })}</div>`;
            const done = this._savedLamp === `${e}|${z.id}`;
            const ap = (this.profiles ?? []).find((x) => x.id === this.activeProfile);
            const zlabel = ap ? `${z.name}, ${ap.name}` : z.name;
            return html`
            <button class="btn ${done ? "" : i === 0 ? "primary" : ""} save-scene" @click=${() => this._saveLampToScene(e, sid, z)}>
                <ha-icon icon=${done ? "mdi:check" : "mdi:content-save-outline"}></ha-icon>
                ${done ? t("panel.lamp.saved_to_scene", { name, zone: zlabel }) : t("panel.lamp.save_to_scene", { name, zone: zlabel })}</button>`;
        })}`;
    }

    // Zustand auf eigene Lampen oder „wie Szene X“ stellen
    async _setSource(sid, v, sel) {
        const z = this.zone;
        const r = this._resolve(z, sid);
        const cur = this._own(z)[sid] ?? { blocked: false, transition: r.cfg?.transition ?? 1, fallback: "", lights: r.cfg?.lights ?? {} };
        const ownOn = Object.values(cur.lights ?? {}).some((c) => c.active !== false);
        let next;
        if (v) {
            if (ownOn && !confirm(t("panel.light.source_confirm"))) { this.requestUpdate(); if (sel) sel.value = ""; return; }
            next = { ...cur, fallback: v, lights: {} };
        } else {
            // eigene Szene: mit den bisher genutzten Lampen anfangen, dann anpassen
            next = { ...cur, fallback: "", lights: { ...r.lights } };
        }
        await this._put(z, sid, next);
    }

    async _saveLampToScene(e, sid, z = this.zone, p = this.activeProfile || "") {
        const cfg = this._capture(this.hass?.states?.[e]);
        const r = this._resolve(z, sid, p);
        const cur = this._own(z, p)[sid] ?? { blocked: false, transition: r.cfg?.transition ?? 1 };
        // Szene nutzt eine andere (→ / allgemeiner Fallback) → deren Lampen mitnehmen, sonst fehlen sie danach
        const base = r.lights;
        const lights = { ...base, [e]: cfg };
        await this._put(z, sid, { ...cur, fallback: "", lights }, p);
        this._savedLamp = `${e}|${z.id}`;
        this.requestUpdate();
        clearTimeout(this._savedT);
        this._savedT = setTimeout(() => { this._savedLamp = null; this.requestUpdate(); }, 3000);
    }

    async _patch(data, zoneId = this.zone.id) {
        try {
            await this.hass.callWS({ type: "sbl/update_zone", zone_id: zoneId, data });
        } catch (e) {
            alert(t("panel.error.save", { error: errText(e) }));
        }
    }

    // ── Bausteine ────────────────────────────────────────────────────────────

    _row(state, icon, label, value, extra = "") {
        // state: ok | fail | wait | off | info
        return html`
            <div class="step ${state}">
                <div class="dot"></div>
                <ha-icon icon=${icon}></ha-icon>
                <div class="step-body">
                    <div class="step-label">${label}</div>
                    <div class="step-value">${value}</div>
                    ${extra}
                </div>
            </div>`;
    }

    _bar(timer) {
        if (!timer) return "";
        const rest = remaining(timer, this.clockOffset ?? 0);
        const pct = timer.total_ms ? Math.min(100, 100 * rest / timer.total_ms) : 0;
        return html`<div class="bar"><div style="width:${pct}%"></div></div>`;
    }

    // ── Reiter „Licht“: jede Lampe, direkt steuern, und was sie in welchem Zustand tut ──

    _hex(rgb) { return "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join(""); }
    _rgb(hex) { return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); }
    _canColor(st) { return (st?.attributes?.supported_color_modes ?? []).some((m) => ["rgb", "rgbw", "rgbww", "xy", "hs"].includes(m)); }
    _canDim(st) { return (st?.attributes?.supported_color_modes ?? []).some((m) => m !== "onoff"); }

    _capture(st) {
        const a = st?.attributes ?? {};
        if (!st || st.state !== "on") return { active: false };
        const c = { active: true };
        if (a.brightness != null) c.brightness = Math.max(1, Math.round(a.brightness / 2.55));
        if (a.color_mode === "color_temp" && a.color_temp_kelvin) c.color_temp_kelvin = a.color_temp_kelvin;
        else if (a.rgb_color) c.rgb_color = a.rgb_color;
        return c;
    }

    async _setLampCfg(sid, entity, cfg) {
        const z = this.zone;
        const cur = this._own(z)[sid] ?? { blocked: false, transition: 1, fallback: "", lights: this._resolve(z, sid).lights };
        const lights = { ...(cur.lights ?? {}) };
        if (cfg === null) delete lights[entity];
        else lights[entity] = cfg;
        await this._put(z, sid, { ...cur, lights });
    }

    willUpdate(changed) {
        if (changed.has("zone") && changed.get("zone")?.id !== this.zone?.id) {
            this._editing = null; this._selState = null; this._open = new Set();
        }
    }

    _renderLight() {
        const z = this.zone;
        const zones = this.zones ?? [];
        const home = homeLights(z, zones, this.hass);
        const foreign = [...new Set([...foreignLights(z, zones, this.hass), ...(this._extra ?? [])])].filter((e) => !home.includes(e));
        const list = [...home, ...foreign];
        const isSub = z.type === "sub";
        const parent = isSub ? zones.find((p) => p.id === z.parent) : null;
        const used = this.status?.state?.used;
        const states = this.states ?? [];
        const sel = this._selState ?? used ?? states[0]?.id;
        const zs = this._merged(z)[sel];
        const blocked = !!zs?.blocked;
        const P = this._p;
        const profs = this.profiles ?? [];
        const pName = profs.find((x) => x.id === P)?.name ?? P;
        const hasProfScene = !!(P && z.profiles?.[P]?.states?.[sel]);
        const editing = this._editing === sel;
        const test = this.status?.state?.test;
        const tt = this.status?.timers?.state_test;
        return html`
            ${test ? html`
            <div class="testbar">
                <ha-icon icon="mdi:flask-outline"></ha-icon>
                <div style="flex:1">${t("panel.light.test_active", { state: test })}
                    ${tt ? html`<div class="small">${t("panel.light.test_ends_in", { time: fmtMs(remaining(tt, this.clockOffset ?? 0)) })}</div>` : ""}</div>
                <button class="mini" @click=${() => this._action("test_state", { state: "" })}>${t("panel.light.test_stop")}</button>
            </div>` : ""}
            ${profs.length ? html`
            <div class="prof-switch">
                ${[{ id: "", name: t("panel.profile.normal") }, ...profs].map((x) => html`
                    <button class="pbtn ${x.id === P ? "on" : ""}" ?disabled=${!!this._editing}
                        @click=${() => { this._prof = x.id; }}>${x.name}${(this.activeProfile || "") === x.id ? html` <span class="now">${t("panel.light.now")}</span>` : ""}</button>`)}
            </div>` : ""}
            <h4 style="margin-top:4px">${t("panel.light.choose_state")}</h4>
            <div class="scenes">
                ${states.filter((so) => !this._editing || so.id === this._editing).map((so) => {
                    const r = this._resolve(z, so.id);
                    const s2 = r.cfg;
                    const n = Object.values(r.lights).filter((c) => c.active !== false).length;
                    const nf = Object.entries(r.lights).filter(([e, c]) => c.active !== false && !home.includes(e)).length;
                    const via = r.via ? `→ ${states.find((x) => x.id === r.via)?.label ?? r.via}` : "";
                    return html`
                    <button class="scene ${so.id === sel ? "sel" : ""}" ?disabled=${!!this._editing && this._editing !== so.id}
                            @click=${() => { this._selState = so.id; }}>
                        <span class="sc-name"><ha-icon icon=${so.icon || "mdi:circle-small"}></ha-icon>${so.label ?? so.id}</span>
                        ${so.id === used ? html`<span class="now">${t("panel.light.now")}</span>` : ""}
                        <span style="flex:1"></span>
                        <span class="muted">${s2?.blocked ? t("panel.light.blocked") : via ? (n ? `${via} · ${t("panel.light.n_on", { n })}` : via) : n ? t("panel.light.n_on", { n }) : t("panel.light.no_scene")}</span>
                        ${P && z.profiles?.[P]?.states?.[so.id] ? html`<span class="prof-tag">${pName}</span>` : ""}
                        ${nf && !s2?.blocked ? html`<span class="room-tag" title=${t("panel.light.foreign_lamps")}>${t("panel.light.foreign_count", { n: nf })}</span>` : ""}
                    </button>`;
                })}
            </div>

            ${this.isAdmin ? html`
            <div class="edit-bar ${editing ? "sticky" : ""}">
                ${blocked ? html`<span class="muted">${t("panel.light.blocked_hint", { state: sel })}</span>`
                : editing ? html`
                    <button class="btn primary" @click=${() => this._finishEdit(sel, list)}><ha-icon icon="mdi:content-save"></ha-icon>${t("panel.light.finish_save")}</button>
                    <button class="btn" @click=${() => { this._editing = null; }}>${t("panel.light.cancel")}</button>`
                : html`
                    <button class="btn" @click=${() => this._startEdit(sel, list)} ?disabled=${!list.length}>
                        <ha-icon icon="mdi:pencil"></ha-icon>${t("panel.light.edit_scene", { name: states.find((s) => s.id === sel)?.label ?? sel })}</button>
                    <button class="mini" title=${t("panel.light.preview_title")} ?disabled=${!list.length} @click=${() => this._previewScene(sel, list)}>${t("panel.light.preview")}</button>
                    ${test === sel ? "" : html`<button class="mini" title=${t("panel.light.test_state_title")}
                        @click=${() => this._action("test_state", { state: sel })}>${t("panel.light.test_state")}</button>`}`}
            </div>
            ${editing ? html`<div class="hint" style="margin-bottom:8px">${t("panel.light.edit_hint")}
                ${isSub ? t("panel.light.save_hint_sub", { room: parent?.name ?? t("panel.light.the_room") }) : t("panel.light.save_hint")}</div>` : ""}` : ""}
            ${P && this.isAdmin && !editing ? html`
            <div class="hint prof-hint">
                ${hasProfScene ? html`${t("panel.profile.has_version", { profile: pName })}
                    <button class="mini" @click=${() => confirm(t("panel.profile.delete_confirm", { profile: pName })) && this._put(z, sel, null)}>
                        ${t("panel.profile.delete_version")}</button>`
                : t("panel.profile.no_version", { profile: pName })}
            </div>` : ""}
            ${this.isAdmin && !editing && !blocked ? (() => {
                // Woher die Lampen dieses Zustands kommen: eigene Szene oder „wie Szene X“ (Fallback)
                const r = this._resolve(z, sel);
                const M = this._merged(z);
                const ownOn = Object.values(M[sel]?.lights ?? {}).some((c) => c.active !== false);
                const val = M[sel] ? (ownOn ? "" : (M[sel].fallback || "")) : (r.via || "");
                return html`
                <label class="src-row">${t("panel.light.source")}
                    <select @change=${(ev) => this._setSource(sel, ev.target.value, ev.target)}>
                        <option value="" ?selected=${val === ""}>${t("panel.light.source_own")}</option>
                        ${states.filter((x) => x.id !== sel && !M[x.id]?.blocked).map((x) => html`
                            <option value=${x.id} ?selected=${val === x.id}>${t("panel.light.source_like", { name: x.label ?? x.id })}</option>`)}
                    </select></label>
                ${val ? html`<div class="hint" style="margin-bottom:8px">${t("panel.light.source_hint", { name: states.find((x) => x.id === val)?.label ?? val })}</div>` : ""}`;
            })() : ""}
            ${isSub ? (() => {
                // Satz als Ganzes übersetzen, Raumname fett einsetzen
                const [pre, post] = t("panel.light.sub_hint", { room: "\u0000" }).split("\u0000");
                return html`<div class="hint" style="margin-bottom:8px">${pre}<b>${parent?.name ?? "?"}</b>${post ?? ""}</div>`;
            })() : ""}

            ${home.length ? home.map((e) => this._renderLampCard(z, e, zs, editing))
                : html`<div class="muted">${t("panel.light.no_lamps")}</div>`}
            ${foreign.length || editing ? html`
                <h4>${t("panel.light.foreign_lamps")}</h4>
                ${foreign.map((e) => this._renderLampCard(z, e, zs, editing, this._roomOf(e)))}
                ${editing ? this._renderAddForeign(list) : ""}` : ""}`;
    }

    _roomOf(e) {
        const a = lampArea(e, this.hass);
        return this.hass?.areas?.[a]?.name ?? t("panel.light.no_area");
    }

    _renderAddForeign(list) {
        const groups = lightsByArea(this.hass);
        return html`
            <select class="add-foreign" @change=${(ev) => {
                const v = ev.target.value; ev.target.value = "";
                if (v) { this._extra = [...(this._extra ?? []), v]; this._open = new Set([...(this._open ?? []), v]); this.requestUpdate(); }
            }}>
                <option value="">${t("panel.light.add_foreign")}</option>
                ${Object.entries(groups).sort(([a], [b]) => a.localeCompare(b)).map(([area, ents]) => html`
                    <optgroup label=${area}>
                        ${ents.filter((e) => !list.includes(e)).map((e) => html`<option value=${e}>${this.hass.states?.[e]?.attributes?.friendly_name ?? e}</option>`)}
                    </optgroup>`)}
            </select>`;
    }

    _renderLampCard(z, e, zs, editing, room = "") {
        const st = this.hass?.states?.[e];
        const look = lightLook(st);
        const kind = lampKind(z, e, this.hass);
        const color = this._canColor(st), dim = this._canDim(st);
        const ct = (st?.attributes?.supported_color_modes ?? []).includes("color_temp");
        const open = this._open?.has(e);
        const sw = (rgb, b = 1) => html`<span class="sw" style="background:rgb(${rgb.join(",")});opacity:${(0.35 + 0.65 * b).toFixed(2)}"></span>`;
        const c = this._effective(this._editing ?? this._selState ?? this.status?.state?.used ?? "idle")[e];
        const info = editing
            ? (!st ? html`<span class="warn">${t("panel.light.missing_in_ha")}</span>` : st.state === "unavailable" ? html`<span class="warn">${t("panel.light.unavailable")}</span>`
                : look ? html`${sw(look.rgb, look.b)}${t("panel.light.on_pct", { pct: Math.round(look.b * 100) })}` : t("panel.light.off"))
            : zs?.blocked ? t("panel.light.off_blocked")
            : !c || c.active === false ? t("panel.light.off")
            : html`${sw(cfgRgb(c), (c.brightness ?? 100) / 100)}${t("panel.light.on_pct", { pct: c.brightness ?? 100 })}`;
        const toggleOpen = () => {
            this._open = new Set(this._open ?? []);
            open ? this._open.delete(e) : this._open.add(e);
            this.requestUpdate();
        };
        return html`
        <div class="lcard ${look ? "on" : ""} ${editing ? "editing" : ""}">
            <div class="lamp-row">
                <button class="lamp-ic" title=${editing ? t("panel.light.toggle") : t("panel.light.toggle_now")}
                        style=${look ? `--lc:rgb(${look.rgb.join(",")})` : ""}
                        @click=${() => this.hass.callService("light", "toggle", { entity_id: e })}>
                    <ha-icon icon=${LAMP_KINDS[kind]?.icon}></ha-icon></button>
                <div class="lamp-main" @click=${toggleOpen}>
                    <div class="lamp-name">${st?.attributes?.friendly_name ?? e}${room ? html` <span class="room-tag">${room}</span>` : ""}</div>
                    <div class="lamp-vals"><span>${info}</span></div>
                </div>
                <button class="mini chev" @click=${toggleOpen}><ha-icon icon=${open ? "mdi:chevron-up" : "mdi:chevron-down"}></ha-icon></button>
            </div>
            ${open ? html`
            <div class="lamp-more">
                ${editing && st && st.state !== "unavailable" ? html`
                <div class="scene-ctl">${this._renderLampControls(e, st)}</div>` : ""}
                ${this.isAdmin ? html`
                <label class="kind-row">${t("panel.light.kind")}
                    <select class="kind" @change=${(ev) => this._setKind(e, ev.target.value)}>
                        ${Object.entries(LAMP_KINDS).map(([k, v]) => html`<option value=${k} ?selected=${k === kind}>${v.label}</option>`)}
                    </select></label>` : ""}
            </div>` : ""}
        </div>`;
    }

    // Welche Szene ein Zustand in einer Zone wirklich nutzt – wie die Engine:
    // eigener Eintrag (ggf. „→ andere Szene“), sonst der allgemeine Fallback-Zustand
    // Profil, das im Szene-Tab gerade bearbeitet wird
    get _p() {
        const p = this._prof ?? this.activeProfile ?? "";
        return (this.profiles ?? []).some((x) => x.id === p) ? p : "";
    }

    // Szenen, die beim Bearbeiten geschrieben werden (normal oder die des Profils)
    _own(zz, p = this._p) {
        return p ? (zz?.profiles?.[p]?.states ?? {}) : (zz?.states ?? {});
    }

    // Szenen, wie sie im Profil gelten: Profil-Szene, sonst die normale
    _merged(zz, p = this._p) {
        return p ? { ...(zz?.states ?? {}), ...(zz?.profiles?.[p]?.states ?? {}) } : (zz?.states ?? {});
    }

    // Eine Szene speichern (lokal + Server), im Profil unter profiles.<id>.states
    async _put(z, sid, cfg, p = this._p) {
        if (p) {
            const prof = z.profiles?.[p] ?? { states: {} };
            const st = { ...(prof.states ?? {}) };
            if (cfg === null) delete st[sid]; else st[sid] = cfg;
            z.profiles = { ...(z.profiles ?? {}), [p]: { ...prof, states: st } };
        } else {
            z.states = { ...(z.states ?? {}), [sid]: cfg };
        }
        this.requestUpdate();
        await this._patch(p ? { profiles: { [p]: { states: { [sid]: cfg } } } } : { states: { [sid]: cfg } }, z.id);
    }

    _resolve(zz, sid, p = this._p) {
        const states = this._merged(zz, p);
        let cfg = states[sid], via = "";
        if (!cfg) {
            const fb = this.fallback || "idle";
            if (!states[fb]) return { cfg: null, lights: {}, via: "" };
            cfg = states[fb]; via = fb;
        }
        let lights = cfg.lights ?? {};
        if (!Object.values(lights).some((c) => c.active !== false) && cfg.fallback) {
            lights = states[cfg.fallback]?.lights ?? {};
            via = cfg.fallback;
        }
        return { cfg, lights, via };
    }

    // Szene, wie sie im Alltag leuchten würde (Unterzone: Raum-Szene + eigene Änderungen)
    _effective(sid) {
        const z = this.zone;
        const own = (zz) => this._resolve(zz, sid).lights;
        if (z.type !== "sub") return { ...own(z) };
        const parent = (this.zones ?? []).find((p) => p.id === z.parent);
        return { ...own(parent), ...own(z) };
    }

    async _startEdit(sid, list) {
        this._editing = sid;
        this._extra = [];
        await this._previewScene(sid, list);
    }

    _same(a, b) {
        const on = (c) => c && c.active !== false;
        if (!on(a) && !on(b)) return true;
        if (on(a) !== on(b)) return false;
        if (Math.abs((a.brightness ?? 100) - (b.brightness ?? 100)) > 3) return false;
        const ra = cfgRgb(a), rb = cfgRgb(b);
        return Math.hypot(ra[0] - rb[0], ra[1] - rb[1], ra[2] - rb[2]) < 25;
    }

    async _finishEdit(sid, list) {
        const z = this.zone;
        let lights = {};
        for (const e of list) lights[e] = this._capture(this.hass?.states?.[e]);
        if (z.type === "sub") {
            // nur speichern, was anders ist als im Raum
            const parent = (this.zones ?? []).find((p) => p.id === z.parent);
            const base = this._resolve(parent, sid).lights;
            lights = Object.fromEntries(Object.entries(lights).filter(([e, c]) => !this._same(c, base[e])));
        } else {
            // fremde Lampen, die aus sind, nicht festhalten (sonst steuert der Raum sie unnötig)
            const home = homeLights(z, this.zones ?? [], this.hass);
            lights = Object.fromEntries(Object.entries(lights).filter(([e, c]) => home.includes(e) || c.active !== false));
        }
        const cur = this._own(z)[sid] ?? { blocked: false, transition: this._resolve(z, sid).cfg?.transition ?? 1 };
        this._editing = null;
        this._extra = [];
        await this._put(z, sid, { ...cur, fallback: "", lights });
    }

    async _previewScene(sid, list) {
        const eff = this._effective(sid);
        const on = Object.fromEntries(Object.entries(eff).filter(([, c]) => c.active !== false));
        const home = homeLights(this.zone, this.zones ?? [], this.hass);
        const off = home.filter((e) => !on[e]);
        if (off.length) await this.hass.callService("light", "turn_off", { entity_id: off });
        if (Object.keys(on).length) await this.hass.callWS({ type: "sbl/preview_lights", lights: on });
    }

    async _setKind(entity, kind) {
        const z = this.zone;
        const all = zoneLights(z, this.hass);
        const size = z.dashboard?.size ?? { w: 168, h: 84 };
        const old = z.dashboard?.lights?.[entity] ?? {};
        const pos = old.x != null ? { x: old.x, y: old.y } : { x: 22 + all.indexOf(entity) * 36, y: size.h - 26 };
        const lights = { ...(z.dashboard?.lights ?? {}), [entity]: { ...pos, kind } };
        z.dashboard = { ...(z.dashboard ?? {}), lights };
        this.requestUpdate();
        try {
            await this.hass.callWS({ type: "sbl/update_zone", zone_id: z.id, data: { dashboard: { lights } } });
        } catch (err) { console.warn("SbL: Lampen-Art speichern fehlgeschlagen", err); }
    }

    // Radar-Bild (LD2450): Sichtbereich, Zonen, Personen-Punkte mit Spur – Sicht vom Sensor aus
    _radar() {
        const z = this.zone;
        const key = `${z?.id}|${(z?.sensors ?? []).map((x) => x.entity).join(",")}`;
        if (this._rkey !== key || this._rents !== this.hass?.entities) {
            this._rkey = key; this._rents = this.hass?.entities;
            this._rinfo = radarOf(z, this.hass);
            this._rtrail = new Map();
        }
        return this._rinfo;
    }

    _renderRadar() {
        const r = this._radar();
        if (!r) return "";
        const read = radarRead(r, this.hass);
        radarTrail(this._rtrail, read);
        const mirror = !!this.zone?.dashboard?.radar?.mirror;
        const R = RADAR_RANGE, W = R * 0.9;
        const m = (v) => (v / 1000).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
        return html`
            <div class="radar">
                <div class="radar-head"><ha-icon icon="mdi:radar"></ha-icon>${t("panel.radar.title")}
                    <span class="muted">${read.targets.length ? t("panel.radar.targets", { n: read.targets.length }) : t("panel.radar.nobody")}</span></div>
                <svg class="radar-svg" viewBox="${-W} -300 ${2 * W} ${R + 600}" preserveAspectRatio="xMidYMin meet">
                    <g transform=${mirror ? "scale(-1,1)" : ""}>${radarSvg(read, this._rtrail, { grid: true, dot: 150 })}</g>
                    ${svg`<text class="rlabel" x="0" y="-80" text-anchor="middle">${t("panel.radar.sensor")}</text>`}
                </svg>
                ${read.targets.length ? html`<div class="radar-legend">${read.targets.map((p) => html`
                    <span><i style="background:rgb(${TARGET_RGB[p.i % 3]})"></i>${t("panel.radar.target_pos", { n: p.i + 1, x: m(mirror ? -p.x : p.x), y: m(p.y) })}</span>`)}</div>` : ""}
                ${this.isAdmin ? html`<button class="btn radar-cfg" @click=${() => fire(this, "sbl-radar-config", { zoneId: this.zone.id })}>
                    <ha-icon icon="mdi:crosshairs-gps"></ha-icon>${Array.isArray(this.zone?.dashboard?.radar?.affine) ? t("panel.radar.config") : t("panel.radar.calibrate")}</button>` : ""}
            </div>`;
    }

    _renderLive() {
        const s = this.status ?? {};
        const z = this.zone;
        const tmr = s.timers ?? {};
        const off = this.clockOffset ?? 0;
        const sensors = s.sensors ?? [];
        const anyActive = sensors.some((x) => x.active);

        const sensorRows = sensors.length ? sensors.map((x) => html`
            <div class="sensor ${x.active ? "act" : x.active === false ? "" : "unk"}">
                <span class="sdot"></span>
                <span class="sname">${x.name}</span>
                <span class="sval">${x.state}</span>
            </div>`) : html`<div class="muted">${t("panel.live.no_sensor")}</div>`;

        const presence = s.override != null
            ? html`<span class="chip test"><ha-icon icon="mdi:flask-outline"></ha-icon>${t("panel.live.test_presence", { state: s.override ? t("panel.live.occupied") : t("panel.live.empty") })}</span>`
            : "";

        const st = s.state ?? {};
        const lux = s.lux ?? {};
        const ticket = s.ticket ?? {};

        let timerRow;
        if (tmr.on) timerRow = this._row("wait", "mdi:timer-play-outline", t("panel.live.on_delay"), t("panel.live.remaining", { time: fmtMs(remaining(tmr.on, off)) }), this._bar(tmr.on));
        else if (tmr.off) timerRow = this._row("wait", "mdi:timer-stop-outline", t("panel.live.off_delay"), t("panel.live.remaining", { time: fmtMs(remaining(tmr.off, off)) }), this._bar(tmr.off));
        else timerRow = this._row("off", "mdi:timer-outline", t("panel.live.delay"), t("panel.live.not_running"));

        const lights = (s.applied ?? []).map((e) => entityName(this.hass, e)).join(", ");
        let lightRow;
        if (s.lit) lightRow = this._row("ok", "mdi:lightbulb-on", t("panel.live.light"), t("panel.live.light_on_scene", { scene: st.used }), html`<div class="small">${lights}</div>`);
        else if (s.prepared) lightRow = this._row("info", "mdi:lightbulb-on-30", t("panel.live.light"), t("panel.live.light_prepared"), html`${this._bar(tmr.prepare)}<div class="small">${lights}</div>`);
        else if (s.manual_pause) lightRow = this._row("fail", "mdi:hand-back-left-outline", t("panel.live.light"), t("panel.live.light_manual_pause"));
        else lightRow = this._row("off", "mdi:lightbulb-outline", t("panel.live.light"), t("panel.live.light_off"));

        return html`
            <div class="reason" style="--ph:${phaseInfo(s.phase).color}">
                <ha-icon icon=${phaseInfo(s.phase).icon}></ha-icon>
                <div>
                    <div class="phase">${phaseInfo(s.phase).label}</div>
                    <div class="why">${tm(s.reason_i18n, s.reason) || "–"}</div>
                </div>
            </div>

            <div class="chain">
                ${this._row(anyActive || s.occupied ? "ok" : "off", "mdi:motion-sensor", t("panel.live.sensors"),
                    html`${s.occupied ? t("panel.live.occupied") : t("panel.live.empty")}${s.persons > 1 ? html` · <b>${t("panel.live.persons", { n: s.persons })}</b>` : s.persons === 1 ? ` · ${t("panel.live.one_person")}` : ""} ${presence}`,
                    html`<div class="sensors">${sensorRows}</div>`)}
                ${this._row(s.enabled ? "ok" : "fail", "mdi:power", t("panel.live.automation"), s.enabled ? t("panel.live.automation_on") : (z.enabled ? t("panel.live.global_paused") : t("panel.live.zone_off")))}
                ${this._row(s.time?.ok ? "ok" : "fail", "mdi:clock-outline", t("panel.live.time_window"), tm(s.time?.text_i18n, s.time?.text ?? "–"))}
                ${lux.enabled ? this._row(lux.value == null ? "off" : lux.dark ? "ok" : (s.time?.ok ? "off" : "fail"), "mdi:brightness-5", t("panel.live.brightness"),
                    lux.value == null ? t("panel.live.lux_unavailable", { max: lux.max })
                        : lux.dark ? t("panel.live.lux_dark", { value: lux.value, max: lux.max })
                        : t("panel.live.lux_bright", { value: lux.value, max: lux.max })) : ""}
                ${this._row(st.blocked ? "fail" : !st.has_lights ? (z?.type === "transfer" ? "info" : "fail") : "ok", "mdi:home-variant-outline", t("panel.live.house_state"),
                    html`${st.active}${st.test ? html` <span class="chip test"><ha-icon icon="mdi:flask-outline"></ha-icon>${t("panel.live.test")}</span>` : ""}${st.used && st.used !== st.active ? html` → ${t("panel.live.scene_name", { scene: st.used })}` : ""}
                        ${st.blocked ? ` · ${t("panel.live.blocked")}` : !st.has_lights ? (z?.type === "transfer" ? ` · ${t("panel.live.only_tickets")}` : ` · ${t("panel.live.no_lights")}`) : ""}`,
                    st.note ? html`<div class="small">${tm(st.note_i18n, st.note)}</div>` : "")}
                ${ticket.required || ticket.valid || tmr.ticket ? this._row(
                    ticket.valid ? "ok" : ticket.required ? "fail" : "info", "mdi:ticket-outline", t("panel.live.ticket"),
                    ticket.valid ? t("panel.live.ticket_valid", { time: fmtMs(remaining(tmr.ticket, off)) }) : (ticket.required ? t("panel.live.ticket_missing") : t("panel.live.ticket_none")),
                    html`${ticket.valid ? html`<div class="small">${tm(ticket.source_i18n, ticket.source)}</div>` : ""}${this._bar(tmr.ticket)}`) : ""}
                ${timerRow}
                ${lightRow}
                ${s.follow?.enabled ? this._row(s.follow.faded ? "wait" : s.follow.at?.length || s.follow.last ? "ok" : "off",
                    "mdi:walk", t("panel.live.follow"),
                    s.follow.faded ? t("panel.live.follow_fading")
                    : s.follow.state_off ? t("panel.live.follow_state_off", { state: st.used ?? "" })
                    : s.follow.at?.length ? t("panel.live.follow_at", { places: s.follow.at.join(" + ") })
                    : s.follow.last ? t("panel.live.follow_last", { place: s.follow.last }) : t("panel.live.follow_none"),
                    html`<div class="small">${s.follow.anchors?.length ? t("panel.live.follow_anchors", { anchors: s.follow.anchors.join(", ") }) : t("panel.live.follow_no_anchors")}</div>`) : ""}
                ${s.dim?.enabled ? this._row(s.dim.pct !== 100 ? "ok" : "off", "mdi:knob", t("panel.live.dimmer"),
                    s.dim.pct !== 100 ? html`${t("panel.live.dim_pct", { pct: s.dim.pct })}${s.dim.until ? " · " + t("panel.live.dim_until", { time: new Date(s.dim.until).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) }) : ""}
                        <button class="mini" @click=${() => this.hass.callWS({ type: "sbl/zone_action", zone_id: this.zone.id, action: "dim_reset" })}>${t("panel.live.dim_reset")}</button>`
                    : t("panel.live.not_dimmed"),
                    html`<div class="small">${this.hass.states[s.dim.entity]?.attributes?.friendly_name ?? s.dim.entity}</div>`) : ""}
                ${s.wake?.enabled ? (() => {
                    const wk = s.wake, hm = (iso) => new Date(iso).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
                    const wd = (iso) => new Date(iso).toLocaleDateString(locale(), { weekday: "short" });
                    const txt = wk.phase === "run" ? t(wk.test ? "panel.wake.running_test" : "panel.wake.running", { pct: wk.pct, time: hm(wk.until) })
                        : wk.phase === "hold" ? t("panel.wake.holding")
                        : wk.next ? t("panel.wake.next", { day: wd(wk.next), time: hm(wk.next) }) : t("panel.wake.no_days");
                    return this._row(wk.phase ? "ok" : "off", "mdi:weather-sunset-up", t("panel.wake.title"), html`${txt}
                        ${wk.phase ? html`<button class="mini" @click=${() => this._action("wake_stop")}>${t("panel.wake.cancel")}</button>`
                                   : html`<button class="mini" @click=${() => this._action("wake_test", { seconds: 60 })}>${t("panel.wake.test")}</button>`}`,
                        wk.phase === "run" ? html`<div class="bar"><div style="width:${wk.pct}%"></div></div>` : "");
                })() : ""}
            </div>

            ${this._renderRadar()}

            ${(() => {
                const on = (e) => this.hass?.states?.[e]?.state === "on";
                const room = homeLights(z, this.zones ?? [], this.hass).filter(on);
                const all = [...new Set((this.zones ?? []).flatMap((zz) => homeLights(zz, this.zones ?? [], this.hass)))].filter(on);
                return html`
                <div class="offrow">
                    <button class="btn" ?disabled=${!room.length} @click=${() => this._lightsOff(room)}>
                        <ha-icon icon="mdi:lightbulb-off-outline"></ha-icon>${t("panel.off.room", { n: room.length })}</button>
                    <button class="btn danger" ?disabled=${!all.length}
                        @click=${() => confirm(t("panel.off.all_confirm", { n: all.length })) && this._lightsOff(all)}>
                        <ha-icon icon="mdi:home-lightbulb-outline"></ha-icon>${t("panel.off.all", { n: all.length })}</button>
                </div>`;
            })()}

            ${this.isAdmin ? html`
            <h4>${t("panel.test.title")}</h4>
            <div class="actions">
                <button class="btn ${s.override === true ? "primary" : ""}" @click=${() => this._action("presence_on")}>
                    <ha-icon icon="mdi:account-arrow-right"></ha-icon>${t("panel.test.presence_on")}</button>
                <button class="btn ${s.override === false ? "primary" : ""}" @click=${() => this._action("presence_off")}>
                    <ha-icon icon="mdi:account-arrow-left"></ha-icon>${t("panel.test.presence_off")}</button>
                <button class="btn" ?disabled=${s.override == null} @click=${() => this._action("presence_clear")}>
                    <ha-icon icon="mdi:motion-sensor"></ha-icon>${t("panel.test.sensors")}</button>
                <button class="btn" @click=${() => this._action("ticket")}>
                    <ha-icon icon="mdi:ticket-outline"></ha-icon>${t("panel.test.ticket")}</button>
                <button class="btn" @click=${() => this._action("activate")}>
                    <ha-icon icon="mdi:lightbulb-on"></ha-icon>${t("panel.test.light_on")}</button>
                <button class="btn danger" @click=${() => this._action("reset")}>
                    <ha-icon icon="mdi:restart"></ha-icon>${t("panel.test.reset")}</button>
            </div>
            <div class="hint">${t("panel.test.hint")}</div>
            ` : ""}
        `;
    }

    _num(label, value, unit, onSave, { min = 0, step = 1, hint = "" } = {}) {
        return html`
            <label class="field">${label}
                <div class="numrow">
                    <input type="number" inputmode="decimal" min=${min} step=${step} .value=${String(value)}
                        @change=${(e) => onSave(Number(e.target.value))}>
                    <span class="unit">${unit}</span>
                </div>
                ${hint ? html`<span class="hint">${hint}</span>` : ""}
            </label>`;
    }

    _featOn(z, id) {
        if (id === "neighbors" && z.type === "transfer") return true;
        if (["extra_times", "neighbors", "own_state", "own_light"].includes(id)) return !!z.features?.[id];
        return !!z[id]?.enabled;
    }

    // Abschnitt einer Funktion: Titel, ?-Knopf mit der ausführlichen Erklärung, Felder
    _sec(id, title, help, body) {
        const open = this._help.has(id);
        const flip = () => { const h = new Set(this._help); open ? h.delete(id) : h.add(id); this._help = h; };
        return html`
            <div class="tune-sec">
                <div class="tune-head">${title}
                    <button class="qbtn ${open ? "on" : ""}" title=${t("panel.tune.help")} @click=${flip}>?</button></div>
                ${open ? html`<div class="qhelp">${help}</div>` : ""}
                ${body}
            </div>`;
    }

    _renderTune() {
        const z = this.zone;
        const ep = z.entprellen ?? {};
        const tr = z.transfer ?? {};
        const sec = (ms) => Math.round((ms ?? 0) / 100) / 10;
        const on = (id) => this._featOn(z, id);
        const room = (z.type ?? "room") === "room";
        const ms = (key) => (v) => this._patch({ entprellen: { [key]: Math.round(v * 1000) } });
        const fol = z.follow ?? {}, fade = z.fade ?? {}, lx = z.lux ?? {}, hd = z.hold ?? {}, dm = z.dimmer ?? {}, wk = z.wake ?? {};
        const offSt = fol.off_states ?? [];
        const time = (label, val, key) => html`<label class="field">${label}
            <input type="time" .value=${val} @change=${(e) => this._patch({ wake: { [key]: e.target.value } })}></label>`;
        return html`
            <div class="tune">
                <label class="check"><input type="checkbox" .checked=${z.enabled}
                    @change=${(e) => this._patch({ enabled: e.target.checked })}> ${t("panel.tune.enabled")}</label>
                <div class="grid2">
                    ${this._num(t("panel.tune.on_delay"), sec(ep.on_ms), "s", ms("on_ms"), { step: 0.1, hint: t("panel.tune.on_delay_hint") })}
                    ${this._num(t("panel.tune.off_delay"), sec(ep.off_ms), "s", ms("off_ms"), { hint: t("panel.tune.off_delay_hint") })}
                </div>

                ${on("extra_times") ? this._sec("extra_times", t("feature.extra_times.name"), t("feature.extra_times.help"), html`<div class="grid2">
                    ${this._num(t("panel.tune.sleep_off"), sec(ep.sleep_off_ms), "s", ms("sleep_off_ms"), { hint: t("panel.tune.sleep_off_hint") })}
                    ${this._num(t("panel.tune.handoff_off"), sec(ep.handoff_off_ms), "s", ms("handoff_off_ms"), { hint: t("panel.tune.handoff_off_hint") })}
                </div>`) : ""}

                ${room && on("fade") ? this._sec("fade", t("feature.fade.name"), t("editor.fade.hint"), html`<div class="grid2">
                    ${this._range(t("editor.fade.brightness"), fade.pct ?? 40, 5, 90, 5, "%", (v) => this._patch({ fade: { pct: v } }))}
                </div>`) : ""}

                ${room && on("follow") ? this._sec("follow", t("feature.follow.name"), t("editor.follow.hint"), html`
                    <div class="grid2">
                        ${this._range(t("editor.follow.far"), fol.min_pct ?? 30, 0, 100, 5, "%", (v) => this._patch({ follow: { min_pct: v } }), t("editor.follow.far_hint"))}
                        ${this._range(t("editor.follow.radius"), fol.radius ?? 450, 100, 1200, 50, "px", (v) => this._patch({ follow: { radius: v } }), t("editor.follow.radius_hint"))}
                    </div>
                    <div class="field">${t("editor.follow.states")}
                        <div class="checks">${(this.states ?? []).filter((s) => !["off", "nothome"].includes(s.id)).map((s) => html`
                            <label class="check"><input type="checkbox" .checked=${!offSt.includes(s.id)}
                                @change=${(e) => this._patch({ follow: { off_states: e.target.checked
                                    ? offSt.filter((x) => x !== s.id) : [...offSt, s.id] } })}>${s.label ?? s.id}</label>`)}</div>
                        <span class="hint">${t("editor.follow.states_hint")}</span>
                    </div>`) : ""}

                ${room && on("dimmer") ? this._sec("dimmer", t("feature.dimmer.name"), t("editor.dimmer.hint"), html`<div class="grid2">
                    ${this._range(t("editor.dimmer.step"), dm.step ?? 10, 2, 25, 1, "%", (v) => this._patch({ dimmer: { step: v } }))}
                    ${this._range(t("editor.dimmer.memory"), dm.memory_min ?? 30, 0, 120, 5, "min", (v) => this._patch({ dimmer: { memory_min: v } }), t("editor.dimmer.memory_hint"))}
                </div>`) : ""}

                ${room && on("hold") ? this._sec("hold", t("feature.hold.name"), t("editor.hold.hint"), html`<div class="grid2">
                    ${this._num(t("editor.hold.on_above"), hd.on_above ?? 70, "%", (v) => this._patch({ hold: { on_above: v } }))}
                    ${this._num(t("editor.hold.off_below"), hd.off_below ?? 63, "%", (v) => this._patch({ hold: { off_below: v } }))}
                    ${this._num(t("editor.hold.max"), hd.max_min ?? 120, "min", (v) => this._patch({ hold: { max_min: v } }), { step: 5 })}
                </div>`) : ""}

                ${room && on("wake") ? this._sec("wake", t("feature.wake.name"), t("editor.wake.hint", { event: "sbl_wake" }), html`<div class="grid2">
                    ${time(t("editor.wake.start"), wk.start ?? "04:30", "start")}
                    ${time(t("editor.wake.end"), wk.end ?? "05:00", "end")}
                </div>`) : ""}

                ${on("lux") ? this._sec("lux", t("feature.lux.name"), t("editor.lux.hint", { max: lx.max ?? 30 }), html`<div class="grid2">
                    ${this._num(t("editor.lux.below"), lx.max ?? 30, "lx", (v) => this._patch({ lux: { max: v } }))}
                </div>`) : ""}

                ${on("ticket") ? this._sec("ticket", t("feature.ticket.name"), t("editor.ticket.hint"), html`<div class="grid2">
                    ${this._num(t("panel.tune.ticket_time"), z.ticket?.time ?? 30, "s", (v) => this._patch({ ticket: { time: v } }))}
                </div>`) : ""}

                ${on("neighbors") && (tr.neighbors ?? []).length ? this._sec("neighbors", t("feature.neighbors.name"), t("editor.neighbors.hint"), html`<div class="grid2">
                    ${this._num(t("panel.tune.neighbor_ticket"), tr.ticket_s ?? 30, "s", (v) => this._patch({ transfer: { ticket_s: v } }), { hint: t("panel.tune.neighbor_ticket_hint") })}
                    ${this._num(t("panel.tune.prepare"), tr.prepare_pct ?? 0, "%", (v) => this._patch({ transfer: { prepare_pct: v } }), { hint: t("panel.tune.prepare_hint") })}
                </div>`) : ""}

                <div class="hint">${t("panel.tune.hint")}</div>
            </div>`;
    }

    _range(label, value, min, max, step, unit, onSave, hint = "") {
        // Anzeige folgt dem Schieber sofort, gespeichert wird erst beim Loslassen.
        return html`
            <label class="field">${label}
                <div class="numrow">
                    <input type="range" min=${min} max=${max} step=${step} .value=${String(value)}
                        @input=${(e) => { e.target.nextElementSibling.textContent = `${e.target.value} ${unit}`; }}
                        @change=${(e) => onSave(Number(e.target.value))}>
                    <span class="unit">${value} ${unit}</span>
                </div>
                ${hint ? html`<span class="hint">${hint}</span>` : ""}
            </label>`;
    }

    _renderLog() {
        if (!this._log.length) return html`<div class="muted">${t("panel.log.empty")}</div>`;
        return html`<div class="log">${[...this._log].reverse().map((e) => html`
            <div class="entry ${e.level}">
                <ha-icon icon=${LEVEL_ICON[e.level] ?? "mdi:circle-small"}></ha-icon>
                <span class="ts">${new Date(e.ts).toLocaleTimeString(locale())}</span>
                <span class="msg">${tm(e.i18n, e.msg)}</span>
            </div>`)}</div>`;
    }

    // ── Farbrad + Favoriten ──────────────────────────────────────────────────
    _favs() {
        const f = this.favorites;
        if (Array.isArray(f) && f.length) return f;
        return [{ kelvin: 2700 }, { kelvin: 4000 }, { rgb: [255, 180, 100] }, { rgb: [255, 60, 40] }, { rgb: [255, 120, 0] },
                { rgb: [255, 0, 150] }, { rgb: [140, 60, 255] }, { rgb: [40, 90, 255] }, { rgb: [0, 200, 255] }, { rgb: [40, 255, 80] }];
    }

    async _saveFavs(list) {
        this.favorites = list;
        try { await this.hass.callWS({ type: "sbl/save_settings", settings: { color_favorites: list } }); }
        catch (err) { console.warn("SbL Favoriten", err); }
    }

    _favRgb(f) { return f.rgb ?? kelvinRgb(f.kelvin ?? 2700); }

    _renderFavs(e, st, color, ct, call) {
        const favs = this._favs();
        const a = st?.attributes ?? {};
        const cur = a.color_mode === "color_temp" && a.color_temp_kelvin ? { kelvin: a.color_temp_kelvin }
            : a.rgb_color ? { rgb: a.rgb_color.map((v) => Math.round(v)) } : null;
        const usable = (f) => (f.rgb && color) || (f.kelvin && (ct || color));
        const apply = (f) => f.kelvin && ct ? call({ color_temp_kelvin: f.kelvin }) : call({ rgb_color: this._favRgb(f) });
        return html`
            <h4>${t("panel.fav.title")}
                <button class="mini fav-edit ${this._favEdit ? "on" : ""}" @click=${() => { this._favEdit = !this._favEdit; }}>
                    ${this._favEdit ? t("panel.fav.done") : t("panel.fav.edit")}</button></h4>
            <div class="lf-colors">
                ${favs.map((f, i) => html`
                    <button class="lf-sw ${f.kelvin ? "ct" : ""}" ?disabled=${!usable(f) && !this._favEdit}
                        title=${f.kelvin ? `${f.kelvin} K` : `RGB ${f.rgb.join(", ")}`}
                        style="background:rgb(${this._favRgb(f).join(",")})"
                        @click=${() => this._favEdit ? this._saveFavs(favs.filter((_, j) => j !== i)) : apply(f)}>
                        ${this._favEdit ? html`<ha-icon icon="mdi:close"></ha-icon>` : f.kelvin ? html`<span>K</span>` : ""}</button>`)}
                ${cur && st?.state === "on" ? html`
                    <button class="lf-add" title=${t("panel.fav.add")}
                        @click=${() => this._saveFavs([...favs.filter((f) => JSON.stringify(f) !== JSON.stringify(cur)), cur].slice(-20))}>
                        <ha-icon icon="mdi:star-plus-outline"></ha-icon></button>` : ""}
            </div>
            ${this._favEdit ? html`<div class="hint">${t("panel.fav.edit_hint")}</div>` : ""}`;
    }

    _hsvToRgb(h, s, v = 1) {
        const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
        return [f(5), f(3), f(1)].map((x) => Math.round(x * 255));
    }

    _rgbToHs(rgb) {
        const [r, g, b] = rgb.map((x) => x / 255);
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
        let h = 0;
        if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
        return { h: (h * 60 + 360) % 360, s: mx ? d / mx : 0 };
    }

    _renderWheel(e, st, call) {
        const a = st?.attributes ?? {};
        const R = 110;
        const hs = this._wheel?.entity === e ? this._wheel
            : a.rgb_color && a.color_mode !== "color_temp" ? this._rgbToHs(a.rgb_color) : null;
        const pick = (ev, final) => {
            const r = ev.currentTarget.getBoundingClientRect();
            const dx = ev.clientX - (r.left + r.width / 2), dy = ev.clientY - (r.top + r.height / 2);
            const s = Math.min(1, Math.hypot(dx, dy) / (r.width / 2));
            const h = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;
            this._wheel = { entity: e, h, s };
            this.requestUpdate();
            const now = Date.now();
            if (final || !this._wheelSent || now - this._wheelSent > 250) {
                this._wheelSent = now;
                call({ rgb_color: this._hsvToRgb(h, s) });
            }
        };
        const dot = hs ? { x: R + Math.sin(hs.h * Math.PI / 180) * hs.s * R, y: R - Math.cos(hs.h * Math.PI / 180) * hs.s * R,
                           c: this._hsvToRgb(hs.h, hs.s) } : null;
        return html`
            <div class="wheel-wrap">
                <div class="wheel" style="width:${2 * R}px;height:${2 * R}px"
                    @pointerdown=${(ev) => { ev.currentTarget.setPointerCapture(ev.pointerId); this._wheelDrag = true; pick(ev, false); }}
                    @pointermove=${(ev) => { if (this._wheelDrag) pick(ev, false); }}
                    @pointerup=${(ev) => { if (this._wheelDrag) { this._wheelDrag = false; pick(ev, true); setTimeout(() => { this._wheel = null; this.requestUpdate(); }, 1500); } }}
                    @pointercancel=${() => { this._wheelDrag = false; }}>
                    ${dot ? html`<div class="wheel-dot" style="left:${dot.x}px;top:${dot.y}px;background:rgb(${dot.c.join(",")})"></div>` : ""}
                </div>
                <label class="lf-own" title=${t("panel.lamp.pick_color")}>
                    <input type="color" .value=${this._hex(a.rgb_color ?? [255, 214, 150])}
                        @change=${(ev) => call({ rgb_color: this._rgb(ev.target.value) })}>
                    <ha-icon icon="mdi:eyedropper-variant"></ha-icon></label>
            </div>`;
    }

    // Regler beim Ziehen live, aber höchstens alle 250 ms an die Lampe
    _live(e, fn) {
        const now = Date.now();
        this._liveAt = this._liveAt ?? {};
        if (now - (this._liveAt[e] ?? 0) < 250) return;
        this._liveAt[e] = now;
        fn();
    }

    // Helligkeit, Weißton, Favoriten, Farbrad, Effekt – wirkt sofort auf die Lampe
    _renderLampControls(e, st) {
        const a = st?.attributes ?? {};
        const on = st?.state === "on";
        const modes = a.supported_color_modes ?? [];
        const color = this._canColor(st), dim = this._canDim(st);
        const ct = modes.includes("color_temp");
        const pct = on && a.brightness != null ? Math.round(a.brightness / 2.55) : 0;
        const call = (data) => this.hass.callService("light", "turn_on", { entity_id: e, ...data });
        return html`
                    ${dim ? html`
                    <h4>${t("panel.lamp.brightness")}</h4>
                    <div class="lf-row"><ha-icon icon="mdi:brightness-5"></ha-icon>
                        <input type="range" min="1" max="100" .value=${String(pct || 50)}
                            @input=${(ev) => this._live(e, () => call({ brightness_pct: Number(ev.target.value) }))}
                            @change=${(ev) => call({ brightness_pct: Number(ev.target.value) })}>
                        <span class="lf-val">${on ? `${pct} %` : "–"}</span></div>` : ""}
                    ${ct ? html`
                    <h4>${t("panel.lamp.white")}</h4>
                    <div class="lf-row"><span class="muted">${t("panel.lamp.warm")}</span>
                        <input type="range" class="ct" min=${a.min_color_temp_kelvin ?? 2700} max=${a.max_color_temp_kelvin ?? 6500} step="50"
                            .value=${String(a.color_temp_kelvin ?? 2700)}
                            @input=${(ev) => this._live(e, () => call({ color_temp_kelvin: Number(ev.target.value) }))}
                            @change=${(ev) => call({ color_temp_kelvin: Number(ev.target.value) })}>
                        <span class="muted">${t("panel.lamp.cold")}</span></div>` : ""}
                    ${color || ct ? this._renderFavs(e, st, color, ct, call) : ""}
                    ${color ? html`
                    <h4>${t("panel.lamp.color")}</h4>
                    ${this._renderWheel(e, st, call)}` : ""}
                    ${a.effect_list?.length > 1 ? html`
                    <h4>${t("panel.lamp.effect")}</h4>
                    <select class="kind" @change=${(ev) => call({ effect: ev.target.value })}>
                        ${a.effect_list.map((x) => html`<option ?selected=${x === a.effect}>${x}</option>`)}
                    </select>` : ""}`;
    }

    // ── Einzelne Lampe direkt steuern (Lampe auf der Karte angetippt) ─────────
    _renderLampFocus(e) {
        const st = this.hass?.states?.[e];
        const a = st?.attributes ?? {};
        const look = lightLook(st);
        const kind = lampKind(this.zone, e, this.hass);
        const on = st?.state === "on";
        const modes = a.supported_color_modes ?? [];
        const color = this._canColor(st), dim = this._canDim(st);
        const ct = modes.includes("color_temp");
        const pct = on && a.brightness != null ? Math.round(a.brightness / 2.55) : 0;
        const call = (data) => this.hass.callService("light", "turn_on", { entity_id: e, ...data });
        const users = (this.zones ?? []).filter((z) => Object.values(z.states ?? {}).some((s) => s?.lights?.[e] && s.lights[e].active !== false));
        return html`
            <div class="panel ${this.narrow ? "sheet" : "side"}" style=${this.narrow ? `--sheet-top:${this.sheetTop ?? 32}%` : ""}>
                ${this._renderGrab()}
                <div class="head">
                    <button class="icon" title=${t("panel.lamp.back")} @click=${() => fire(this, "sbl-lamp-close")}>
                        <ha-icon icon="mdi:arrow-left"></ha-icon></button>
                    <div class="name">${a.friendly_name ?? e}<div class="muted">${this._roomOf(e)} · ${LAMP_KINDS[kind]?.label ?? ""}</div></div>
                    <button class="icon" title=${t("panel.close")} @click=${() => fire(this, "sbl-close")}>
                        <ha-icon icon="mdi:close"></ha-icon></button>
                </div>
                <div class="body">
                    ${this._editing ? html`<button class="btn back-edit" @click=${() => fire(this, "sbl-lamp-close")}>
                        <ha-icon icon="mdi:arrow-left"></ha-icon>${t("panel.lamp.back_to_scene", { name: (this.states ?? []).find((s) => s.id === this._editing)?.label ?? this._editing })}</button>` : ""}
                    ${!st ? html`<div class="warn">${t("panel.lamp.missing")}</div>`
                    : st.state === "unavailable" ? html`<div class="warn">${t("panel.lamp.unavailable")}</div>` : html`
                    <div class="lf-top">
                        <button class="lf-bulb ${on ? "on" : ""}" style=${look ? `--lc:rgb(${look.rgb.join(",")})` : ""}
                                @click=${() => this.hass.callService("light", "toggle", { entity_id: e })}>
                            <ha-icon icon=${LAMP_KINDS[kind]?.icon}></ha-icon></button>
                        <div>
                            <div class="lf-state">${on ? (dim ? t("panel.lamp.on_pct", { pct }) : t("panel.lamp.on")) : t("panel.lamp.off")}</div>
                            <div class="muted">${t("panel.lamp.tap_toggle")}</div>
                        </div>
                    </div>
                    ${this._renderLampControls(e, st)}`}
                    ${this.isAdmin ? html`
                    <h4>${t("panel.lamp.kind_on_map")}</h4>
                    <select class="kind" @change=${(ev) => this._setKind(e, ev.target.value)}>
                        ${Object.entries(LAMP_KINDS).map(([k, v]) => html`<option value=${k} ?selected=${k === kind}>${v.label}</option>`)}
                    </select>` : ""}
                    ${this._renderSaveTargets(e, st)}
                    <h4>${t("panel.lamp.used_in")}</h4>
                    <div class="muted">${users.length ? users.map((z) => z.name).join(", ") : t("panel.lamp.used_in_none")}</div>
                    <div class="hint" style="margin-top:12px">${t("panel.lamp.hint")}</div>
                </div>
            </div>`;
    }

    render() {
        if (!this.zone) return html``;
        const z = this.zone;
        if (this.lamp) return this._renderLampFocus(this.lamp);
        return html`
            <div class="panel ${this.narrow ? "sheet" : "side"}" style=${this.narrow ? `--sheet-top:${this.sheetTop ?? 32}%` : ""}>
                ${this._renderGrab()}
                <div class="head">
                    <ha-icon icon=${z.icon || (z.type === "transfer" ? "mdi:door" : "mdi:texture-box")}></ha-icon>
                    <div class="name">${z.name}<div class="muted">${z.type === "transfer" ? t("panel.type.transfer") : t("panel.type.room")} · ${z.id}</div></div>
                    ${this.isAdmin ? html`<button class="icon" title=${t("panel.edit")} @click=${() => fire(this, "sbl-edit-zone", { zoneId: z.id })}>
                        <ha-icon icon="mdi:pencil"></ha-icon></button>` : ""}
                    <button class="icon" title=${t("panel.close")} @click=${() => fire(this, "sbl-close")}>
                        <ha-icon icon="mdi:close"></ha-icon></button>
                </div>
                <div class="tabs">
                    ${[["live", t("panel.tab.live")], ["light", t("panel.tab.light")], ["tune", t("panel.tab.tune")], ["log", t("panel.tab.log")]].map(([k, l]) => html`
                        <button class="tab ${this._tab === k ? "on" : ""}" @click=${() => { this._tab = k; }}>${l}</button>`)}
                </div>
                <div class="body">
                    ${this._tab === "live" ? this._renderLive() : this._tab === "light" ? this._renderLight() : this._tab === "tune" ? this._renderTune() : this._renderLog()}
                </div>
            </div>`;
    }

    static styles = [shared, radarCss, css`
        .radar { margin-top: 12px; padding: 10px; border-radius: 10px; background: rgba(255,255,255,.04); }
        .radar-head { display: flex; align-items: center; gap: 6px; font-weight: 600; margin-bottom: 6px; }
        .radar-head .muted { margin-left: auto; font-weight: 400; }
        .radar-svg { width: 100%; max-height: 320px; display: block; }
        .rlabel { fill: var(--sbl-muted); font-size: 220px; }
        .radar-cfg { margin-top: 10px; width: 100%; justify-content: center; }
        .radar-legend { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 12px; margin-top: 6px; color: var(--sbl-text2); }
        .radar-legend i { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 4px; }
        /* eigene Ebene über der Karte (Android zeichnet sonst Teile der Karte darüber) */
        :host { position: absolute; inset: 0; z-index: 25; pointer-events: none; }
        .panel { pointer-events: auto; }
        .lf-top { display: flex; align-items: center; gap: 14px; margin: 4px 0 10px; }
        .lf-bulb { width: 64px; height: 64px; border-radius: 50%; border: 2px solid var(--sbl-faint); background: var(--sbl-card); color: var(--sbl-muted);
                   display: flex; align-items: center; justify-content: center; cursor: pointer; }
        .lf-bulb ha-icon { --mdc-icon-size: 32px; }
        .lf-bulb.on { background: var(--lc, #ffd54f); color: rgba(0,0,0,.65); border-color: #fff; box-shadow: 0 0 24px var(--lc, #ffd54f); }
        .lf-state { font-size: 18px; font-weight: 600; }
        .lf-row { display: flex; align-items: center; gap: 10px; }
        .lf-row input[type=range] { flex: 1; height: 32px; }
        .lf-row .ct { background: linear-gradient(90deg, #ffb46b, #fff, #cfe3ff); border-radius: 8px; }
        .lf-val { min-width: 44px; text-align: right; }
        .lf-colors { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
        .lf-sw { width: 36px; height: 36px; border-radius: 50%; border: 2px solid rgba(255,255,255,.3); cursor: pointer; }
        .lf-sw { display: flex; align-items: center; justify-content: center; color: rgba(0,0,0,.55); font-size: 11px; font-weight: 700; }
        .lf-sw:disabled { opacity: .25; cursor: default; }
        .lf-sw ha-icon { --mdc-icon-size: 18px; color: #000; }
        .lf-add { width: 36px; height: 36px; border-radius: 50%; border: 2px dashed var(--sbl-muted); background: none; color: var(--sbl-text); cursor: pointer;
                  display: flex; align-items: center; justify-content: center; }
        .fav-edit { margin-left: 8px; font-weight: 400; }
        .fav-edit.on { border-color: var(--sbl-accent); }
        .wheel-wrap { display: flex; align-items: flex-end; gap: 12px; margin: 6px 0 4px; }
        .wheel { position: relative; border-radius: 50%; touch-action: none; cursor: crosshair; flex: none;
                 background: radial-gradient(circle closest-side, #fff, rgba(255,255,255,0)),
                             conic-gradient(red, yellow, lime, cyan, blue, magenta, red);
                 box-shadow: 0 0 0 2px var(--sbl-raised), 0 4px 14px rgba(0,0,0,.5); }
        .wheel-dot { position: absolute; width: 26px; height: 26px; border-radius: 50%; transform: translate(-50%, -50%);
                     border: 3px solid #fff; box-shadow: 0 0 0 1px #000, 0 2px 6px rgba(0,0,0,.6); pointer-events: none; }
        .lf-own { position: relative; width: 40px; height: 40px; border-radius: 50%; background: var(--sbl-card); border: 1px solid var(--sbl-faint);
                  display: flex; align-items: center; justify-content: center; cursor: pointer; overflow: hidden; }
        .lf-own input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
        .room-tag { font-size: 11px; color: var(--sbl-info-text); background: rgba(33,150,243,.15); border-radius: 6px; padding: 0 5px; margin-left: 4px; }
        select.add-foreign { width: 100%; height: 38px; margin: 4px 0 10px; }
        .testbar { display: flex; align-items: center; gap: 10px; background: rgba(206,147,216,.15); border: 1px solid #ce93d8;
                   border-radius: 10px; padding: 8px 10px; margin-bottom: 10px; font-size: 13px; }
        .testbar > ha-icon { color: var(--sbl-test-text); }
        .scenes { display: flex; flex-direction: column; gap: 4px; margin-bottom: 8px; }
        .scene { display: flex; align-items: center; gap: 8px; background: var(--sbl-card); border-radius: 9px; padding: 0 10px; height: 40px;
                 font-size: 14px; color: var(--sbl-text); border: 1px solid transparent; cursor: pointer; width: 100%; text-align: left; }
        .scene.sel { border-color: var(--sbl-accent); background: rgba(0,200,83,.12); }
        .scene:disabled { opacity: .4; cursor: default; }
        .edit-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 10px 0; }
        .edit-bar.sticky { position: sticky; top: -12px; z-index: 2; background: var(--sbl-header); margin: 0 -14px 8px; padding: 10px 14px;
                           border-bottom: 1px solid var(--sbl-line); }
        .more { align-self: flex-start; display: inline-flex; align-items: center; gap: 4px; height: 32px; }
        .more ha-icon { --mdc-icon-size: 16px; }
        .offrow { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 12px 0 4px; }
        .offrow .btn { min-height: 48px; }
        .prof-switch { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 6px; }
        .pbtn { flex: 1; min-height: 36px; border-radius: 9px; border: 1px solid var(--sbl-hover); background: var(--sbl-card); color: var(--sbl-text2); cursor: pointer; font-size: 13px; }
        .pbtn.on { border-color: #ce93d8; background: rgba(206,147,216,.18); color: #fff; font-weight: 600; }
        .pbtn:disabled { opacity: .5; }
        .prof-tag { font-size: 11px; color: var(--sbl-test-text); background: rgba(206,147,216,.15); border-radius: 6px; padding: 0 5px; margin-left: 4px; white-space: nowrap; }
        .prof-hint { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 0 0 8px; color: var(--sbl-test-text); }
        .src-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 13px; color: var(--sbl-text2); margin: 4px 0 8px; }
        .src-row select { flex: 1; min-width: 150px; height: 36px; }
        .save-scene { width: 100%; margin: 14px 0 4px; justify-content: center; }
        .back-edit { width: 100%; margin-bottom: 10px; border-color: var(--sbl-accent); }
        .direct .ct { background: linear-gradient(90deg, #ffb46b, #fff, #cfe3ff); border-radius: 8px; height: 22px; }
        .lcard.editing { outline: 1px solid rgba(0,200,83,.5); }
        .lamp-main { cursor: pointer; }
        .chev { width: 34px; padding: 0; display: flex; align-items: center; justify-content: center; }
        .lamp-more { margin: 8px 0 2px 50px; display: flex; flex-direction: column; gap: 8px; }
        .lamp-more:has(.scene-ctl) { margin-left: 4px; }
        .scene-ctl h4 { margin: 10px 0 6px; }
        .scene-ctl .wheel-wrap { justify-content: center; }
        .lamp-more .direct { margin: 0; }
        .kind-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--sbl-muted); }
        .sc-name { display: inline-flex; align-items: center; gap: 4px; min-width: 90px; }
        .sc-name ha-icon { --mdc-icon-size: 15px; color: var(--sbl-muted); }
        .lcard { background: var(--sbl-card); border-radius: 12px; padding: 8px; margin-bottom: 10px; }
        .lamp-row { display: flex; align-items: center; gap: 10px; }
        .lcard.on .lamp-ic { background: var(--lc); color: rgba(0,0,0,.7); box-shadow: 0 0 12px var(--lc); border-color: #fff; }
        .direct { display: flex; align-items: center; gap: 10px; margin: 8px 0 2px 50px; }
        .direct input[type=range] { flex: 1; }
        input[type=color] { width: 34px; height: 28px; padding: 0; border: 1px solid var(--sbl-faint); border-radius: 6px; background: none; }
        .st-table { margin-top: 6px; border-top: 1px solid var(--sbl-raised); }
        .st-row { display: grid; grid-template-columns: 96px 1fr; gap: 6px; align-items: center; padding: 5px 2px; border-bottom: 1px solid var(--sbl-raised); font-size: 13px; }
        .st-row.cur { background: rgba(0,200,83,.08); }
        .st-name { display: flex; align-items: center; gap: 4px; color: var(--sbl-text2); }
        .st-name ha-icon { --mdc-icon-size: 15px; color: var(--sbl-muted); }
        .now { font-size: 10px; background: var(--sbl-accent); color: #000; border-radius: 6px; padding: 0 4px; margin-left: 3px; }
        .st-body { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
        .pct { width: 54px; height: 28px; }
        .mini { height: 28px; padding: 0 8px; border-radius: 7px; border: 1px solid var(--sbl-hover); background: var(--sbl-raised); color: var(--sbl-text); cursor: pointer; font-size: 12px; }
        .mini-check { display: inline-flex; align-items: center; gap: 4px; }
        .lamp-ic { width: 40px; height: 40px; flex-shrink: 0; border-radius: 50%; border: 1px solid var(--sbl-faint); background: var(--sbl-header); color: var(--sbl-muted); cursor: pointer;
                   display: flex; align-items: center; justify-content: center; }
        .lamp-main { flex: 1; min-width: 0; }
        .lamp-name { font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .lamp-vals { display: flex; flex-wrap: wrap; gap: 2px 14px; font-size: 12px; color: var(--sbl-text2); margin-top: 2px; }
        .lamp-vals > span { display: inline-flex; align-items: center; gap: 4px; }
        .sw { width: 11px; height: 11px; border-radius: 50%; display: inline-block; border: 1px solid rgba(255,255,255,.4); }
        .warn { color: var(--sbl-warn-text); }
        select.kind { max-width: 118px; height: 34px; font-size: 12px; }
        .panel { position: absolute; z-index: 25; background: var(--sbl-header); border: 1px solid var(--sbl-line);
                 display: flex; flex-direction: column; box-shadow: 0 0 30px rgba(0,0,0,.6);
                 overflow: hidden; isolation: isolate; transform: translateZ(0); }
        .side { top: 10px; right: 10px; bottom: 10px; width: 400px; max-width: calc(100% - 20px); border-radius: 14px; }
        /* Handy: Fenster füllt alles unter der (verkleinerten) Karte – keine Überlappung */
        .sheet { left: 0; right: 0; bottom: 0; top: var(--sheet-top, 32%); border-radius: 16px 16px 0 0; }
        .grab { height: 22px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; touch-action: none; cursor: grab; }
        .grab span { width: 44px; height: 5px; border-radius: 3px; background: var(--sbl-faint); }
        .sheet .head { padding-top: 0; }
        .head { display: flex; align-items: center; gap: 10px; padding: 12px 12px 8px 14px; }
        .head > ha-icon { --mdc-icon-size: 26px; color: var(--sbl-lamp-text); }
        .name { flex: 1; font-size: 17px; font-weight: 600; min-width: 0; }
        .name .muted { font-weight: 400; font-size: 12px; }
        .icon { width: 44px; height: 44px; border-radius: 10px; border: none; background: var(--sbl-raised); color: var(--sbl-text2); cursor: pointer; }
        .tabs { display: flex; gap: 4px; padding: 0 12px 8px; border-bottom: 1px solid var(--sbl-line); }
        .tab { flex: 1; height: 38px; border-radius: 9px; border: none; background: transparent; color: var(--sbl-muted); cursor: pointer; font-size: 14px; }
        .tab.on { background: var(--sbl-raised); color: #fff; font-weight: 600; }
        .body { flex: 1; overflow-y: auto; min-height: 0; padding: 12px 14px calc(24px + env(safe-area-inset-bottom, 0px)); -webkit-overflow-scrolling: touch; overscroll-behavior: contain; }
        .reason { display: flex; gap: 12px; align-items: center; padding: 12px; border-radius: 12px; background: var(--sbl-card);
                  border-left: 5px solid var(--ph); margin-bottom: 12px; }
        .reason ha-icon { --mdc-icon-size: 28px; color: var(--ph); filter: brightness(1.6); }
        .phase { font-weight: 700; font-size: 15px; }
        .why { font-size: 13px; color: var(--sbl-text2); margin-top: 2px; }
        .chain { display: flex; flex-direction: column; }
        .step { display: grid; grid-template-columns: 14px 24px 1fr; gap: 8px; align-items: start; padding: 8px 0;
                border-bottom: 1px solid var(--sbl-line2); }
        .step > ha-icon { --mdc-icon-size: 20px; color: var(--sbl-muted); margin-top: 1px; }
        .dot { width: 12px; height: 12px; border-radius: 50%; margin-top: 5px; background: var(--sbl-faint); }
        .step.ok .dot { background: #43a047; box-shadow: 0 0 8px #43a047; }
        .step.fail .dot { background: #e53935; box-shadow: 0 0 8px #e53935; }
        .step.wait .dot { background: #fbc02d; box-shadow: 0 0 8px #fbc02d; animation: pulse 1s infinite; }
        .step.info .dot { background: #1e88e5; }
        @keyframes pulse { 50% { opacity: .4; } }
        .step-label { font-size: 12px; color: var(--sbl-muted); }
        .step-value { font-size: 14px; }
        .small { font-size: 12px; color: var(--sbl-muted); margin-top: 2px; }
        .bar { height: 5px; background: var(--sbl-raised); border-radius: 3px; margin-top: 5px; overflow: hidden; }
        .bar > div { height: 100%; background: #fbc02d; transition: width .25s linear; }
        .sensors { margin-top: 6px; display: flex; flex-direction: column; gap: 4px; }
        .sensor { display: flex; align-items: center; gap: 8px; font-size: 13px; background: var(--sbl-card); padding: 5px 8px; border-radius: 8px; }
        .sdot { width: 9px; height: 9px; border-radius: 50%; background: var(--sbl-faint); flex-shrink: 0; }
        .sensor.act .sdot { background: #43a047; box-shadow: 0 0 6px #43a047; }
        .sensor.unk .sdot { background: #8d6e63; }
        .sname { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .sval { color: var(--sbl-text2); font-variant-numeric: tabular-nums; }
        .chip.test { background: #4a148c; border-color: #6a1b9a; color: #f3e5f5; }
        .chip ha-icon { --mdc-icon-size: 14px; }
        h4 { margin: 16px 0 8px; font-size: 14px; color: var(--sbl-text2); }
        .actions { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
        .actions .btn { flex-direction: column; gap: 2px; min-height: 56px; font-size: 12px; padding: 4px; }
        .hint { margin-top: 8px; }
        .tune { display: flex; flex-direction: column; gap: 12px; }
        .tune-sec { display: flex; flex-direction: column; gap: 10px; border-top: 1px solid var(--divider-color, #e0e0e0); padding-top: 12px; }
        .tune-head { font-weight: 600; font-size: 1.05em; display: flex; align-items: center; gap: 8px; }
        .qbtn { width: 24px; height: 24px; border-radius: 50%; border: 1px solid var(--divider-color, #ccc); background: none;
                color: var(--sbl-muted); font-weight: 700; font-size: 13px; cursor: pointer; padding: 0; line-height: 1; }
        .qbtn.on { background: var(--primary-color); border-color: var(--primary-color); color: #fff; }
        .qhelp { font-size: 13px; line-height: 1.45; color: var(--primary-text-color); padding: 10px 12px; border-radius: 10px;
                 background: color-mix(in srgb, var(--primary-color) 8%, transparent); }
        .tune-sec div.field { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--sbl-muted); }
        .tune-sec .checks { display: flex; flex-wrap: wrap; gap: 6px 16px; margin: 6px 0; }
        .tune-sec input[type=range] { flex: 1; min-width: 0; }
        .numrow { display: flex; align-items: center; gap: 6px; }
        .unit { color: var(--sbl-muted); min-width: 18px; }
        .log { display: flex; flex-direction: column; gap: 2px; }
        .entry { display: grid; grid-template-columns: 20px 64px 1fr; gap: 6px; font-size: 13px; padding: 5px 0; border-bottom: 1px solid var(--sbl-line2); }
        .entry ha-icon { --mdc-icon-size: 16px; color: var(--sbl-muted); }
        .entry.on ha-icon { color: #ffd54f; } .entry.off ha-icon { color: #90a4ae; } .entry.prep ha-icon { color: #64b5f6; }
        .entry.ticket ha-icon { color: #81c784; } .entry.warn ha-icon { color: #ff8a65; } .entry.test ha-icon { color: #ce93d8; }
        .ts { color: var(--sbl-muted); font-variant-numeric: tabular-nums; }
    `];
}

if (!customElements.get("sbl-zone-panel")) customElements.define("sbl-zone-panel", SblZonePanel);
