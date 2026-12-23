// SbL – Einstellungen: Haus-Zustand, States, Grundriss, Standardwerte für neue Zonen
import { LitElement, html, css, shared, entityName, fire, clone, t, locale, errText, pickEntities, themeMode, setThemeMode } from "../lib.js";


class PageSettings extends LitElement {
    static properties = {
        hass: { attribute: false },
        tick: { type: Number },
        config: { type: Object },
        global: { type: Object },
        floorplanUrl: { type: String },
        _states: { state: true },
        _msg: { state: true },
        _uploading: { state: true },
        _tab: { state: true },
    };

    // Reiter der Einstellungen (gewählter wird gemerkt)
    static TABS = [
        { id: "general", icon: "mdi:home-cog-outline" },
        { id: "time", icon: "mdi:weather-sunset" },
        { id: "states", icon: "mdi:format-list-bulleted" },
        { id: "profiles", icon: "mdi:account-heart-outline" },
        { id: "advanced", icon: "mdi:tune-variant" },
    ];

    constructor() {
        super();
        let tab = "general";
        try { tab = localStorage.getItem("sbl-settings-tab") || tab; } catch (_) { /* egal */ }
        this._tab = PageSettings.TABS.some((x) => x.id === tab) ? tab : "general";
    }

    _setTab(id) {
        this._tab = id;
        try { localStorage.setItem("sbl-settings-tab", id); } catch (_) { /* egal */ }
        this.scrollTop = 0;
    }

    _renderTab() {
        switch (this._tab) {
            case "time": return this._renderTime();
            case "states": return this._renderStates();
            case "profiles": return this._renderProfiles();
            case "advanced": return html`${this._renderFloorplan()}${this._renderDefaults()}`;
            default: return html`${this._renderStateSource()}${this._renderLanguage()}${this._renderTheme()}`;
        }
    }

    willUpdate(changed) {
        if (changed.has("config") && this.config) this._states = clone(this.config.states);
    }

    get _s() { return this.config?.settings ?? {}; }

    async _saveSettings(patch, note = t("settings.msg.saved")) {
        try {
            await this.hass.callWS({ type: "sbl/save_settings", settings: patch });
            this._flash(note);
            fire(this, "sbl-reload");
        } catch (e) { this._flash(t("settings.msg.error", { error: errText(e) })); }
    }

    async _saveZoneLux(z, patch) {
        const lux = { ...(z.lux ?? {}), ...patch };
        z.lux = lux;                    // sofort anzeigen
        this.requestUpdate();
        try {
            await this.hass.callWS({ type: "sbl/update_zone", zone_id: z.id, data: { lux } });
            this._flash(t("settings.msg.always_saved", { zone: z.name }));
            fire(this, "sbl-reload");
        } catch (e) { this._flash(t("settings.msg.error", { error: errText(e) })); }
    }

    _luxSensors() {
        return pickEntities(this.hass, "illuminance");
    }

    async _saveZoneTime(z, patch) {
        const tr = { ...(z.time_range ?? {}), ...patch };
        z.time_range = tr;              // sofort anzeigen
        this.requestUpdate();
        try {
            await this.hass.callWS({ type: "sbl/update_zone", zone_id: z.id, data: { time_range: tr } });
            this._flash(t("settings.msg.always_saved", { zone: z.name }));
            fire(this, "sbl-reload");
        } catch (e) { this._flash(t("settings.msg.error", { error: errText(e) })); }
    }

    async _saveStates(states) {
        try {
            const res = await this.hass.callWS({ type: "sbl/save_states", states });
            this._states = res.states;
            this._flash(t("settings.msg.states_saved"));
            fire(this, "sbl-reload");
        } catch (e) { this._flash(t("settings.msg.error", { error: errText(e) })); }
    }

    _flash(msg) {
        this._msg = msg;
        clearTimeout(this._mt);
        this._mt = setTimeout(() => { this._msg = ""; }, 2500);
    }

    _addState(id, label) {
        id = (id || "").trim();
        if (!id) return;
        if (this._states.some((s) => s.id === id.toLowerCase())) { this._flash(t("settings.msg.state_exists")); return; }
        this._saveStates([...this._states, { id, label: label || id, icon: "mdi:circle-outline" }]);
    }

    _move(i, d) {
        const arr = clone(this._states);
        const j = i + d;
        if (j < 0 || j >= arr.length) return;
        [arr[i], arr[j]] = [arr[j], arr[i]];
        this._saveStates(arr);
    }

    async _upload(e) {
        const file = e.target.files?.[0];
        if (!file) return;
        this._uploading = true;
        try {
            const fd = new FormData();
            fd.append("file", file, file.name);
            const res = await this.hass.fetchWithAuth("/api/sbl/floorplan", { method: "POST", body: fd });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error ?? res.status);
            this._flash(t("settings.msg.floorplan_uploaded"));
            fire(this, "sbl-reload");
        } catch (err) {
            this._flash(t("settings.msg.upload_failed", { error: errText(err) }));
        }
        this._uploading = false;
        e.target.value = "";
    }

    async _deleteFloorplan() {
        if (!confirm(t("settings.floorplan.confirm_delete"))) return;
        await this.hass.callWS({ type: "sbl/delete_floorplan" });
        fire(this, "sbl-reload");
    }

    // Sprache speichern und Seite neu laden, damit alle Komponenten neu übersetzt werden
    async _saveLanguage(value) {
        try {
            await this.hass.callWS({ type: "sbl/save_settings", settings: { language: value } });
            location.reload();
        } catch (e) { this._flash(t("settings.msg.error", { error: errText(e) })); }
    }

    // Darstellung nur dieses Geräts (Handy und PC dürfen verschieden sein)
    _renderTheme() {
        const cur = themeMode();
        const pick = (m) => { setThemeMode(m); fire(this, "sbl-theme", { mode: m }); this.requestUpdate(); };
        return html`
            <div class="card">
                <h3>${t("settings.theme.title")}</h3>
                <div class="seg">
                    ${["auto", "light", "dark"].map((m) => html`
                        <button class=${cur === m ? "on" : ""} @click=${() => pick(m)}>${t(`settings.theme.${m}`)}</button>`)}
                </div>
                <div class="hint">${t("settings.theme.hint")}</div>
            </div>`;
    }

    _renderLanguage() {
        const langs = this.config.languages?.length ? this.config.languages
            : [{ code: "de", name: "Deutsch" }, { code: "en", name: "English" }];
        const cur = this.config.settings?.language ?? "auto";
        return html`
            <div class="card">
                <h3>${t("settings.language.title")}</h3>
                <label class="field">
                    <select @change=${(e) => this._saveLanguage(e.target.value)}>
                        <option value="auto" ?selected=${cur === "auto"}>${t("settings.language.auto")}</option>
                        ${langs.map((l) => html`<option value=${l.code} ?selected=${l.code === cur}>${l.name ?? l.code}</option>`)}
                    </select></label>
                <div class="hint">${t("settings.language.hint")}</div>
            </div>`;
    }

    _renderStateSource() {
        const s = this._s;
        const ent = s.state_entity_id;
        const raw = this.hass.states[ent]?.state;
        const known = this._states?.some((x) => x.id === raw || x.label?.toLowerCase() === raw?.toLowerCase());
        const options = pickEntities(this.hass, "state");
        return html`
            <div class="card">
                <h3>${t("settings.state_source.title")}</h3>
                <label class="field">${t("settings.state_source.entity")}
                    <input list="st-ent" .value=${ent ?? ""} @change=${(e) => this._saveSettings({ state_entity_id: e.target.value.trim() })}>
                    <datalist id="st-ent">${options.map((e) => html`<option value=${e}>${entityName(this.hass, e)}</option>`)}</datalist>
                </label>
                <div class="row" style="margin-top:8px">
                    <span class="chip">${t("settings.state_source.now")} <b>${raw ?? "–"}</b></span>
                    ${raw && !known ? html`<button class="btn small" @click=${() => this._addState(raw, raw)}>
                        <ha-icon icon="mdi:plus"></ha-icon>${t("settings.state_source.add_state", { value: raw })}</button>` : ""}
                </div>
                <div class="hint">${t("settings.state_source.hint", { fallback: s.fallback_state ?? "idle" })}</div>
                <div class="grid2" style="margin-top:10px">
                    <label class="field">${t("settings.state_source.fallback")}
                        <select @change=${(e) => this._saveSettings({ fallback_state: e.target.value })}>
                            ${(this._states ?? []).map((x) => html`<option value=${x.id} ?selected=${x.id === s.fallback_state}>${x.label}</option>`)}
                        </select></label>
                </div>
                <label class="check"><input type="checkbox" .checked=${s.reapply_on_state_change !== false}
                    @change=${(e) => this._saveSettings({ reapply_on_state_change: e.target.checked })}>
                    ${t("settings.state_source.reapply")}</label>
                <label class="check"><input type="checkbox" .checked=${s.manual_off_pauses !== false}
                    @change=${(e) => this._saveSettings({ manual_off_pauses: e.target.checked })}>
                    ${t("settings.state_source.manual_off_pauses")}</label>
            </div>
            ${this._renderStatusRequest()}`;
    }

    // Status-Knopf oben im Panel: Entity direkt setzen oder nur Ereignis für eine eigene Automation
    _renderStatusRequest() {
        const mode = this._s.status_request?.mode === "event" ? "event" : "entity";
        const ent = this._s.state_entity_id ?? "";
        const settable = /^(select|input_select|input_text)\./.test(ent);
        return html`
            <div class="card">
                <h3>${t("settings.status_request.title")}</h3>
                <div class="seg">
                    <button class=${mode === "entity" ? "on" : ""} @click=${() => this._saveSettings({ status_request: { mode: "entity" } })}>${t("settings.status_request.entity")}</button>
                    <button class=${mode === "event" ? "on" : ""} @click=${() => this._saveSettings({ status_request: { mode: "event" } })}>${t("settings.status_request.event")}</button>
                </div>
                <div class="hint">${mode === "entity" ? t("settings.status_request.entity_hint", { entity: ent || "–" }) : t("settings.status_request.event_hint")}</div>
                ${mode === "entity" && !settable ? html`<div class="hint warn">${t("settings.status_request.not_settable", { entity: ent || "–" })}</div>` : ""}
            </div>`;
    }

    // Profile: andere Szenen, solange eine Person da ist (z. B. „Mit Besuch“)
    _renderProfiles() {
        const list = this._s.profiles ?? [];
        const save = (next) => this._saveSettings({ profiles: next });
        const upd = (i, patch) => save(list.map((p, j) => (j === i ? { ...p, ...patch } : p)));
        const persons = pickEntities(this.hass, "person");
        const add = () => {
            const name = prompt(t("settings.profiles.ask_name"), t("settings.profiles.default_name"));
            if (!name) return;
            let id = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "profil";
            while (list.some((p) => p.id === id)) id += "_2";
            save([...list, { id, name, entity: "", state: "home" }]);
        };
        return html`
            <div class="card">
                <h3>${t("settings.profiles.title")}</h3>
                <div class="hint" style="margin-bottom:8px">${t("settings.profiles.hint")}</div>
                ${list.map((p, i) => {
                    const st = this.hass.states[p.entity]?.state;
                    const active = st != null && st.toLowerCase() === String(p.state || "home").toLowerCase();
                    return html`
                    <div class="prof">
                        <div class="row">
                            <input class="pname" .value=${p.name ?? ""} @change=${(e) => upd(i, { name: e.target.value.trim() || p.name })}>
                            <span class="chip ${active ? "on" : ""}">${active ? t("settings.profiles.active") : t("settings.profiles.inactive")}</span>
                            <button class="btn small" title=${t("settings.profiles.delete")}
                                @click=${() => confirm(t("settings.profiles.delete_confirm", { name: p.name })) && save(list.filter((_, j) => j !== i))}>
                                <ha-icon icon="mdi:delete-outline"></ha-icon></button>
                        </div>
                        <div class="grid2">
                            <label class="field">${t("settings.profiles.entity")}
                                <input list="prof-ent" .value=${p.entity ?? ""} placeholder="person.…" @change=${(e) => upd(i, { entity: e.target.value.trim() })}></label>
                            <label class="field">${t("settings.profiles.state")}
                                <input .value=${p.state ?? "home"} @change=${(e) => upd(i, { state: e.target.value.trim() || "home" })}></label>
                        </div>
                        <div class="hint">${t("settings.profiles.now", { entity: p.entity || "–", state: st ?? "–" })}</div>
                    </div>`;
                })}
                <datalist id="prof-ent">${persons.map((e) => html`<option value=${e}>${entityName(this.hass, e)}</option>`)}</datalist>
                <button class="btn" @click=${add}><ha-icon icon="mdi:account-plus-outline"></ha-icon>${t("settings.profiles.add")}</button>
            </div>`;
    }

    _renderTime() {
        const s = this.config.settings ?? {};
        const on = s.time_enabled !== false;
        const tw = s.time_window ?? {};
        const manual = tw.mode === "manual";
        const so = Number(tw.sunset_offset ?? 0), ro = Number(tw.sunrise_offset ?? 0);
        const sun = this.hass?.states?.["sun.sun"];
        const hm = (iso) => iso ? new Date(iso).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) : "–";
        const shift = (iso, min) => iso ? hm(new Date(new Date(iso).getTime() + min * 60000).toISOString()) : "–";
        const saveTw = (patch) => this._saveSettings({ time_window: { ...tw, ...patch } }, t("settings.msg.window_saved"));
        const all = this.config.zones ?? [];
        const rooms = all.filter((z) => (z.type ?? "room") === "room");
        const transfers = all.filter((z) => z.type === "transfer");
        const subs = all.filter((z) => z.type === "sub");
        const sensors = this._luxSensors();
        const luxVal = (e) => {
            const st = e ? this.hass.states[e]?.state : null;
            return st == null || st === "unavailable" || st === "unknown" ? t("settings.time.lux_none") : `${st} lx`;
        };
        const luxRow = (z) => {
            const lx = z.lux ?? {};
            const mode = !lx.enabled ? "" : lx.from_zone ? `zone:${lx.from_zone}` : "own";
            const others = rooms.filter((o) => o.id !== z.id && o.lux?.enabled && o.lux?.entity && !o.lux?.from_zone);
            const src = lx.from_zone ? all.find((o) => o.id === lx.from_zone) : null;
            const ent = lx.from_zone ? (src?.lux?.entity ?? "") : (lx.entity ?? "");
            const pick = (v) => {
                if (!v) this._saveZoneLux(z, { enabled: false });
                else if (v === "own") this._saveZoneLux(z, { enabled: true, from_zone: "" });
                else this._saveZoneLux(z, { enabled: true, from_zone: v.slice(5) });
            };
            const ownList = lx.entity && !sensors.includes(lx.entity) ? [lx.entity, ...sensors] : sensors;
            return html`
                <div class="tz-row">
                    <label>${t("settings.time.lux_sensor")}
                        <select @change=${(e) => pick(e.target.value)}>
                            <option value="" ?selected=${mode === ""}>${t("settings.time.lux_off")}</option>
                            <option value="own" ?selected=${mode === "own"}>${t("settings.time.lux_own")}</option>
                            ${others.map((o) => html`<option value=${`zone:${o.id}`} ?selected=${mode === `zone:${o.id}`}>${t("settings.time.lux_from", { zone: o.name })}</option>`)}
                        </select></label>
                    ${mode === "own" ? html`
                        <label><select @change=${(e) => this._saveZoneLux(z, { entity: e.target.value })}>
                            <option value="" ?selected=${!lx.entity}>${t("settings.time.lux_pick")}</option>
                            ${ownList.map((e) => html`<option value=${e} ?selected=${e === lx.entity}>${entityName(this.hass, e)} (${luxVal(e)})</option>`)}
                        </select></label>` : ""}
                    ${mode ? html`
                        <label>${t("settings.time.lux_point")} <input type="number" min="0" step="10" .value=${String(lx.max ?? 30)}
                            @change=${(e) => this._saveZoneLux(z, { max: Math.max(0, Number(e.target.value) || 0) })}> lx</label>
                        <span class="muted">${t("settings.time.lux_now", { value: luxVal(ent) })}</span>` : ""}
                </div>`;
        };
        const ownLamps = (z) => Object.values(z.states ?? {}).some((st) => Object.keys(st?.lights ?? {}).length);
        const row = (z, withLux) => {
            const always = !!z.time_range?.day_mode;
            if (z.type === "transfer" && !ownLamps(z)) return html`
                <div class="tz">
                    <div class="tz-head"><b>${z.name}</b></div>
                    <div class="tz-row muted">${t("settings.time.door_no_lamps")}</div>
                </div>`;
            return html`
                <div class="tz">
                    <div class="tz-head"><b>${z.name}</b>
                        <label class="check small"><input type="checkbox" .checked=${always}
                            @change=${(e) => this._saveZoneTime(z, { day_mode: e.target.checked })}>${t("settings.time.always")}</label>
                    </div>
                    ${always ? "" : withLux ? luxRow(z) : html`<div class="tz-row muted">${t("settings.time.zone_window")}</div>`}
                </div>`;
        };
        return html`
            <div class="card">
                <h3>${t("settings.time.title")}</h3>
                <label class="check"><input type="checkbox" .checked=${on}
                    @change=${(e) => this._saveSettings({ time_enabled: e.target.checked })}>
                    ${t("settings.time.enabled")}</label>
                <div class="hint">${on
                    ? t("settings.time.hint_on")
                    : html`<b style="color:#ffb74d">${t("settings.time.hint_off")}</b> ${t("settings.time.hint_off_after")}`}</div>
                <div class="tz">
                    <div class="tz-head"><b>${t("settings.time.global")}</b>
                        <button class="btn small" @click=${() => saveTw({ mode: manual ? "sun" : "manual" })}>${manual ? t("settings.time.by_sun") : t("settings.time.fixed")}</button>
                    </div>
                    ${manual ? html`
                        <div class="tz-row">
                            <label>${t("settings.time.from")} <input type="time" .value=${tw.manual_start ?? "18:00"} @change=${(e) => saveTw({ manual_start: e.target.value })}></label>
                            <label>${t("settings.time.to")} <input type="time" .value=${tw.manual_end ?? "07:00"} @change=${(e) => saveTw({ manual_end: e.target.value })}></label>
                        </div>` : html`
                        <div class="tz-row">
                            <label>${t("settings.time.sunset")} <input type="number" step="5" .value=${String(so)}
                                @change=${(e) => saveTw({ sunset_offset: Number(e.target.value) || 0 })}> min
                                <span class="muted">→ ${shift(sun?.attributes?.next_setting, so)}</span></label>
                            <label>${t("settings.time.sunrise")} <input type="number" step="5" .value=${String(ro)}
                                @change=${(e) => saveTw({ sunrise_offset: Number(e.target.value) || 0 })}> min
                                <span class="muted">→ ${shift(sun?.attributes?.next_rising, ro)}</span></label>
                        </div>
                        ${sun ? html`<div class="hint">${t("settings.time.today", { sunset: hm(sun.attributes.next_setting), sunrise: hm(sun.attributes.next_rising) })}</div>` : ""}
                        <div class="hint">${t("settings.time.offset_hint")}</div>`}
                </div>
                <div class="hint" style="margin-top:8px">${t("settings.time.lux_hint")}</div>
                <h4 class="tz-group">${t("settings.time.group_rooms")}</h4>
                ${rooms.map((z) => row(z, true))}
                ${subs.length ? html`<div class="hint">${t("settings.time.subs_hint", { names: subs.map((z) => z.name).join(", ") })}</div>` : ""}
                ${transfers.length ? html`<h4 class="tz-group">${t("settings.time.group_transfers")}</h4>
                    <div class="hint">${t("settings.time.transfers_hint")}</div>
                    ${transfers.map((z) => row(z, false))}` : ""}
            </div>`;
    }

    _renderStates() {
        return html`
            <div class="card">
                <h3>${t("settings.states.title")}</h3>
                ${(this._states ?? []).map((st, i) => {
                    const upd = (k, v) => { const a = clone(this._states); a[i][k] = v; this._saveStates(a); };
                    return html`
                    <div class="state-row">
                        <ha-icon icon=${st.icon} style=${st.color ? `color:${st.color}` : ""}></ha-icon>
                        <div class="st-main">
                            <input class="lbl" .value=${st.label} @change=${(e) => upd("label", e.target.value)}>
                            <div class="muted">${t("settings.states.id", { id: st.id })}${st.protected ? ` · ${t("settings.states.protected")}` : ""}</div>
                        </div>
                        <button class="btn small" @click=${() => this._move(i, -1)} ?disabled=${i === 0}><ha-icon icon="mdi:arrow-up"></ha-icon></button>
                        <button class="btn small" @click=${() => this._move(i, 1)} ?disabled=${i === this._states.length - 1}><ha-icon icon="mdi:arrow-down"></ha-icon></button>
                        <button class="btn small danger" ?disabled=${st.protected}
                            @click=${() => confirm(t("settings.states.confirm_delete", { label: st.label })) && this._saveStates(this._states.filter((_, j) => j !== i))}>
                            <ha-icon icon="mdi:delete-outline"></ha-icon></button>
                    </div>
                    ${st.id === "off" ? "" : html`<div class="st-extra">
                        <label>${t("settings.states.icon")}<input class="ico" .value=${st.icon} @change=${(e) => upd("icon", e.target.value.trim())}></label>
                        <label>${t("settings.states.color")}<span class="row nowrap"><input type="color" .value=${st.color || "#888888"} @change=${(e) => upd("color", e.target.value)}>
                            ${st.color ? html`<button class="btn small" title=${t("settings.states.color_clear")} @click=${() => upd("color", "")}>×</button>` : ""}</span></label>
                        <label>${t("settings.states.fallback")}<select @change=${(e) => upd("fallback", e.target.value)}>
                            <option value="" ?selected=${!st.fallback}>${t("settings.states.fallback_none", { fb: this._s.fallback_state ?? "idle" })}</option>
                            ${this._states.filter((o) => o.id !== st.id && o.id !== "off").map((o) => html`<option value=${o.id} ?selected=${o.id === st.fallback}>${o.label}</option>`)}
                        </select></label>
                        <label>${t("settings.states.off_min")}<input type="number" min="0" step="1" .value=${st.off_ms ? String(Math.round(st.off_ms / 60000)) : ""}
                            placeholder=${t("settings.states.off_room")} @change=${(e) => upd("off_ms", Math.max(0, Math.round(Number(e.target.value || 0) * 60000)))}></label>
                    </div>`}`;
                })}
                <div class="row nowrap" style="margin-top:10px">
                    <input id="newstate" placeholder=${t("settings.states.new_placeholder")}>
                    <button class="btn" @click=${() => { const i = this.renderRoot.getElementById("newstate"); this._addState(i.value, i.value); i.value = ""; }}>
                        <ha-icon icon="mdi:plus"></ha-icon>${t("settings.states.add")}</button>
                </div>
                <div class="hint">${t("settings.states.hint")}</div>
            </div>`;
    }

    _renderFloorplan() {
        const fp = this._s.floorplan ?? {};
        return html`
            <div class="card">
                <h3>${t("settings.floorplan.title")}</h3>
                ${this.floorplanUrl ? html`<img class="preview" src=${this.floorplanUrl} style="opacity:${fp.opacity}">` : html`<div class="muted">${t("settings.floorplan.none")}</div>`}
                <div class="row" style="margin-top:10px">
                    <label class="btn primary">
                        <ha-icon icon="mdi:upload"></ha-icon>${this._uploading ? t("settings.floorplan.uploading") : fp.file ? t("settings.floorplan.replace") : t("settings.floorplan.upload")}
                        <input type="file" accept="image/png,image/jpeg,image/webp" hidden @change=${this._upload}>
                    </label>
                    ${fp.file ? html`<button class="btn danger" @click=${this._deleteFloorplan}><ha-icon icon="mdi:delete-outline"></ha-icon>${t("settings.floorplan.delete")}</button>` : ""}
                </div>
                ${fp.file ? html`<label class="check" style="margin-top:6px"><input type="checkbox" .checked=${fp.show !== false}
                    @change=${(e) => this._saveSettings({ floorplan: { show: e.target.checked } })}>
                    ${t("settings.floorplan.show")}</label>
                    <div class="hint">${t("settings.floorplan.hint_hidden")}</div>` : html`
                    <div class="hint" style="margin-top:6px">${t("settings.floorplan.hint_no_image")}</div>`}
                ${fp.file ? html`<label class="field" style="margin-top:10px">${t("settings.floorplan.opacity", { pct: Math.round((fp.opacity ?? 0.6) * 100) })}
                    <input type="range" min="0.1" max="1" step="0.05" .value=${String(fp.opacity ?? 0.6)}
                        @change=${(e) => this._saveSettings({ floorplan: { opacity: Number(e.target.value) } })}></label>` : ""}
                <div class="hint">${t("settings.floorplan.hint_upload")}</div>
            </div>`;
    }

    _renderDefaults() {
        const d = this._s.defaults ?? {};
        const f = (k, label, unit, factor = 1) => html`
            <label class="field">${label}
                <div class="row nowrap"><input type="number" min="0" .value=${String((d[k] ?? 0) / factor)}
                    @change=${(e) => this._saveSettings({ defaults: { [k]: Math.round(Number(e.target.value) * factor) } })}>
                <span class="unit">${unit}</span></div></label>`;
        return html`
            <div class="card">
                <h3>${t("settings.defaults.title")}</h3>
                <div class="grid2">
                    ${f("on_ms", t("settings.defaults.on_delay"), "s", 1000)}
                    ${f("off_ms", t("settings.defaults.off_delay"), "s", 1000)}
                    ${f("sleep_off_ms", t("settings.defaults.sleep_off_delay"), "s", 1000)}
                    ${f("handoff_off_ms", t("settings.defaults.handoff_off_delay"), "s", 1000)}
                    ${f("ticket_s", t("settings.defaults.ticket"), "s")}
                    ${f("prepare_pct", t("settings.defaults.prepare"), "%")}
                </div>
            </div>`;
    }

    render() {
        if (!this.config) return html``;
        return html`
            <div class="content">
                <div class="row"><h2>${t("settings.title")}</h2><div style="flex:1"></div>
                    <button class="btn" @click=${() => fire(this, "sbl-close")}><ha-icon icon="mdi:floor-plan"></ha-icon>${t("settings.back_to_map")}</button></div>
                ${!this.config.is_admin ? html`<div class="card">${t("settings.admin_only")}</div>` : html`
                    <div class="tabs" role="tablist">
                        ${PageSettings.TABS.map((x) => html`
                            <button role="tab" class=${this._tab === x.id ? "on" : ""} aria-selected=${this._tab === x.id}
                                @click=${() => this._setTab(x.id)}><ha-icon icon=${x.icon}></ha-icon>${t(`settings.tab.${x.id}`)}</button>`)}
                    </div>
                    ${this._renderTab()}`}
                <div class="muted">SbL ${this.config.version}</div>
            </div>
            ${this._msg ? html`<div class="toast">${this._msg}</div>` : ""}`;
    }

    static styles = [shared, css`
        .prof { border: 1px solid var(--sbl-line); border-radius: 10px; padding: 10px; margin-bottom: 10px; }
        .prof .row { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
        .prof .pname { flex: 1; min-width: 0; font-weight: 600; }
        .chip.on { background: var(--sbl-accent); color: #000; }
        .tz { border-top: 1px solid var(--sbl-line); padding: 8px 0; }
        .tz-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
        .tz-row { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; margin-top: 4px; font-size: 13px; }
        .tz-row input[type=number] { width: 70px; }
        .tz-row select { max-width: 100%; }
        .tz-group { margin: 14px 0 2px; font-size: 13px; color: var(--sbl-accent, #fbc02d); text-transform: uppercase; letter-spacing: .04em; }
        label.check.small { min-height: 32px; font-size: 13px; }
        :host { display: block; height: 100%; overflow-y: auto; -webkit-overflow-scrolling: touch; }
        .content { max-width: 860px; margin: 0 auto; padding: 12px; display: flex; flex-direction: column; gap: 12px; padding-bottom: 40px; }
        h2 { margin: 4px 0; font-size: 20px; }
        .nowrap { flex-wrap: nowrap; }
        .unit { color: var(--sbl-muted); min-width: 24px; }
        .state-row { display: flex; align-items: center; gap: 6px; padding: 6px 0; border-bottom: 1px solid var(--sbl-line2); }
        .state-row > ha-icon { --mdc-icon-size: 20px; color: var(--sbl-muted); }
        .st-main { flex: 1; min-width: 0; }
        .lbl { min-height: 34px; padding: 4px 8px; }
        .ico { width: 100%; min-height: 34px; padding: 4px 8px; font-size: 12px; box-sizing: border-box; }
        .state-row { border-bottom: none; padding-bottom: 2px; }
        .st-extra { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px 10px; padding: 0 0 10px 26px;
                    border-bottom: 1px solid var(--sbl-line2); font-size: 12px; color: var(--sbl-muted); }
        .st-extra label { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
        .st-extra select, .st-extra input[type=number] { min-height: 34px; padding: 4px 6px; }
        .st-extra input[type=color] { width: 44px; height: 34px; padding: 2px; border: 1px solid var(--sbl-line); border-radius: 6px; background: var(--sbl-input); }
        .hint.warn { color: var(--sbl-warn-text); }
        @media (max-width: 600px) { .st-extra { grid-template-columns: 1fr 1fr; padding-left: 0; } }
        .preview { max-width: 100%; max-height: 260px; border-radius: 8px; background: var(--sbl-input); }
        .seg { display: flex; gap: 0; margin: 10px 0; border: 1px solid var(--sbl-line); border-radius: 10px; overflow: hidden; }
        .seg button { flex: 1; min-height: 42px; border: none; background: var(--sbl-card); color: var(--sbl-text2); cursor: pointer; display: flex;
                      align-items: center; justify-content: center; gap: 6px; font-size: 14px; }
        .seg button + button { border-left: 1px solid var(--sbl-line); }
        .seg button.on { background: #2e5e3a; color: #fff; }
        .seg.small button { min-height: 34px; font-size: 12px; }
        .seg ha-icon { --mdc-icon-size: 18px; }
        .tabs { position: sticky; top: 0; z-index: 5; display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none;
                padding: 6px 0; background: var(--sbl-bg); margin: 0 -2px; box-shadow: 0 6px 8px -6px rgba(0,0,0,.6); }
        .tabs::-webkit-scrollbar { display: none; }
        .tabs button { flex: 0 0 auto; display: flex; align-items: center; gap: 6px; min-height: 40px; padding: 6px 14px;
                       border-radius: 999px; border: 1px solid var(--sbl-line); background: var(--sbl-card); color: var(--sbl-text); font-size: 14px; cursor: pointer; }
        .tabs button ha-icon { --mdc-icon-size: 18px; }
        .tabs button.on { background: var(--sbl-accent); color: #000; border-color: var(--sbl-accent); font-weight: 600; }
        .toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); background: var(--sbl-raised); border: 1px solid var(--sbl-faint);
                 padding: 10px 16px; border-radius: 10px; z-index: 50; }
    `];
}

if (!customElements.get("page-settings")) customElements.define("page-settings", PageSettings);
