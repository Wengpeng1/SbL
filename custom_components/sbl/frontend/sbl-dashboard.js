// SbL – Hauptpanel: lädt Daten, hält den Live-Status und schaltet zwischen den Seiten
import { LitElement, html, css, shared, palette, themeMode, phaseInfo, t, loadLanguage, pickLanguage, errText } from "./lib.js";
import "./components/sbl-map.js";
import "./components/sbl-zone-panel.js";
import "./pages/page-zone-editor.js";
import "./pages/page-settings.js";

class SblDashboard extends LitElement {
    static properties = {
        narrow: { type: Boolean },
        _config: { state: true },
        _status: { state: true },
        _global: { state: true },
        _statusMenu: { state: true },
        _statusMsg: { state: true },
        _page: { state: true },
        _editId: { state: true },
        _selected: { state: true },
        _lamp: { state: true },
        _editMode: { state: true },
        _floorplanUrl: { state: true },
        _error: { state: true },
        _logEvent: { state: true },
        _hassTick: { state: true },
        _sheet: { state: true },
    };

    constructor() {
        super();
        this._config = null;
        this._status = {};
        this._global = {};
        this._page = "map";
        this._editId = null;
        this._selected = null;
        this._editMode = false;
        this._floorplanUrl = "";
        this._clockOffset = 0;
        this._hassTick = 0;
        // Handy: Höhe des Zonen-Fensters (Oberkante in %): 62 klein · 32 mittel · 0 ganz
        this._sheet = Number(localStorage.getItem("sbl-sheet") ?? 32);
        if (![0, 32, 62].includes(this._sheet)) this._sheet = 32;
        this._unsub = null;
        this._onVisible = () => {
            if (document.visibilityState === "visible") this._reload();
        };
    }

    // Darstellung Hell/Dunkel: Auswahl pro Gerät, „auto“ folgt Home Assistant
    _applyTheme() {
        const mode = themeMode();
        const dark = mode === "dark" || (mode !== "light" && (this._hass?.themes?.darkMode ?? true));
        const want = dark ? "dark" : "light";
        if (this.getAttribute("theme") !== want) this.setAttribute("theme", want);
    }

    set hass(h) {
        const first = !this._hass;
        this._hass = h;
        this._applyTheme();
        // Karte direkt versorgen (zeichnet nur neu, wenn sich eine Zonen-Lampe ändert)
        const map = this.renderRoot?.querySelector("sbl-map");
        if (map) map.hass = h;
        // Seiten, die Entity-Namen/Zustände brauchen, gezielt neu zeichnen
        if (this._page !== "map" || this._selected) this._hassTick++;
        if (first && this.isConnected) this._start();
    }
    get hass() { return this._hass; }

    connectedCallback() {
        super.connectedCallback();
        document.addEventListener("visibilitychange", this._onVisible);
        if (this._hass) this._start();
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        document.removeEventListener("visibilitychange", this._onVisible);
        this._stop();
    }

    async _start() {
        if (this._starting) return;
        this._starting = true;
        await loadLanguage(pickLanguage("auto", this._hass));
        await this._reload();
        // nach Verbindungsabbruch (z. B. HA-Neustart) Daten neu holen und Meldung wegnehmen
        this._onReady = () => this._reload();
        this._hass.connection.addEventListener?.("ready", this._onReady);
        try {
            this._unsub = await this._hass.connection.subscribeMessage(
                (msg) => this._onMessage(msg), { type: "sbl/subscribe" });
        } catch (e) {
            this._error = t("dash.live_failed", { error: errText(e) });
        }
    }

    _stop() {
        if (this._unsub) { this._unsub(); this._unsub = null; }
        if (this._onReady) { this._hass?.connection?.removeEventListener?.("ready", this._onReady); this._onReady = null; }
        clearTimeout(this._retry);
        this._starting = false;
    }

    async _reload() {
        if (!this._hass) return;
        try {
            const cfg = await this._hass.callWS({ type: "sbl/get_config" });
            // Sprache vor dem ersten Zeichnen laden; Wechsel in den Einstellungen lädt die Seite neu
            await loadLanguage(pickLanguage(cfg?.settings?.language, this._hass, cfg?.languages));
            this._config = cfg;
            this._error = "";
            await this._loadFloorplan();
        } catch (e) {
            this._error = t("dash.unreachable", { error: errText(e) });
            // HA startet evtl. gerade neu: später nochmal versuchen
            clearTimeout(this._retry);
            this._retry = setTimeout(() => this._reload(), 10000);
        }
    }

    async _loadFloorplan() {
        const fp = this._config?.settings?.floorplan;
        if (!fp?.file) { this._floorplanUrl = ""; return; }
        const key = `${fp.file}:${fp.version}`;
        if (this._fpKey === key && this._floorplanUrl) return;
        try {
            // Version mit signieren: HA prüft alle Query-Parameter gegen die Signatur
            const res = await this._hass.callWS({ type: "auth/sign_path", path: `/api/sbl/floorplan?v=${fp.version}`, expires: 86400 });
            this._floorplanUrl = res.path;
            this._fpKey = key;
        } catch (e) {
            this._floorplanUrl = "";
        }
    }

    _onMessage(msg) {
        const t = msg.server_time ?? msg.global?.server_time;
        if (t) this._clockOffset = Date.parse(t) - Date.now();
        switch (msg.type) {
            case "snapshot":
                this._status = msg.zones ?? {};
                this._global = msg.global ?? {};
                break;
            case "zone":
                this._status = { ...this._status, [msg.zone.id]: msg.zone };
                break;
            case "removed": {
                const s = { ...this._status };
                delete s[msg.zone_id];
                this._status = s;
                break;
            }
            case "global":
                this._global = msg.global;
                break;
            case "log":
                this._logEvent = msg.entry;
                break;
            case "config":
            case "settings":
                this._reload();
                break;
        }
    }

    // ── Aktionen ─────────────────────────────────────────────────────────────

    _openEditor(zoneId = null) {
        this._editId = zoneId;
        this._page = "editor";
    }

    // Haus-Zustand von Hand wählen: SbL setzt die Zustands-Entity oder feuert nur ein Ereignis (Einstellung)
    async _requestStatus(id) {
        this._statusMenu = false;
        try {
            await this._hass.callWS({ type: "sbl/request_status", status: id });
            this._statusMsg = t(this._statusMode() === "event" ? "dash.status_requested" : "dash.status_set", { state: this._stateLabel(id) });
        } catch (e) {
            this._statusMsg = t("dash.status_failed", { error: errText(e) });
        }
        clearTimeout(this._statusTimer);
        this._statusTimer = setTimeout(() => { this._statusMsg = ""; }, 4000);
    }

    _stateLabel(id) {
        return (this._config?.states ?? []).find((s) => s.id === id)?.label ?? id;
    }

    _statusMode() {
        return this._config?.settings?.status_request?.mode === "event" ? "event" : "entity";
    }

    // alle Zustände aus den Einstellungen (Reihenfolge wie dort), außer „off“
    _statusOptions() {
        return (this._config?.states ?? []).map((s) => s.id).filter((id) => id && id !== "off");
    }

    _stateColor(id) {
        return (this._config?.states ?? []).find((s) => s.id === id)?.color ?? "";
    }

    async _toggleGlobal() {
        const on = this._global?.enabled;
        await this._hass.callService("switch", on ? "turn_off" : "turn_on", { entity_id: "switch.sbl_enabled" });
    }

    async _onEditorDone(e) {
        this._page = "map";
        if (e.detail?.zoneId) this._selected = e.detail.zoneId;
        await this._reload();
    }

    _zone(id) {
        return this._config?.zones?.find((z) => z.id === id);
    }

    // Radar einmessen: Karte groß machen, dort läuft das Einmessen
    _radarConfig(zoneId) {
        if (this.narrow) {
            this._sheet = 62;
            try { localStorage.setItem("sbl-sheet", "62"); } catch (_) { /* egal */ }
        }
        requestAnimationFrame(() => this.renderRoot?.querySelector("sbl-map")?.radarConfig(zoneId));
    }

    _onSheet(e) {
        const STOPS = [62, 32, 0];
        const d = e.detail ?? {};
        if (d.cycle) {
            this._sheet = STOPS[(STOPS.indexOf(this._sheet) + 1) % STOPS.length] ?? 32;
        } else if (d.final) {
            this._sheet = STOPS.reduce((a, b) => (Math.abs(b - d.pct) < Math.abs(a - d.pct) ? b : a));
        } else {
            this._sheet = d.pct;
            return;
        }
        try { localStorage.setItem("sbl-sheet", String(this._sheet)); } catch (_) { /* egal */ }
        // Karte nach dem Einrasten wieder auf die Zone ausrichten
        requestAnimationFrame(() => {
            const map = this.renderRoot?.querySelector("sbl-map");
            if (map && this._selected) map._centerOn(this._selected, true);
        });
    }

    // ── Render ───────────────────────────────────────────────────────────────

    _renderHeader() {
        const g = this._global ?? {};
        return html`
            <header>
                ${this.narrow ? html`<ha-menu-button .hass=${this._hass} .narrow=${this.narrow}></ha-menu-button>` : ""}
                <div class="brand">
                    <ha-icon icon="mdi:lightbulb-auto-outline"></ha-icon>
                    <span class="title long">Sensor Based Lighting</span><span class="title short">SbL</span>
                </div>
                <div class="state-wrap">
                    <div class="state-chip click" title=${t("dash.house_state_set", { entity: g.state_entity ?? "" })}
                         style=${this._stateColor(g.active_state) ? `box-shadow: inset 3px 0 0 ${this._stateColor(g.active_state)}` : ""}
                         @click=${() => { this._statusMenu = !this._statusMenu; }}>
                        <ha-icon icon="mdi:home-variant-outline"></ha-icon>
                        <span>${this._statusMsg || (g.active_state ?? "–")}</span>
                        <ha-icon class="caret" icon="mdi:menu-down"></ha-icon>
                    </div>
                    ${this._statusMenu ? html`
                        <div class="state-menu-bg" @click=${() => { this._statusMenu = false; }}></div>
                        <div class="state-menu">
                            <div class="state-menu-head">${t(this._statusMode() === "event" ? "dash.status_menu_title_event" : "dash.status_menu_title")}</div>
                            ${this._statusOptions().map((id) => html`
                                <button class=${id === g.active_state ? "cur" : ""} @click=${() => this._requestStatus(id)}>
                                    ${this._stateColor(id) ? html`<span class="sdot" style="background:${this._stateColor(id)}"></span>` : ""}${this._stateLabel(id)}${this._stateLabel(id) !== id ? html` <span class="sid">${id}</span>` : ""}</button>`)}
                        </div>` : ""}
                </div>
                ${g.profile ? html`<div class="state-chip prof" title=${t("dash.profile_title")}>
                    <ha-icon icon="mdi:account-heart-outline"></ha-icon><span>${g.profile_name || g.profile}</span></div>` : ""}
                ${this._config?.settings?.time_enabled === false ? html`
                    <div class="state-chip" style="background:#5a3d10;color:#ffcc80;cursor:pointer" title=${t("dash.time_off_title")}
                         @click=${() => { this._page = "settings"; }}>
                        <ha-icon icon="mdi:clock-alert-outline"></ha-icon><span>${t("dash.time_off")}</span>
                    </div>` : ""}
                <div class="spacer"></div>
                <button class="toggle ${g.enabled ? "on" : "off"}" @click=${this._toggleGlobal}
                        title=${t("dash.global_toggle")}>
                    <span class="track"><span class="thumb"></span></span>
                    <span class="tlabel">${g.enabled ? t("dash.active") : t("dash.paused")}</span>
                </button>
                ${this._page === "map" ? html`
                    <button class="icon-btn" title=${t("dash.settings")} @click=${() => { this._page = "settings"; }}>
                        <ha-icon icon="mdi:cog-outline"></ha-icon>
                    </button>` : html`
                    <button class="icon-btn" title=${t("dash.to_map")} @click=${() => { this._page = "map"; }}>
                        <ha-icon icon="mdi:floor-plan"></ha-icon>
                    </button>`}
            </header>`;
    }

    _renderPage() {
        const cfg = this._config;
        if (!cfg) {
            return html`<div class="center">${this._error || t("dash.loading")}</div>`;
        }
        if (this._page === "editor") {
            return html`<page-zone-editor
                .hass=${this._hass} .tick=${this._hassTick} .narrow=${this.narrow}
                .zone=${this._editId ? this._zone(this._editId) : null}
                .zones=${cfg.zones} .states=${cfg.states} .settings=${cfg.settings}
                @sbl-editor-done=${this._onEditorDone}></page-zone-editor>`;
        }
        if (this._page === "settings") {
            return html`<page-settings
                .hass=${this._hass} .tick=${this._hassTick} .config=${cfg} .global=${this._global}
                .floorplanUrl=${this._floorplanUrl}
                @sbl-reload=${() => this._reload()}
                @sbl-theme=${() => this._applyTheme()}
                @sbl-close=${() => { this._page = "map"; }}></page-settings>`;
        }
        const selZone = this._selected ? this._zone(this._selected) : null;
        const split = this.narrow && !!selZone;
        return html`
            <div class="mapbox ${split ? "split" : ""}" style=${split ? `height:${this._sheet}%` : ""}>
            <sbl-map
                .zones=${cfg.zones} .status=${this._status} .settings=${cfg.settings}
                .floorplanUrl=${this._floorplanUrl} .editMode=${this._editMode}
                .selected=${this._selected} .clockOffset=${this._clockOffset} .hass=${this._hass}
                .focusLamp=${this._lamp}
                @sbl-select=${(e) => { this._selected = e.detail.zoneId; this._lamp = null; }}
                @sbl-lamp=${(e) => { this._selected = e.detail.zoneId; this._lamp = e.detail.entity; }}
                @sbl-edit-zone=${(e) => this._openEditor(e.detail.zoneId)}
                @sbl-toggle-edit=${() => { this._editMode = !this._editMode; }}
                @sbl-moved=${() => {}}
                @sbl-reload=${() => this._reload()}
            ></sbl-map>
            </div>
            ${selZone ? html`
                <sbl-zone-panel
                    .hass=${this._hass} .tick=${this._hassTick} .narrow=${this.narrow}
                    .zone=${selZone} .zones=${cfg.zones} .status=${this._status[selZone.id]}
                    .states=${cfg.states} .clockOffset=${this._clockOffset}
                    .isAdmin=${cfg.is_admin} .logEvent=${this._logEvent} .lamp=${this._lamp}
                    .fallback=${cfg.settings?.fallback_state ?? "idle"}
                    .allStatus=${this._status}
                    .sheetTop=${this._sheet} @sbl-sheet=${(e) => this._onSheet(e)}
                    .profiles=${cfg.settings?.profiles ?? []} .activeProfile=${this._global?.profile ?? ""}
                    .favorites=${cfg.settings?.color_favorites}
                    @sbl-lamp=${(e) => { this._lamp = e.detail.entity; }}
                    @sbl-lamp-close=${() => { this._lamp = null; }}
                    @sbl-close=${() => { this._selected = null; this._lamp = null; }}
                    @sbl-edit-zone=${(e) => this._openEditor(e.detail.zoneId)}
                    @sbl-radar-config=${(e) => this._radarConfig(e.detail.zoneId)}
                ></sbl-zone-panel>` : ""}
            ${cfg.is_admin ? html`
                <button class="fab" @click=${() => this._openEditor(null)} title=${t("dash.new_zone")}>
                    <ha-icon icon="mdi:plus"></ha-icon><span>${t("dash.zone")}</span>
                </button>` : ""}
            ${this._error ? html`<div class="error">${this._error}</div>` : ""}
        `;
    }

    render() {
        return html`
            <div class="shell">
                ${this._renderHeader()}
                <main>${this._renderPage()}</main>
            </div>`;
    }

    static styles = [palette, shared, css`
        :host { display: block; height: 100vh; height: 100dvh; background: var(--sbl-bg); }
        .shell { display: flex; flex-direction: column; height: 100%; }
        header { display: flex; align-items: center; gap: 10px; height: 56px; padding: 0 12px;
                 background: var(--sbl-header); border-bottom: 1px solid var(--sbl-line); flex-shrink: 0; }
        .brand { display: flex; align-items: center; gap: 8px; }
        .brand ha-icon { color: var(--sbl-accent); }
        .title { font-size: 18px; font-weight: 700; white-space: nowrap; }
        /* Handy: Kurzform „SbL“, sonst ausgeschrieben */
        .title.short { display: none; }
        @media (max-width: 700px) { .title.long { display: none; } .title.short { display: inline; } }
        .state-chip { display: flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px;
                      background: var(--sbl-raised); font-size: 13px; color: var(--sbl-text2); max-width: 40vw; overflow: hidden; white-space: nowrap; }
        .state-chip ha-icon { --mdc-icon-size: 16px; }
        .state-chip.click { cursor: pointer; }
        .state-chip .caret { opacity: .5; margin-left: -4px; }
        .state-menu .sdot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 7px; vertical-align: 1px; }
        .state-wrap { position: relative; }
        .state-menu-bg { position: fixed; inset: 0; z-index: 20; }
        .state-menu { position: absolute; top: 34px; left: 0; z-index: 21; background: var(--sbl-header); border: 1px solid var(--sbl-hover);
                      border-radius: 10px; padding: 4px; min-width: 180px; max-height: 70vh; overflow: auto; box-shadow: 0 6px 20px rgba(0,0,0,.5); }
        .state-menu-head { font-size: 11px; color: var(--sbl-muted); padding: 6px 10px 4px; }
        .state-menu button { display: block; width: 100%; text-align: left; background: none; border: none; color: var(--sbl-text);
                             padding: 10px; border-radius: 8px; font-size: 14px; cursor: pointer; }
        .state-menu button:hover { background: var(--sbl-raised); }
        .state-menu button.cur { color: var(--sbl-accent); font-weight: 600; }
        .state-menu .sid { color: var(--sbl-muted); font-size: 11px; margin-left: 6px; }
        .state-chip.prof { background: rgba(206,147,216,.2); color: var(--sbl-test-text); }
        .spacer { flex: 1; }
        .icon-btn { background: none; border: none; color: var(--sbl-text2); width: 44px; height: 44px; border-radius: 10px; cursor: pointer; }
        .icon-btn:hover { background: var(--sbl-raised); }
        .toggle { display: flex; align-items: center; gap: 6px; background: none; border: none; color: var(--sbl-text2); cursor: pointer; padding: 6px; }
        .track { position: relative; width: 40px; height: 22px; border-radius: 11px; background: var(--sbl-faint); transition: background .2s; }
        .toggle.on .track { background: var(--sbl-accent); }
        .thumb { position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: left .2s; }
        .toggle.on .thumb { left: 21px; }
        .tlabel { font-size: 12px; }
        main { flex: 1; position: relative; overflow: hidden; }
        .mapbox { position: absolute; inset: 0; overflow: hidden; }
        .mapbox.split { bottom: auto; height: 32%; }
        .center { display: flex; height: 100%; align-items: center; justify-content: center; color: var(--sbl-muted); padding: 20px; text-align: center; }
        .fab { position: absolute; right: 16px; bottom: 16px; z-index: 20; display: flex; align-items: center; gap: 6px;
               height: 52px; padding: 0 18px; border-radius: 26px; border: none; background: var(--sbl-accent); color: #000;
               font-weight: 700; font-size: 15px; box-shadow: 0 4px 16px rgba(0,200,80,.35); cursor: pointer; }
        .error { position: absolute; left: 12px; right: 12px; top: 12px; z-index: 30; background: #5a1e1e; color: #fff;
                 padding: 10px 14px; border-radius: 10px; font-size: 14px; }
        @media (max-width: 600px) { .tlabel { display: none; } }
    `];
}

if (!customElements.get("sbl-dashboard")) customElements.define("sbl-dashboard", SblDashboard);
