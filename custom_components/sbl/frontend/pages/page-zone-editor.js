// SbL – Zonen-Editor: Allgemein, Verhalten, Nachbarn, Szenen. Am Handy als Tabs, alles fingertauglich.
import { LitElement, html, css, shared, entityName, fire, clone, lampHome, lampArea, zoneArea, areaLights, homeLights, t, locale, errText, pickEntities } from "../lib.js";


class PageZoneEditor extends LitElement {
    static properties = {
        hass: { attribute: false },
        tick: { type: Number },
        narrow: { type: Boolean },
        zone: { type: Object },
        zones: { type: Array },
        states: { type: Array },
        settings: { type: Object },
        _z: { state: true },
        _tab: { state: true },
        _scene: { state: true },
        _saving: { state: true },
        _err: { state: true },
        _dirty: { state: true },
    };

    constructor() {
        super();
        this._tab = "general";
        this._scene = "idle";
        this._z = null;
    }

    willUpdate(changed) {
        if (changed.has("zone") && (!this._z || this.zone?.id !== this._z.id)) {
            this._z = this.zone ? clone(this.zone) : this._newZone();
            this._dirty = false;
        }
    }

    _newZone() {
        const d = this.settings?.defaults ?? {};
        const pos = { x: 40 + ((this.zones?.length ?? 0) % 5) * 190, y: 40 + Math.floor((this.zones?.length ?? 0) / 5) * 110 };
        return {
            id: "", name: "", icon: "mdi:texture-box", type: "room", enabled: true, sensors: [], state_entity: "",
            entprellen: { on_ms: d.on_ms ?? 0, off_ms: d.off_ms ?? 60000, sleep_off_ms: d.off_ms ?? 60000, handoff_off_ms: d.off_ms ?? 60000 },
            features: { neighbors: false, extra_times: false, own_state: false },
            ticket: { enabled: false, entity: "", time: d.ticket_s ?? 30 },
            transfer: { neighbors: [], ticket_s: d.ticket_s ?? 30, prepare_pct: d.prepare_pct ?? 15 },
            time_range: { day_mode: false },
            lux: { enabled: false, entity: "", max: 30 },
            follow: { enabled: true, min_pct: 30, radius: 450 }, fade: { enabled: true, pct: 40 },
            states: {
                idle: { blocked: false, transition: 1, fallback: "", lights: {} },
                sleep: { blocked: false, transition: 2, fallback: "", lights: {} },
                nothome: { blocked: true, transition: 0, fallback: "", lights: {} },
                off: { blocked: true, transition: 0, fallback: "", lights: {} },
            },
            dashboard: { position: pos },
        };
    }

    // ── Ändern ───────────────────────────────────────────────────────────────

    _set(path, value) {
        const z = clone(this._z);
        let o = z;
        const keys = path.split(".");
        for (const k of keys.slice(0, -1)) o = o[k] ??= {};
        o[keys.at(-1)] = value;
        this._z = z;
        this._dirty = true;
    }

    _sceneCfg(sid = this._scene) {
        return this._z.states?.[sid] ?? { blocked: false, transition: 1, fallback: "", lights: {} };
    }

    _setScene(patch) {
        const z = clone(this._z);
        z.states ??= {};
        z.states[this._scene] = { ...this._sceneCfg(), ...patch };
        this._z = z;
        this._dirty = true;
    }

    _setLight(entity, patch) {
        const lights = clone(this._sceneCfg().lights ?? {});
        lights[entity] = { ...(lights[entity] ?? { active: true }), ...patch };
        for (const k of Object.keys(patch)) if (patch[k] === undefined) delete lights[entity][k];
        this._setScene({ lights });
    }

    _removeLight(entity) {
        const lights = clone(this._sceneCfg().lights ?? {});
        delete lights[entity];
        this._setScene({ lights });
    }

    _addLight(entity) {
        if (!entity?.startsWith("light.")) return;
        const st = this.hass.states[entity];
        this._setLight(entity, this._captureLight(st) ?? { active: true, brightness: 80 });
    }

    _captureLight(st) {
        if (!st) return null;
        const a = st.attributes ?? {};
        const cfg = { active: true, brightness: st.state === "on" && a.brightness != null ? Math.max(1, Math.round(a.brightness / 2.55)) : 80 };
        if (st.state === "on" && a.color_mode && ["rgb", "rgbw", "rgbww", "hs", "xy"].includes(a.color_mode) && a.rgb_color) cfg.rgb_color = a.rgb_color;
        else if (st.state === "on" && a.color_temp_kelvin) cfg.color_temp_kelvin = a.color_temp_kelvin;
        return cfg;
    }

    _captureAll() {
        const lights = clone(this._sceneCfg().lights ?? {});
        for (const e of Object.keys(lights)) {
            const cap = this._captureLight(this.hass.states[e]);
            if (cap) lights[e] = { ...cap, active: lights[e].active ?? true, ...(lights[e].transition != null ? { transition: lights[e].transition } : {}) };
        }
        this._setScene({ lights });
    }

    async _preview() {
        const lights = this._sceneCfg().lights ?? {};
        try { await this.hass.callWS({ type: "sbl/preview_lights", lights }); } catch (e) { this._err = e.message; }
    }

    _toggleNeighbor(id, on) {
        const nb = new Set(this._z.transfer?.neighbors ?? []);
        on ? nb.add(id) : nb.delete(id);
        this._set("transfer.neighbors", [...nb]);
    }

    async _save() {
        if (!this._z.name?.trim()) { this._err = t("editor.err.name_required"); this._tab = "general"; return; }
        this._saving = true;
        this._err = "";
        try {
            const res = await this.hass.callWS({ type: "sbl/save_zone", zone: this._z });
            this._dirty = false;
            fire(this, "sbl-editor-done", { zoneId: res.zone_id });
        } catch (e) {
            this._err = t("editor.err.save_failed", { error: errText(e) });
        }
        this._saving = false;
    }

    async _delete() {
        if (!this._z.id) return;
        if (!confirm(t("editor.confirm.delete", { name: this._z.name }))) return;
        try {
            await this.hass.callWS({ type: "sbl/delete_zone", zone_id: this._z.id });
            fire(this, "sbl-editor-done", {});
        } catch (e) { this._err = e.message; }
    }

    _cancel() {
        if (this._dirty && !confirm(t("editor.confirm.discard"))) return;
        fire(this, "sbl-editor-done", {});
    }

    // ── Entity-Auswahl ───────────────────────────────────────────────────────

    // filter: Schlüssel aus PICK (lib.js) – jedes Feld zeigt nur passende Entities
    _entities(filter) {
        return pickEntities(this.hass, filter);
    }

    _picker(id, domains, value, onPick, placeholder = t("editor.picker.search")) {
        return html`
            <input list=${id} .value=${value ?? ""} placeholder=${placeholder} autocomplete="off"
                @change=${(e) => onPick(e.target.value.trim())}>
            <datalist id=${id}>
                ${this._entities(domains).map((e) => html`<option value=${e}>${entityName(this.hass, e)}</option>`)}
            </datalist>`;
    }

    // ── Wecklicht ────────────────────────────────────────────────────────────

    // Anlassen, solange ein Sensor über der Schwelle liegt (z. B. Bad-Lüfter bei Luftfeuchte)
    _holdLamps(z) {
        const set = new Set(Object.keys(z.dashboard?.lights ?? {}));
        for (const st of Object.values(z.states ?? {})) for (const e of Object.keys(st.lights ?? {})) set.add(e);
        for (const e of z.hold?.lights ?? []) set.add(e);
        return [...set].filter((e) => e.startsWith("light.") || e.startsWith("switch."));
    }

    _renderHold(z) {
        const h = { enabled: false, entity: "", on_above: 70, off_below: 63, max_min: 120, lights: [], ...(z.hold ?? {}) };
        const cur = h.entity ? this.hass.states[h.entity]?.state : null;
        const val = cur == null || cur === "unavailable" || cur === "unknown" ? t("editor.hold.no_value") : `${cur} %`;
        const numf = (label, key, unit, step = 1) => html`
            <label class="field">${label}
                <div class="row nowrap"><input type="number" inputmode="decimal" min="0" step=${step} .value=${String(h[key])}
                    @change=${(e) => this._set(`hold.${key}`, Number(e.target.value) || 0)}><span class="unit">${unit}</span></div></label>`;
        const toggle = (e, on) => this._set("hold.lights", on ? [...new Set([...(h.lights ?? []), e])] : (h.lights ?? []).filter((x) => x !== e));
        return html`
            <div class="card">
                <h3>${t("editor.hold.title")}</h3>
                <div class="hint" style="margin-top:0">${t("editor.hold.enabled")}</div>
                ${h.enabled ? html`
                <label class="field">${t("editor.hold.sensor")} ${this._picker("hold-list", "humidity", h.entity, (v) => this._set("hold.entity", v))}</label>
                <div class="hint">${t("editor.hold.now", { value: val })}</div>
                <div class="grid2">
                    ${numf(t("editor.hold.on_above"), "on_above", "%")}
                    ${numf(t("editor.hold.off_below"), "off_below", "%")}
                    ${numf(t("editor.hold.max"), "max_min", "min", 5)}
                </div>
                <div class="field">${t("editor.hold.lights")}</div>
                ${this._holdLamps(z).map((e) => html`
                    <label class="check small"><input type="checkbox" .checked=${(h.lights ?? []).includes(e)}
                        @change=${(ev) => toggle(e, ev.target.checked)}>${entityName(this.hass, e)}</label>`)}` : ""}
                <div class="hint">${t("editor.hold.hint")}</div>
            </div>`;
    }

    _wakeLamps(z) {
        const set = new Set(Object.keys(z.dashboard?.lights ?? {}));
        for (const st of Object.values(z.states ?? {})) for (const e of Object.keys(st.lights ?? {})) if (e.startsWith("light.")) set.add(e);
        for (const l of z.wake?.lights ?? []) set.add(l.entity);
        return [...set].filter((e) => e.startsWith("light."));
    }

    _setWakeLight(entity, patch) {
        let list = clone(this._z.wake?.lights ?? []);
        const i = list.findIndex((l) => l.entity === entity);
        if (patch === null) list = list.filter((l) => l.entity !== entity);
        else if (i < 0) list.push({ entity, offset_min: 0, ...patch });
        else list[i] = { ...list[i], ...patch };
        list.sort((a, b) => (a.offset_min ?? 0) - (b.offset_min ?? 0));
        this._set("wake.lights", list);
    }

    _renderWake(z) {
        const w = { start: "04:30", end: "05:00", days: [0, 1, 2, 3, 4], lights: [], color: [255, 205, 65], brightness: 100,
                    only_state: "sleep", skip: [], hold_min: 120, ...(z.wake ?? {}) };
        const days = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => t(`editor.day.${d}`));
        const hex = "#" + w.color.map((c) => Number(c).toString(16).padStart(2, "0")).join("");
        const [sh, sm] = w.start.split(":").map(Number), [eh, em] = w.end.split(":").map(Number);
        let dur = (eh * 60 + em) - (sh * 60 + sm); if (dur <= 0) dur += 1440;
        const chosen = new Map((w.lights ?? []).map((l) => [l.entity, l]));
        const presets = [[t("editor.wake.preset.warm_white"), [255, 205, 65]], [t("editor.wake.preset.soft"), [255, 214, 170]],
                         [t("editor.wake.preset.neutral"), [255, 236, 214]], [t("editor.wake.preset.daylight"), [235, 240, 255]]];
        const [hintA, hintB] = t("editor.wake.hint").split("{event}");
        return html`
            <div class="card">
                <h3>${t("editor.wake.title")}</h3>
                <div class="feat-name">${t("editor.wake.enabled")}</div>
                <div class="hint">${hintA}${hintB != null ? html`<code>sbl_wake</code>${hintB}` : ""}</div>
                ${z.wake?.enabled ? html`
                <div class="grid2">
                    <label class="field">${t("editor.wake.start")}<input type="time" .value=${w.start} @change=${(e) => this._set("wake.start", e.target.value)}></label>
                    <label class="field">${t("editor.wake.end")}<input type="time" .value=${w.end} @change=${(e) => this._set("wake.end", e.target.value)}></label>
                </div>
                <div class="hint">${t("editor.wake.duration", { min: dur })}</div>
                <div class="field">${t("editor.wake.days")}
                    <div class="days">${days.map((d, i) => html`<button class="stab ${w.days.includes(i) ? "on" : ""}"
                        @click=${() => this._set("wake.days", w.days.includes(i) ? w.days.filter((x) => x !== i) : [...w.days, i].sort())}>${d}</button>`)}</div></div>

                <div class="field" style="margin-top:10px">${t("editor.wake.lamps")}</div>
                ${this._wakeLamps(z).map((e) => { const l = chosen.get(e); return html`
                    <div class="list-item ${l ? "" : "off"}">
                        <input type="checkbox" .checked=${!!l} @change=${(ev) => this._setWakeLight(e, ev.target.checked ? {} : null)}>
                        <div class="li-main"><div class="li-title">${entityName(this.hass, e)}</div>
                            <div class="muted small">${e}</div></div>
                        ${l ? html`<label class="inline">${t("editor.wake.offset")}
                            <input type="number" min="0" max=${dur - 1} step="1" .value=${String(l.offset_min ?? 0)}
                                @change=${(ev) => this._setWakeLight(e, { offset_min: Math.max(0, Math.min(dur - 1, Number(ev.target.value) || 0)) })}> min</label>` : ""}
                    </div>`; })}

                <div class="grid2" style="margin-top:10px">
                    <label class="field">${t("editor.wake.color")}
                        <input type="color" class="color" .value=${hex}
                            @change=${(ev) => { const h = ev.target.value; this._set("wake.color", [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16))); }}>
                        <div class="days">${presets.map(([n, c]) => html`<button class="stab" @click=${() => this._set("wake.color", c)}>${n}</button>`)}</div></label>
                    <label class="field">${t("editor.wake.brightness")}
                        <div class="row nowrap"><input type="range" min="10" max="100" step="5" .value=${String(w.brightness)}
                            @input=${(e) => this._set("wake.brightness", Number(e.target.value))}><span class="unit">${w.brightness} %</span></div></label>
                </div>

                <div class="grid2">
                    <label class="field">${t("editor.wake.only_state")}
                        <select @change=${(e) => this._set("wake.only_state", e.target.value)}>
                            ${[["any", t("editor.wake.any_state")], ...(this.states ?? []).map((s) => [s.id, s.label ?? s.id])].map(([id, lab]) =>
                                html`<option value=${id} ?selected=${w.only_state === id}>${lab}</option>`)}
                        </select></label>
                    <label class="field">${t("editor.wake.hold")}
                        <div class="row nowrap"><input type="range" min="10" max="240" step="10" .value=${String(w.hold_min)}
                            @input=${(e) => this._set("wake.hold_min", Number(e.target.value))}><span class="unit">${w.hold_min} min</span></div></label>
                </div>

                <div class="field" style="margin-top:10px">${t("editor.wake.skip_title")}</div>
                ${(w.skip ?? []).map((it, i) => html`
                    <div class="list-item">
                        <div class="li-main"><div class="li-title">${entityName(this.hass, it.entity)}</div>
                            <div class="muted small">${t("editor.wake.skip_now", { entity: it.entity, state: this.hass.states[it.entity]?.state ?? "–" })}</div></div>
                        ${it.entity.startsWith("calendar.") ? html`<label class="inline">${t("editor.wake.keyword")}
                            <input style="width:110px" .value=${it.keyword ?? ""} placeholder=${t("editor.wake.keyword_placeholder")}
                                @change=${(ev) => { const a = clone(w.skip); a[i].keyword = ev.target.value.trim(); this._set("wake.skip", a); }}></label>` : ""}
                        <button class="btn small danger" @click=${() => this._set("wake.skip", w.skip.filter((_, j) => j !== i))}>
                            <ha-icon icon="mdi:close"></ha-icon></button>
                    </div>`)}
                ${this._picker("wake-skip", "wake_skip", "", (v) => {
                    if (v && !w.skip.some((x) => x.entity === v)) this._set("wake.skip", [...w.skip, { entity: v, keyword: "" }]);
                }, t("editor.wake.skip_add"))}
                <div class="hint">${t("editor.wake.skip_hint")}</div>
                ` : ""}
            </div>`;
    }

    // ── Tabs ─────────────────────────────────────────────────────────────────

    // HA-Bereiche sortiert; belegte (anderer Raum) mit Hinweis
    _areaOptions() {
        const areas = Object.values(this.hass?.areas ?? {}).sort((a, b) => a.name.localeCompare(b.name, locale()));
        const used = {};
        for (const o of this.zones ?? []) {
            if ((o.type ?? "room") !== "room" || o.id === this._z.id) continue;
            const a = zoneArea(o, this.hass);
            if (a) used[a] = o.name;
        }
        return areas.map((a) => ({ id: a.area_id, name: a.name, used: used[a.area_id] ?? "" }));
    }

    _pickArea(areaId) {
        const z = this._z;
        const prevName = this.hass.areas?.[zoneArea(z, this.hass)]?.name ?? "";
        this._set("area", areaId);
        const name = this.hass.areas?.[areaId]?.name ?? "";
        // Name vorschlagen, solange keiner (oder noch der alte Vorschlag) drinsteht
        if (name && (!z.name?.trim() || z.name === prevName)) this._set("name", name);
        this._impSel = new Map();   // Auswahl der Vorschau neu (Vorgaben s. _impDefault)
        this._impDone = "";
    }

    // ── Neue Zone aus HA-Bereich: Fundstücke erkennen ───────────────────────

    _areaEntities(areaId) {
        const h = this.hass;
        return Object.values(h?.entities ?? {}).filter((en) => !en.hidden && !en.entity_category
            && (en.area_id ?? h.devices?.[en.device_id]?.area_id) === areaId && h.states[en.entity_id]);
    }

    _impFound(areaId) {
        const h = this.hass;
        const ents = this._areaEntities(areaId);
        const dc = (en) => h.states[en.entity_id]?.attributes?.device_class;
        const bins = ents.filter((en) => en.entity_id.startsWith("binary_sensor."));
        let presence = bins.filter((en) => ["occupancy", "presence"].includes(dc(en)));
        if (!presence.length) presence = bins.filter((en) => dc(en) === "motion");
        if (!presence.length) {
            // Radar-Zähler (Zielanzahl) als Ersatz
            presence = ents.filter((en) => en.entity_id.startsWith("sensor.")
                && /zielanzahl|ziele|target/i.test(`${en.entity_id} ${entityName(h, en.entity_id)}`)
                && !isNaN(parseFloat(h.states[en.entity_id].state))).slice(0, 1);
        }
        const sensors = ents.filter((en) => en.entity_id.startsWith("sensor."));
        const lux = sensors.find((en) => dc(en) === "illuminance");
        const hum = sensors.find((en) => dc(en) === "humidity");
        // vorangehakt: echte Präsenz (kein „Stillstand“-Zusatz); gibt es einen Gesamt-/Raum-Sensor, nur den
        const label = (e) => `${e} ${entityName(h, e)}`;
        let pref = presence.map((en) => en.entity_id).filter((e) => !/stillstand|static|moving|bewegung/i.test(label(e)));
        const whole = pref.filter((e) => /room|raum|gesamt/i.test(label(e)));
        if (whole.length) pref = whole;
        if (!pref.length) pref = presence.slice(0, 1).map((en) => en.entity_id);
        return {
            lights: areaLights(areaId, h),
            presence: presence.map((en) => en.entity_id),
            presencePref: pref,
            lux: lux?.entity_id ?? "",
            humidity: hum?.entity_id ?? "",
        };
    }

    // Häkchen: Vorgabe (Feuchte aus, Präsenz nur die bevorzugten), vom Nutzer überschreibbar
    _impChecked(e, kind, f) {
        if (this._impSel?.has(e)) return this._impSel.get(e);
        if (kind === "humidity") return false;
        if (kind === "presence") return (f ?? this._impFound(this._z.area)).presencePref.includes(e);
        return true;
    }

    _impToggle(e, on) {
        this._impSel = new Map(this._impSel ?? []);
        this._impSel.set(e, on);
        this.requestUpdate();
    }

    _impLightCfg(e, pct, kelvin) {
        const a = this.hass.states[e]?.attributes ?? {};
        const modes = a.supported_color_modes ?? [];
        if (!modes.length || modes.every((m) => m === "onoff")) return { active: true };
        const cfg = { active: true, brightness: pct };
        if (modes.includes("color_temp")) cfg.color_temp_kelvin = Math.min(a.max_color_temp_kelvin ?? kelvin, Math.max(a.min_color_temp_kelvin ?? kelvin, kelvin));
        return cfg;
    }

    _impApply(areaId) {
        const f = this._impFound(areaId);
        const lights = f.lights.filter((e) => this._impChecked(e, "light", f));
        const z = clone(this._z);
        const scene = (pct, kelvin) => Object.fromEntries(lights.map((e) => [e, this._impLightCfg(e, pct, kelvin)]));
        z.states ??= {};
        const ids = new Set([...(this.states ?? []).map((s) => s.id), ...Object.keys(z.states)]);
        for (const sid of ids) {
            const base = { blocked: false, transition: 1, fallback: "", lights: {} };
            if (sid === "idle") z.states[sid] = { ...base, lights: scene(100, 3000) };
            else if (sid === "awake") z.states[sid] = { ...base, transition: 8, lights: scene(40, 2700) };
            else if (sid === "sleep") z.states[sid] = { ...base, transition: 2, lights: Object.fromEntries(lights.map((e) => [e, { active: false }])) };
            else if (sid === "nothome" || sid === "off") z.states[sid] = { blocked: true, transition: 0, fallback: "", lights: {} };
            else z.states[sid] = { ...base, fallback: "idle" };
        }
        const pres = f.presence.filter((e) => this._impChecked(e, "presence", f));
        const have = new Set((z.sensors ?? []).map((s) => s.entity));
        z.sensors = [...(z.sensors ?? []), ...pres.filter((e) => !have.has(e)).map((e) => ({ entity: e, min: 1 }))];
        if (f.lux && this._impChecked(f.lux, "lux", f)) z.lux = { ...(z.lux ?? {}), enabled: true, entity: f.lux, max: z.lux?.max ?? 30, from_zone: "" };
        if (f.humidity && this._impChecked(f.humidity, "humidity", f)) {
            // gehalten werden Schalter (Lüfter hängt meist mit dran), sonst alle Lampen
            const sw = lights.filter((e) => /lichtschalter|schalter|switch/i.test(`${e} ${entityName(this.hass, e)}`));
            z.hold = { enabled: true, entity: f.humidity, on_above: 70, off_below: 63, max_min: 120, lights: sw.length ? sw : lights };
        }
        z.area = areaId;
        this._z = z;
        this._dirty = true;
        this._impDone = areaId;
    }

    // Präsenz-taugliche Sensoren im ganzen Haus; die aus den Bereichen `areaIds` zuerst
    _presenceCands(areaIds) {
        const h = this.hass;
        const want = new Set(areaIds.filter(Boolean));
        const out = [];
        for (const en of Object.values(h?.entities ?? {})) {
            if (en.hidden || en.entity_category || !h.states[en.entity_id]) continue;
            const e = en.entity_id, st = h.states[e];
            const dc = st.attributes?.device_class;
            const ok = (e.startsWith("binary_sensor.") && ["occupancy", "presence", "motion"].includes(dc))
                || (e.startsWith("sensor.") && /zielanzahl|ziele|target/i.test(`${e} ${entityName(h, e)}`) && !isNaN(parseFloat(st.state)));
            if (!ok) continue;
            const area = en.area_id ?? h.devices?.[en.device_id]?.area_id ?? "";
            out.push({ e, area, near: want.has(area) });
        }
        return out.sort((a, b) => (b.near - a.near) || entityName(h, a.e).localeCompare(entityName(h, b.e), locale()));
    }

    _sensorSelect(cands, nearLabel) {
        const cur = this._z.sensors?.[0]?.entity ?? "";
        const opt = (c) => html`<option value=${c.e} ?selected=${c.e === cur}>${entityName(this.hass, c.e)} · ${this.hass.states[c.e]?.state ?? ""}</option>`;
        const near = cands.filter((c) => c.near), far = cands.filter((c) => !c.near);
        return html`
            <select @change=${(e) => this._set("sensors", e.target.value ? [{ entity: e.target.value, min: 1 }, ...(this._z.sensors ?? []).slice(1)] : (this._z.sensors ?? []).slice(1))}>
                <option value="" ?selected=${!cur}>${t("editor.setup.sensor_choose")}</option>
                ${near.length ? html`<optgroup label=${nearLabel}>${near.map(opt)}</optgroup>` : ""}
                ${far.length ? html`<optgroup label=${t("editor.setup.sensor_other")}>${far.map(opt)}</optgroup>` : ""}
            </select>`;
    }

    // Unterzone: Lampen aus dem Raum anhaken → Szenen der Unterzone = Raumszene, nur diese Lampen
    _subLamps(parent) {
        return parent ? homeLights(parent, this.zones ?? [], this.hass) : [];
    }

    _subToggleLamp(parent, e, on) {
        const z = clone(this._z);
        const chosen = new Set(Object.values(z.states ?? {}).flatMap((st) => Object.keys(st.lights ?? {})));
        on ? chosen.add(e) : chosen.delete(e);
        z.states ??= {};
        const ids = new Set([...(this.states ?? []).map((st) => st.id), ...Object.keys(parent.states ?? {})]);
        for (const sid of ids) {
            const ps = parent.states?.[sid] ?? { blocked: false, transition: 1, fallback: "", lights: {} };
            const lights = {};
            for (const l of chosen) {
                if (ps.lights?.[l]) lights[l] = clone(ps.lights[l]);
                else if (!ps.blocked && !ps.fallback && sid !== "sleep") lights[l] = { active: true, brightness: 80 };
            }
            z.states[sid] = { blocked: !!ps.blocked, transition: ps.transition ?? 1, fallback: ps.fallback ?? "", lights };
        }
        this._z = z;
        this._dirty = true;
    }

    _renderSubSetup() {
        const z = this._z;
        if (z.id || z.type !== "sub") return "";
        const parent = (this.zones ?? []).find((o) => o.id === z.parent);
        if (!parent) return html`<div class="card"><h3>${t("editor.setup.sub_title")}</h3><div class="hint">${t("editor.setup.sub_pick_room")}</div></div>`;
        const lamps = this._subLamps(parent);
        const chosen = new Set(Object.values(z.states ?? {}).flatMap((st) => Object.keys(st.lights ?? {})));
        return html`
            <div class="card">
                <h3>${t("editor.setup.sub_title")}</h3>
                <label class="field">${t("editor.setup.sensor")}
                    ${this._sensorSelect(this._presenceCands([zoneArea(parent, this.hass)]), t("editor.setup.sensor_near_room", { room: parent.name }))}</label>
                <div class="imp-head">${t("editor.setup.sub_lamps", { room: parent.name })}</div>
                ${lamps.length ? lamps.map((e) => html`
                    <label class="imp-row"><input type="checkbox" .checked=${chosen.has(e)} @change=${(ev) => this._subToggleLamp(parent, e, ev.target.checked)}>
                        <span><span class="imp-name">${entityName(this.hass, e)}</span><span class="imp-sub">${e}</span></span></label>`)
                    : html`<div class="muted">${t("editor.setup.sub_no_lamps")}</div>`}
                <div class="hint">${t("editor.setup.sub_hint", { room: parent.name })}</div>
            </div>`;
    }

    // Tür: Nachbarräume, Sensor, Ticket/Vorbereiten
    _renderDoorSetup() {
        const z = this._z;
        if (z.id || z.type !== "transfer") return "";
        const rooms = (this.zones ?? []).filter((o) => (o.type ?? "room") === "room");
        const nb = z.transfer?.neighbors ?? [];
        const areas = rooms.filter((o) => nb.includes(o.id)).map((o) => zoneArea(o, this.hass));
        const tf = z.transfer ?? {};
        return html`
            <div class="card">
                <h3>${t("editor.setup.door_title")}</h3>
                <div class="imp-head">${t("editor.setup.door_rooms")}</div>
                <div class="checks">${rooms.map((o) => html`
                    <label class="check"><input type="checkbox" .checked=${nb.includes(o.id)} @change=${(e) => this._toggleNeighbor(o.id, e.target.checked)}>
                        <ha-icon icon=${o.icon || "mdi:texture-box"}></ha-icon>${o.name}</label>`)}</div>
                ${nb.length === 1 ? html`<div class="hint">${t("editor.setup.door_one")}</div>` : ""}
                <label class="field">${t("editor.setup.sensor")}
                    ${this._sensorSelect(this._presenceCands(areas), t("editor.setup.sensor_near_rooms"))}</label>
                <div class="grid2">
                    <label class="field">${t("editor.neighbors.ticket_duration")}
                        <div class="row nowrap"><input type="number" min="1" .value=${String(tf.ticket_s ?? 20)}
                            @change=${(e) => this._set("transfer.ticket_s", Number(e.target.value))}><span class="unit">s</span></div></label>
                    <label class="field">${t("editor.neighbors.prepare")}
                        <div class="row nowrap"><input type="range" min="0" max="100" step="5" .value=${String(tf.prepare_pct ?? 30)}
                            @input=${(e) => this._set("transfer.prepare_pct", Number(e.target.value))}>
                        <span class="unit">${tf.prepare_pct ? `${tf.prepare_pct} %` : t("editor.neighbors.prepare_off")}</span></div></label>
                </div>
                <div class="hint">${t("editor.setup.door_hint")}</div>
            </div>`;
    }

    // Tür ohne eigene Lampen: keine Szenen/Zeitfenster/Lichtsensor anzeigen
    _doorNoLamps() {
        const z = this._z;
        return z?.type === "transfer" && !this._featOn(z, "own_light");
    }

    _renderImport() {
        const z = this._z;
        if (z.id || (z.type ?? "room") !== "room" || !z.area) return "";
        const f = this._impFound(z.area);
        const nLights = f.lights.filter((e) => this._impChecked(e, "light", f)).length;
        const nPres = f.presence.filter((e) => this._impChecked(e, "presence", f)).length;
        const parts = [t("editor.import.lights", { n: nLights }), t("editor.import.presence", { n: nPres })];
        if (f.lux) parts.push(t("editor.import.lux", { n: this._impChecked(f.lux, "lux", f) ? 1 : 0 }));
        if (f.humidity) parts.push(t("editor.import.humidity", { n: this._impChecked(f.humidity, "humidity", f) ? 1 : 0 }));
        const row = (e, kind, extra = "") => html`
            <label class="imp-row"><input type="checkbox" .checked=${this._impChecked(e, kind, f)}
                @change=${(ev) => this._impToggle(e, ev.target.checked)}>
                <span><span class="imp-name">${entityName(this.hass, e)}</span><span class="imp-sub">${extra ? `${extra} · ${e}` : e}</span></span></label>`;
        const empty = !f.lights.length && !f.presence.length && !f.lux && !f.humidity;
        return html`
            <div class="card">
                <h3>${t("editor.import.title")}</h3>
                ${empty ? html`<div class="hint">${t("editor.import.nothing")}</div>` : html`
                <div class="imp-found">${t("editor.import.found", { list: parts.join(" · ") })}</div>
                ${f.lights.length ? html`<div class="imp-head">${t("editor.import.h_lights")}</div>${f.lights.map((e) => row(e, "light"))}` : ""}
                ${f.presence.length ? html`<div class="imp-head">${t("editor.import.h_presence")}</div>${f.presence.map((e) => row(e, "presence"))}` : ""}
                ${f.lux ? html`<div class="imp-head">${t("editor.import.h_lux")}</div>${row(f.lux, "lux", t("editor.import.lux_point"))}` : ""}
                ${f.humidity ? html`<div class="imp-head">${t("editor.import.h_humidity")}</div>${row(f.humidity, "humidity", t("editor.import.hum_rule"))}` : ""}
                <div class="row" style="margin-top:10px">
                    <button class="btn primary" @click=${() => this._impApply(z.area)}>
                        <ha-icon icon="mdi:auto-fix"></ha-icon>${t("editor.import.apply")}</button>
                    ${this._impDone === z.area ? html`<span class="muted">${t("editor.import.done")}</span>` : ""}
                </div>
                <div class="hint">${t("editor.import.hint")}</div>`}
            </div>`;
    }

    _renderArea() {
        const z = this._z;
        if ((z.type ?? "room") !== "room") return "";
        const cur = zoneArea(z, this.hass);
        return html`
            <label class="field">${t("editor.area.label")}
                <select @change=${(e) => this._pickArea(e.target.value)}>
                    <option value="" ?selected=${!cur}>${t("editor.area.none")}</option>
                    ${this._areaOptions().map((a) => html`
                        <option value=${a.id} ?selected=${a.id === cur}>${a.used ? t("editor.area.used", { area: a.name, zone: a.used }) : a.name}</option>`)}
                </select></label>
            <div class="hint" style="margin-bottom:12px">${z.area ? t("editor.area.hint") : cur ? t("editor.area.guessed") : t("editor.area.hint")}</div>`;
    }

    // ── Funktionen (pro Zone an/aus) ─────────────────────────────────────────

    // Reihenfolge = Anzeige. flag: eigener „enabled“-Schalter im Block; sonst features.<id>.
    _featureList(z) {
        // Raum: alles. Tür: „Eigenes Licht“, mit Licht dazu Lichtsensor/Zeiten/Zustand. Unterzone: nichts (übernimmt den Raum).
        const type = z.type ?? "room", room = type === "room", door = type === "transfer";
        const lit = door && this._featOn(z, "own_light");
        return [
            { id: "own_light", show: door },
            { id: "follow", show: room },
            { id: "fade", show: room },
            { id: "dimmer", show: room },
            { id: "hold", show: room },
            { id: "wake", show: room },
            { id: "lux", show: room || lit },
            { id: "ticket", show: room },
            { id: "extra_times", show: room || lit },
            { id: "neighbors", show: room },
            { id: "own_state", show: room || lit },
        ].filter((f) => f.show);
    }

    _featOn(z, id) {
        if (id === "neighbors" && z.type === "transfer") return true;
        if (["extra_times", "neighbors", "own_state", "own_light"].includes(id)) return !!z.features?.[id];
        return !!z[id]?.enabled;
    }

    _setFeature(id, on) {
        if (!["extra_times", "neighbors", "own_state", "own_light"].includes(id)) { this._set(`${id}.enabled`, on); return; }
        if (id === "own_light" && !on) {
            // Lampen in den Szenen der Tür würden sonst weiter geschaltet – nur nach Rückfrage entfernen
            const used = Object.values(this._z.states ?? {}).some((st) => Object.keys(st.lights ?? {}).length);
            if (used && !confirm(t("editor.features.own_light_off_confirm"))) { this.requestUpdate(); return; }
            const st = clone(this._z.states ?? {});
            for (const k of Object.keys(st)) st[k].lights = {};
            this._set("states", st);
            for (const k of ["extra_times", "own_state"]) if (this._z.features?.[k]) this._setFeature(k, false);
            this._set("lux.enabled", false);
        }
        this._set(`features.${id}`, on);
        const ep = this._z.entprellen ?? {};
        if (id === "extra_times") {
            const d = this.settings?.defaults ?? {};
            // an: sinnvolle Startwerte, solange beide noch der normalen Zeit entsprechen; aus: überall normale Zeit
            if (on && ep.sleep_off_ms === ep.off_ms && ep.handoff_off_ms === ep.off_ms) {
                this._set("entprellen.sleep_off_ms", Math.max(ep.off_ms, d.sleep_off_ms ?? 300000));
                this._set("entprellen.handoff_off_ms", Math.min(ep.off_ms, d.handoff_off_ms ?? 10000));
            } else if (!on) {
                this._set("entprellen.sleep_off_ms", ep.off_ms);
                this._set("entprellen.handoff_off_ms", ep.off_ms);
            }
        }
        if (id === "own_state" && !on) this._set("state_entity", "");
    }

    _renderFeatures() {
        const z = this._z;
        if (!this._featureList(z).length) return html`<div class="card"><div class="hint" style="margin-top:0">${t("editor.features.sub_hint")}</div></div>`;
        return html`
            <div class="card">
                <h3>${t("editor.features.title")}</h3>
                <div class="hint" style="margin-top:0">${t("editor.features.hint")}</div>
                <div class="feats">${this._featureList(z).map((f) => html`
                    <label class="feat ${this._featOn(z, f.id) ? "on" : ""}">
                        <input type="checkbox" .checked=${this._featOn(z, f.id)} @change=${(e) => this._setFeature(f.id, e.target.checked)}>
                        <div><div class="feat-name">${t(`feature.${f.id}.name`)}</div>
                        <div class="muted">${t(`feature.${f.id}.short`)}</div></div>
                    </label>`)}</div>
            </div>`;
    }

    _renderGeneral() {
        const z = this._z;
        return html`
            <div class="card">
                ${this._renderArea()}
                <div class="grid2">
                    <label class="field">${t("editor.general.name")}
                        <input .value=${z.name} placeholder=${z.type === "sub" ? t("editor.setup.sub_name_placeholder", { room: (this.zones ?? []).find((o) => o.id === z.parent)?.name ?? t("editor.setup.room") }) : z.type === "transfer" ? t("editor.setup.door_name_placeholder") : t("editor.general.name_placeholder")} @input=${(e) => this._set("name", e.target.value)}></label>
                    <label class="field">${t("editor.general.icon")}
                        <div class="row nowrap"><ha-icon icon=${z.icon || "mdi:texture-box"}></ha-icon>
                        <input .value=${z.icon} @change=${(e) => this._set("icon", e.target.value.trim())}></div></label>
                </div>
                <div class="seg">
                    <button class=${z.type === "room" ? "on" : ""} @click=${() => this._set("type", "room")}>
                        <ha-icon icon="mdi:sofa-outline"></ha-icon>${t("editor.type.room")}</button>
                    <button class=${z.type === "transfer" ? "on" : ""} @click=${() => { this._set("type", "transfer"); if (z.icon === "mdi:texture-box") this._set("icon", "mdi:door");
                        if (!z.id) { this._set("transfer.ticket_s", 20); this._set("transfer.prepare_pct", 30); } }}>
                        <ha-icon icon="mdi:door"></ha-icon>${t("editor.type.transfer")}</button>
                    <button class=${z.type === "sub" ? "on" : ""} @click=${() => { this._set("type", "sub"); if (z.icon === "mdi:texture-box") this._set("icon", "mdi:sofa-single-outline"); }}>
                        <ha-icon icon="mdi:select-group"></ha-icon>${t("editor.type.sub")}</button>
                </div>
                ${z.type === "sub" ? html`
                <label class="field" style="margin-top:8px">${t("editor.general.parent")}
                    <select @change=${(e) => this._set("parent", e.target.value)}>
                        <option value="" ?selected=${!z.parent}>${t("editor.general.parent_choose")}</option>
                        ${(this.zones ?? []).filter((o) => (o.type ?? "room") === "room" && o.id !== z.id).map((o) => html`
                            <option value=${o.id} ?selected=${o.id === z.parent}>${o.name}</option>`)}
                    </select></label>
                <div class="hint">${t("editor.general.sub_hint")}</div>` : ""}
                <div class="hint">${t("editor.general.transfer_hint")}</div>
            </div>
            ${this._renderImport()}
            ${this._renderSubSetup()}
            ${this._renderDoorSetup()}

            <div class="card">
                <h3>${t("editor.sensors.title")}</h3>
                ${(z.sensors ?? []).map((s, i) => {
                    const st = this.hass.states[s.entity];
                    const numeric = st && !isNaN(parseFloat(st.state)) && s.entity.startsWith("sensor.");
                    return html`
                        <div class="list-item">
                            <div class="li-main">
                                <div class="li-title">${entityName(this.hass, s.entity)}</div>
                                <div class="muted">${t("editor.sensors.now", { entity: s.entity, state: st?.state ?? t("editor.common.not_found") })}</div>
                                ${numeric ? html`<label class="inline">${t("editor.sensors.occupied_from")}
                                    <input type="number" min="0" step="1" .value=${String(s.min ?? 1)}
                                        @change=${(e) => { const arr = clone(z.sensors); arr[i].min = Number(e.target.value); this._set("sensors", arr); }}>
                                    ${t("editor.sensors.counts_people")}</label>` : ""}
                            </div>
                            <button class="btn small danger" @click=${() => this._set("sensors", z.sensors.filter((_, j) => j !== i))}>
                                <ha-icon icon="mdi:delete-outline"></ha-icon></button>
                        </div>`;
                })}
                ${this._picker("sensor-list", "presence", "", (v) => {
                    if (v && this.hass.states[v] && !(z.sensors ?? []).some((s) => s.entity === v)) {
                        this._set("sensors", [...(z.sensors ?? []), { entity: v, min: 1 }]);
                    }
                    this.renderRoot.querySelector("input[list=sensor-list]").value = "";
                }, t("editor.sensors.add"))}
                <div class="hint">${t("editor.sensors.hint")}</div>
            </div>

            ${this._renderFeatures()}

            ${this._featOn(z, "own_state") ? html`<div class="card">
                <h3>${t("editor.state.title")}</h3>
                <label class="field">${t("editor.state.entity", { entity: this.settings?.state_entity_id ?? "" })}
                    ${this._picker("state-ent", "state", z.state_entity, (v) => this._set("state_entity", v))}</label>
                <div class="hint">${t("editor.state.hint")}</div>
            </div>` : ""}`;
    }

    _renderBehavior() {
        const z = this._z, ft = (id) => this._featOn(z, id), ep = z.entprellen, tr = z.time_range, tk = z.ticket, lx = z.lux;
        const sec = (ms) => Math.round((ms ?? 0) / 100) / 10;
        const num = (label, val, unit, onc, step = 1, hint = "") => html`
            <label class="field">${label}
                <div class="row nowrap"><input type="number" inputmode="decimal" min="0" step=${step} .value=${String(val)}
                    @change=${(e) => onc(Number(e.target.value))}><span class="unit">${unit}</span></div>
                ${hint ? html`<span class="hint">${hint}</span>` : ""}</label>`;
        return html`
            <div class="card">
                <h3>${t("editor.times.title")}</h3>
                <div class="grid2">
                    ${num(t("editor.times.on_delay"), sec(ep.on_ms), "s", (v) => this._set("entprellen.on_ms", Math.round(v * 1000)), 0.1, t("editor.times.on_delay_hint"))}
                    ${num(t("editor.times.off_delay"), sec(ep.off_ms), "s", (v) => this._set("entprellen.off_ms", Math.round(v * 1000)), 1, t("editor.times.off_delay_hint"))}
                    ${this._featOn(z, "extra_times") ? html`
                    ${num(t("editor.times.sleep_off"), sec(ep.sleep_off_ms), "s", (v) => this._set("entprellen.sleep_off_ms", Math.round(v * 1000)), 1, t("editor.times.sleep_off_hint"))}
                    ${num(t("editor.times.handoff_off"), sec(ep.handoff_off_ms), "s", (v) => this._set("entprellen.handoff_off_ms", Math.round(v * 1000)), 1, t("editor.times.handoff_off_hint"))}` : ""}
                </div>
            </div>

            ${this._doorNoLamps() || z.type === "sub" ? "" : html`<div class="card">
                <h3>${t("editor.window.title")}</h3>
                <div class="seg">
                    <button class=${!tr?.day_mode ? "on" : ""} @click=${() => this._set("time_range.day_mode", false)}>${t("editor.window.global")}</button>
                    <button class=${tr?.day_mode ? "on" : ""} @click=${() => this._set("time_range.day_mode", true)}>${t("editor.window.always")}</button>
                </div>
                <div class="hint">${tr?.day_mode ? t("editor.window.always_hint") : t("editor.window.global_hint")}</div>
            </div>`}

            ${ft("lux") && !this._doorNoLamps() && z.type !== "sub" ? html`
            <div class="card">
                <h3>${t("editor.lux.title")}</h3>
                ${tr?.day_mode ? html`<div class="hint">${t("editor.lux.day_mode")}</div>` : ""}
                ${lx.enabled && lx.from_zone ? html`<div class="hint">${t("editor.lux.shared", { zone: (this.zones ?? []).find((o) => o.id === lx.from_zone)?.name ?? lx.from_zone })}</div>` : ""}
                ${lx.enabled ? html`<div class="grid2">
                    ${lx.from_zone ? "" : html`<label class="field">${t("editor.lux.sensor")} ${this._picker("lux-list", "illuminance", lx.entity, (v) => this._set("lux.entity", v))}</label>`}
                    ${num(t("editor.lux.below"), lx.max, "lx", (v) => this._set("lux.max", v))}
                </div>` : ""}
                <div class="hint">${t("editor.lux.hint", { max: lx.max ?? 30 })}</div>
                ${lx.enabled && lx.entity ? html`<div class="hint">${t("editor.lux.now", { value: this.hass.states[lx.entity]?.state ?? "–" })}</div>` : ""}
            </div>` : ""}

            ${(z.type ?? "room") === "room" && ft("hold") ? this._renderHold(z) : ""}

            ${(z.type ?? "room") === "room" ? html`
            ${ft("follow") || ft("fade") ? html`<div class="card">
                <h3>${t("editor.follow.title")}</h3>
                ${z.follow?.enabled ? html`<div class="feat-name">${t("editor.follow.enabled")}</div>
                <div class="hint" style="margin-top:0">${t("editor.follow.hint")}</div>` : ""}
                ${z.follow?.enabled ? html`<div class="grid2">
                    <label class="field">${t("editor.follow.far")}
                        <div class="row nowrap"><input type="range" min="0" max="100" step="5" .value=${String(z.follow.min_pct ?? 30)}
                            @input=${(e) => this._set("follow.min_pct", Number(e.target.value))}><span class="unit">${z.follow.min_pct ?? 30} %</span></div>
                        <span class="hint">${t("editor.follow.far_hint")}</span></label>
                    <label class="field">${t("editor.follow.radius")}
                        <div class="row nowrap"><input type="range" min="100" max="1200" step="50" .value=${String(z.follow.radius ?? 450)}
                            @input=${(e) => this._set("follow.radius", Number(e.target.value))}><span class="unit">${z.follow.radius ?? 450} px</span></div>
                        <span class="hint">${t("editor.follow.radius_hint")}</span></label>
                    <div class="field" style="grid-column:1/-1">${t("editor.follow.states")}
                        <div class="row" style="flex-wrap:wrap;gap:4px 14px">${(this.states ?? []).filter((s) => !["off", "nothome"].includes(s.id)).map((s) => html`
                            <label class="check"><input type="checkbox" .checked=${!(z.follow.off_states ?? []).includes(s.id)}
                                @change=${(e) => this._set("follow.off_states", e.target.checked
                                    ? (z.follow.off_states ?? []).filter((x) => x !== s.id)
                                    : [...(z.follow.off_states ?? []), s.id])}>${s.label ?? s.id}</label>`)}</div>
                        <span class="hint">${t("editor.follow.states_hint")}</span></div>
                </div>` : ""}
                ${z.fade?.enabled ? html`<div class="feat-name" style="margin-top:10px">${t("editor.fade.enabled")}</div>
                <div class="hint" style="margin-top:0">${t("editor.fade.hint")}</div>` : ""}
                ${z.fade?.enabled ? html`
                    <label class="field">${t("editor.fade.brightness")}
                        <div class="row nowrap"><input type="range" min="5" max="90" step="5" .value=${String(z.fade.pct ?? 40)}
                            @input=${(e) => this._set("fade.pct", Number(e.target.value))}><span class="unit">${z.fade.pct ?? 40} %</span></div></label>` : ""}
            </div>` : ""}

            ${ft("dimmer") ? html`<div class="card">
                <h3>${t("editor.dimmer.title")}</h3>
                <div class="hint" style="margin-top:0">${t("editor.dimmer.enabled")}</div>
                <div class="hint">${t("editor.dimmer.hint")}</div>
                ${z.dimmer?.enabled ? html`
                    <label class="field">${t("editor.dimmer.button")}
                        ${this._picker("dimmer-list", "button", z.dimmer.entity, (v) => this._set("dimmer.entity", v), t("editor.dimmer.button_placeholder"))}</label>
                    <div class="hint">${t("editor.dimmer.now", { state: this.hass.states[z.dimmer.entity]?.state || "–" })}</div>
                    <div class="grid2">
                    <label class="field">${t("editor.dimmer.step")}
                        <div class="row nowrap"><input type="range" min="2" max="25" step="1" .value=${String(z.dimmer.step ?? 10)}
                            @input=${(e) => this._set("dimmer.step", Number(e.target.value))}><span class="unit">${z.dimmer.step ?? 10} %</span></div></label>
                    <label class="field">${t("editor.dimmer.memory")}
                        <div class="row nowrap"><input type="range" min="0" max="120" step="5" .value=${String(z.dimmer.memory_min ?? 30)}
                            @input=${(e) => this._set("dimmer.memory_min", Number(e.target.value))}><span class="unit">${z.dimmer.memory_min ?? 30} min</span></div>
                        <span class="hint">${t("editor.dimmer.memory_hint")}</span></label>
                    </div>` : ""}
            </div>` : ""}
            ${ft("wake") ? this._renderWake(z) : ""}` : ""}

            ${ft("ticket") && (z.type ?? "room") === "room" ? html`<div class="card">
                <h3>${t("editor.ticket.title")}</h3>
                <div class="hint" style="margin-top:0">${t("editor.ticket.enabled")}</div>
                <div class="hint">${t("editor.ticket.hint")}</div>
                ${tk.enabled ? html`<div class="grid2">
                    <label class="field">${t("editor.ticket.giver")}
                        ${this._picker("ticket-list", "ticket", tk.entity, (v) => this._set("ticket.entity", v))}</label>
                    ${num(t("editor.ticket.giver_duration"), tk.time, "s", (v) => this._set("ticket.time", v))}
                </div>` : ""}
            </div>` : ""}`;
    }

    _renderNeighbors() {
        const z = this._z, tf = z.transfer;
        const others = (this.zones ?? []).filter((o) => o.id !== z.id);
        const incoming = others.filter((o) => (o.transfer?.neighbors ?? []).includes(z.id));
        return html`
            <div class="card">
                <h3>${t("editor.neighbors.title", { name: z.name || t("editor.neighbors.this_zone") })}</h3>
                ${others.length ? html`<div class="checks">${others.map((o) => html`
                    <label class="check"><input type="checkbox" .checked=${(tf.neighbors ?? []).includes(o.id)}
                        @change=${(e) => this._toggleNeighbor(o.id, e.target.checked)}>
                        <ha-icon icon=${o.icon || "mdi:texture-box"}></ha-icon>${o.name}</label>`)}</div>`
                    : html`<div class="muted">${t("editor.neighbors.no_rooms")}</div>`}
                <div class="grid2">
                    <label class="field">${t("editor.neighbors.ticket_duration")}
                        <div class="row nowrap"><input type="number" min="1" .value=${String(tf.ticket_s)}
                            @change=${(e) => this._set("transfer.ticket_s", Number(e.target.value))}><span class="unit">s</span></div></label>
                    <label class="field">${t("editor.neighbors.prepare")}
                        <div class="row nowrap"><input type="range" min="0" max="100" step="5" .value=${String(tf.prepare_pct)}
                            @input=${(e) => this._set("transfer.prepare_pct", Number(e.target.value))}>
                        <span class="unit">${tf.prepare_pct ? `${tf.prepare_pct} %` : t("editor.neighbors.prepare_off")}</span></div></label>
                </div>
                <div class="hint">${t("editor.neighbors.hint")}</div>
            </div>
            ${incoming.length ? html`<div class="card"><h3>${t("editor.neighbors.incoming")}</h3>
                <div class="row">${incoming.map((o) => html`<span class="chip"><ha-icon icon=${o.icon || "mdi:door"}></ha-icon>${o.name}</span>`)}</div></div>` : ""}`;
    }

    _renderScenes() {
        const cfg = this._sceneCfg();
        const lights = cfg.lights ?? {};
        const allStates = this.states ?? [];
        return html`
            <div class="scene-tabs">
                ${allStates.map((s) => {
                    const c = this._z.states?.[s.id];
                    const n = Object.keys(c?.lights ?? {}).length;
                    return html`<button class="stab ${this._scene === s.id ? "on" : ""} ${c?.blocked ? "blocked" : ""}"
                        @click=${() => { this._scene = s.id; }}>
                        <ha-icon icon=${s.icon}></ha-icon>${s.label}${c?.blocked ? " ⛔" : n ? ` (${n})` : ""}</button>`;
                })}
            </div>
            <div class="card">
                <div class="row">
                    <label class="check"><input type="checkbox" .checked=${!!cfg.blocked}
                        @change=${(e) => this._setScene({ blocked: e.target.checked })}> ${t("editor.scenes.blocked")}</label>
                </div>
                ${cfg.blocked ? html`<div class="hint">${t("editor.scenes.blocked_hint")}</div>` : html`
                <div class="grid2">
                    <label class="field">${t("editor.scenes.transition")}
                        <div class="row nowrap"><input type="number" min="0" step="0.5" .value=${String(cfg.transition ?? 0)}
                            @change=${(e) => this._setScene({ transition: Number(e.target.value) })}><span class="unit">s</span></div></label>
                    <label class="field">${t("editor.scenes.off_after")}
                        <div class="row nowrap"><input type="number" min="0" step="0.5" placeholder="–" .value=${cfg.off_ms ? String(Math.round(cfg.off_ms / 6000) / 10) : ""}
                            @change=${(e) => this._setScene({ off_ms: Math.max(0, Math.round(Number(e.target.value || 0) * 60000)) })}><span class="unit">min</span></div>
                        <span class="hint">${t("editor.scenes.off_after_hint")}</span></label>
                    <label class="field">${t("editor.scenes.fallback")}
                        <select @change=${(e) => this._setScene({ fallback: e.target.value })}>
                            <option value="" ?selected=${!cfg.fallback}>–</option>
                            ${allStates.filter((s) => s.id !== this._scene).map((s) => html`
                                <option value=${s.id} ?selected=${cfg.fallback === s.id}>${s.label}</option>`)}
                        </select></label>
                </div>`}
            </div>
            ${cfg.blocked ? "" : html`
            <div class="card">
                <h3>${t("editor.scenes.lights_title", { scene: allStates.find((s) => s.id === this._scene)?.label ?? this._scene })}</h3>
                ${Object.entries(lights).filter(([e]) => !this._foreignRoom(e)).map(([e, c]) => this._renderLight(e, c))}
                ${Object.keys(lights).some((e) => this._foreignRoom(e)) ? html`
                    <h4 class="foreign-h">${t("editor.scenes.foreign")}</h4>
                    ${Object.entries(lights).filter(([e]) => this._foreignRoom(e)).map(([e, c]) => this._renderLight(e, c))}` : ""}
                ${this._picker("light-list", "light", "", (v) => {
                    this._addLight(v);
                    this.renderRoot.querySelector("input[list=light-list]").value = "";
                }, t("editor.scenes.add_light"))}
                <div class="row" style="margin-top:10px">
                    <button class="btn" @click=${this._captureAll} ?disabled=${!Object.keys(lights).length}>
                        <ha-icon icon="mdi:content-copy"></ha-icon>${t("editor.scenes.capture")}</button>
                    <button class="btn" @click=${this._preview} ?disabled=${!Object.keys(lights).length}>
                        <ha-icon icon="mdi:eye-outline"></ha-icon>${t("editor.scenes.preview")}</button>
                </div>
                <div class="hint">${t("editor.scenes.hint")}</div>
            </div>`}`;
    }

    // Name des Raums, wenn die Lampe nicht zu dieser Zone gehört (sonst "")
    _foreignRoom(e) {
        const z = this._z;
        if (!z || z.type === "transfer") return "";
        const roomId = z.type === "sub" ? z.parent : z.id;
        const home = lampHome(e, this.zones ?? [], this.hass);
        if (!home || home === roomId) return "";
        return (this.zones ?? []).find((o) => o.id === home)?.name ?? this.hass?.areas?.[lampArea(e, this.hass)]?.name ?? t("editor.scenes.other_room");
    }

    _renderLight(entity, c) {
        const st = this.hass.states[entity];
        const modes = st?.attributes?.supported_color_modes ?? [];
        const canColor = modes.some((m) => ["rgb", "rgbw", "rgbww", "hs", "xy"].includes(m));
        const canTemp = modes.includes("color_temp") || canColor;
        const minK = st?.attributes?.min_color_temp_kelvin ?? 2200, maxK = st?.attributes?.max_color_temp_kelvin ?? 6500;
        const mode = c.rgb_color ? "rgb" : c.color_temp_kelvin ? "temp" : "none";
        const hex = c.rgb_color ? "#" + c.rgb_color.map((v) => v.toString(16).padStart(2, "0")).join("") : "#ffffff";
        return html`
            <div class="light ${c.active === false ? "inactive" : ""}">
                <div class="row nowrap">
                    <input type="checkbox" .checked=${c.active !== false} title=${t("editor.light.active")}
                        @change=${(ev) => this._setLight(entity, { active: ev.target.checked })}>
                    <div class="li-main">
                        <div class="li-title">${entityName(this.hass, entity)}${this._foreignRoom(entity) ? html` <span class="room-tag">${this._foreignRoom(entity)}</span>` : ""}</div>
                        <div class="muted">${entity} · ${st?.state ?? t("editor.common.not_found")}</div>
                    </div>
                    <button class="btn small danger" @click=${() => this._removeLight(entity)}><ha-icon icon="mdi:delete-outline"></ha-icon></button>
                </div>
                <label class="field">${t("editor.light.brightness", { pct: c.brightness ?? 100 })}
                    <input type="range" min="1" max="100" .value=${String(c.brightness ?? 100)}
                        @change=${(ev) => this._setLight(entity, { brightness: Number(ev.target.value) })}></label>
                ${canTemp || canColor ? html`
                    <div class="seg small">
                        <button class=${mode === "none" ? "on" : ""} @click=${() => this._setLight(entity, { rgb_color: undefined, color_temp_kelvin: undefined })}>${t("editor.light.keep_color")}</button>
                        ${canTemp ? html`<button class=${mode === "temp" ? "on" : ""} @click=${() => this._setLight(entity, { rgb_color: undefined, color_temp_kelvin: c.color_temp_kelvin ?? 2700 })}>${t("editor.light.white")}</button>` : ""}
                        ${canColor ? html`<button class=${mode === "rgb" ? "on" : ""} @click=${() => this._setLight(entity, { color_temp_kelvin: undefined, rgb_color: c.rgb_color ?? [255, 180, 100] })}>${t("editor.light.color")}</button>` : ""}
                    </div>
                    ${mode === "temp" ? html`<label class="field">${c.color_temp_kelvin} K
                        <input type="range" min=${minK} max=${maxK} step="50" .value=${String(c.color_temp_kelvin)}
                            @change=${(ev) => this._setLight(entity, { color_temp_kelvin: Number(ev.target.value) })}></label>` : ""}
                    ${mode === "rgb" ? html`<input type="color" class="color" .value=${hex}
                        @change=${(ev) => { const h = ev.target.value; this._setLight(entity, { rgb_color: [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16)) }); }}>` : ""}` : ""}
            </div>`;
    }

    render() {
        if (!this._z) return html``;
        const tabs = [["general", t("editor.tab.general"), "mdi:cog-outline"], ["behavior", t("editor.tab.behavior"), "mdi:timer-cog-outline"],
                      ["neighbors", t("editor.tab.neighbors"), "mdi:transit-connection-variant"], ["scenes", t("editor.tab.scenes"), "mdi:palette-outline"]]
            .filter(([k]) => (k !== "scenes" || !this._doorNoLamps()) && (k !== "neighbors" || (this._z.type !== "sub" && this._featOn(this._z, "neighbors"))));
        if (!tabs.some(([k]) => k === this._tab)) this._tab = "general";
        return html`
            <div class="wrap">
                <div class="top">
                    <div class="ttl">${this._z.id ? t("editor.title.edit", { name: this._z.name }) : t("editor.title.new")}${this._dirty ? " •" : ""}</div>
                    <div class="tabs">${tabs.map(([k, l, i]) => html`
                        <button class="tab ${this._tab === k ? "on" : ""}" @click=${() => { this._tab = k; }}>
                            <ha-icon icon=${i}></ha-icon><span>${l}</span></button>`)}</div>
                </div>
                <div class="content">
                    ${this._err ? html`<div class="err">${this._err}</div>` : ""}
                    ${this._tab === "general" ? this._renderGeneral() : this._tab === "behavior" ? this._renderBehavior()
                        : this._tab === "neighbors" ? this._renderNeighbors() : this._renderScenes()}
                </div>
                <div class="foot">
                    ${this._z.id ? html`<button class="btn danger" @click=${this._delete}><ha-icon icon="mdi:delete-outline"></ha-icon></button>` : ""}
                    <div style="flex:1"></div>
                    <button class="btn" @click=${this._cancel}>${t("editor.action.cancel")}</button>
                    <button class="btn primary" ?disabled=${this._saving} @click=${this._save}>
                        <ha-icon icon="mdi:content-save-outline"></ha-icon>${t("editor.action.save")}</button>
                </div>
            </div>`;
    }

    static styles = [shared, css`
        .room-tag { font-size: 11px; color: #90caf9; background: rgba(33,150,243,.15); border-radius: 6px; padding: 0 5px; margin-left: 4px; font-weight: 400; }
        .foreign-h { margin: 14px 0 6px; color: #90caf9; }
        :host { display: block; height: 100%; }
        .wrap { display: flex; flex-direction: column; height: 100%; }
        .top { padding: 10px 12px 0; border-bottom: 1px solid var(--sbl-line); background: var(--sbl-header); }
        .ttl { font-size: 17px; font-weight: 600; margin-bottom: 8px; }
        .tabs { display: flex; gap: 4px; overflow-x: auto; scrollbar-width: none; }
        .feats { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; }
        .feat { display: flex; align-items: flex-start; gap: 12px; padding: 8px 10px; border-radius: 10px; cursor: pointer;
                border: 1px solid var(--divider-color, #e0e0e0); }
        .feat.on { border-color: var(--primary-color); background: color-mix(in srgb, var(--primary-color) 8%, transparent); }
        .feat input { margin-top: 3px; width: 20px; height: 20px; flex: none; }
        .feat-name { font-weight: 600; font-size: 14px; color: var(--primary-text-color); }
        .tab { flex: 1; min-width: 84px; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 6px 4px 8px;
               border: none; background: none; color: var(--sbl-muted); border-bottom: 3px solid transparent; cursor: pointer; font-size: 12px; }
        .tab.on { color: #fff; border-bottom-color: var(--sbl-accent); }
        .tab ha-icon { --mdc-icon-size: 20px; }
        .content { flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 12px;
                   max-width: 860px; width: 100%; margin: 0 auto; -webkit-overflow-scrolling: touch; }
        .foot { display: flex; gap: 8px; padding: 10px 12px; border-top: 1px solid var(--sbl-line); background: var(--sbl-header);
                padding-bottom: calc(10px + env(safe-area-inset-bottom)); }
        .err { background: #5a1e1e; padding: 10px; border-radius: 10px; }
        .nowrap { flex-wrap: nowrap; }
        .unit { color: var(--sbl-muted); min-width: 24px; white-space: nowrap; }
        .seg { display: flex; gap: 0; margin: 10px 0; border: 1px solid var(--sbl-line); border-radius: 10px; overflow: hidden; }
        .seg button { flex: 1; min-height: 42px; border: none; background: var(--sbl-card); color: var(--sbl-text2); cursor: pointer; display: flex;
                      align-items: center; justify-content: center; gap: 6px; font-size: 14px; }
        .seg button + button { border-left: 1px solid var(--sbl-line); }
        .seg button.on { background: #2e5e3a; color: #fff; }
        .seg.small button { min-height: 34px; font-size: 12px; }
        .seg ha-icon { --mdc-icon-size: 18px; }
        .list-item, .light { display: flex; flex-direction: column; gap: 8px; padding: 10px; border: 1px solid var(--sbl-line);
                             border-radius: 10px; margin-bottom: 8px; background: var(--sbl-header); }
        .list-item { flex-direction: row; align-items: center; }
        .light.inactive { opacity: .5; }
        .li-main { flex: 1; min-width: 0; }
        .li-title { font-weight: 600; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .muted { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        label.inline { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--sbl-muted); margin-top: 6px; }
        label.inline input { width: 70px; }
        .imp-found { font-weight: 600; color: var(--sbl-text); line-height: 1.4; }
        .imp-head { margin: 12px 0 2px; font-size: 12px; color: var(--sbl-muted); }
        .imp-row { display: flex; align-items: flex-start; gap: 10px; padding: 6px 0; cursor: pointer; }
        .imp-row input { margin-top: 3px; width: 18px; height: 18px; flex: none; accent-color: var(--sbl-accent); }
        .imp-name { display: block; color: var(--sbl-text); }
        .imp-sub { display: block; font-size: 12px; color: var(--sbl-muted); word-break: break-all; }
        .checks { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 0 10px; margin-bottom: 8px; }
        .checks ha-icon { --mdc-icon-size: 18px; color: var(--sbl-muted); }
        .scene-tabs { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 2px; scrollbar-width: none; }
        .stab { display: flex; align-items: center; gap: 4px; white-space: nowrap; min-height: 38px; padding: 0 12px; border-radius: 999px;
                border: 1px solid var(--sbl-line); background: var(--sbl-card); color: var(--sbl-text2); cursor: pointer; font-size: 13px; }
        .stab.on { background: var(--sbl-accent); color: #000; border-color: var(--sbl-accent); font-weight: 600; }
        .stab ha-icon { --mdc-icon-size: 16px; }
        input.color { height: 44px; padding: 2px; }
        .days { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
        .list-item.off { opacity: .55; }
        .small { font-size: 12px; }
    `];
}

if (!customElements.get("page-zone-editor")) customElements.define("page-zone-editor", PageZoneEditor);
