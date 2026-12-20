/*
 * medisana-scale-card  v1.0.1
 * Lovelace card for a Medisana BS444 body composition scale read by ESPHome.
 *
 *   type: custom:medisana-scale-card
 *   name: Freek
 *   weight: sensor.bathroom_scale_weight
 *   fat: sensor.bathroom_scale_body_fat
 *   water: sensor.bathroom_scale_body_water
 *   muscle: sensor.bathroom_scale_muscle_mass
 *   bone: sensor.bathroom_scale_bone_mass
 *   kcal: sensor.bathroom_scale_calories_bmr
 *
 * - Weight with the change versus the previous measurement and a weight trend line.
 * - Fat, water, muscle, bone and BMI, each with a trend arrow versus the previous measurement.
 *   Green = good direction, red = wrong direction, grey = unchanged.
 * - Time of the last measurement in the top right corner.
 * - The change sensors come from homeassistant/medisana_bs444_trend.yaml in this repository.
 */
(() => {
  const VERSION = "1.0.1";
  const TAG = "medisana-scale-card";

  const T = {
    nl: {
      last: "Laatste meting", vs_prev: "t.o.v. vorige", fat: "Vet", water: "Water", muscle: "Spier",
      bone: "Bot", bmi: "BMI", kcal: "Kcal/dag", no_weight: "Kies een gewichtssensor in de editor",
      today: "vandaag", yesterday: "gisteren", no_data: "Nog geen meting", days: "dagen",
    },
    en: {
      last: "Last measurement", vs_prev: "vs previous", fat: "Fat", water: "Water", muscle: "Muscle",
      bone: "Bone", bmi: "BMI", kcal: "Kcal/day", no_weight: "Choose a weight sensor in the editor",
      today: "today", yesterday: "yesterday", no_data: "No measurement yet", days: "days",
    },
  };

  const DEFAULTS = {
    name: "",
    subtitle: "Medisana BS 444",
    language: "nl",
    weight_goal: "lose", // lose | gain | keep
    history_days: 30,
    show_graph: true,
    weight_change: "sensor.weegschaal_gewicht_verschil",
    fat_change: "sensor.weegschaal_vet_verschil",
    water_change: "sensor.weegschaal_water_verschil",
    muscle_change: "sensor.weegschaal_spier_verschil",
    bone_change: "sensor.weegschaal_bot_verschil",
    bmi: "sensor.weegschaal_bmi",
    bmi_change: "sensor.weegschaal_bmi_verschil",
    last_measurement: "sensor.weegschaal_laatste_meting",
  };

  // +1 = up is good, -1 = down is good, 0 = neutral
  const GOOD = { fat: -1, water: 1, muscle: 1, bone: 0, bmi: -1 };
  const BAD = new Set(["unavailable", "unknown", undefined, null, "", "None", "none"]);
  const num = (v) => { if (BAD.has(v)) return null; const n = parseFloat(v); return isNaN(n) ? null : n; };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const STYLE = `
    :host { display:block; }
    ha-card { padding:14px 16px 16px; }
    .head { display:flex; align-items:flex-start; justify-content:space-between; gap:10px; margin-bottom:12px; }
    .who { display:flex; align-items:center; gap:10px; min-width:0; }
    .avatar { width:36px; height:36px; border-radius:50%; flex:none; display:flex; align-items:center; justify-content:center;
      font-size:15px; font-weight:500; color:var(--primary-color);
      background:color-mix(in srgb, var(--primary-color) 15%, transparent); }
    .name { font-size:16px; font-weight:500; line-height:1.2; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .sub, .lbl { font-size:12px; color:var(--secondary-text-color); line-height:1.3; }
    .last { text-align:right; flex:none; cursor:pointer; }
    .last .val { font-size:13px; font-weight:500; }
    .last ha-icon, .lbl ha-icon { --mdc-icon-size:14px; vertical-align:-2px; }
    .weight { display:flex; align-items:baseline; gap:8px; cursor:pointer; }
    .weight .big { font-size:40px; font-weight:500; line-height:1; }
    .weight .unit { font-size:16px; color:var(--secondary-text-color); }
    .weight .chg { margin-left:auto; font-size:13px; white-space:nowrap; }
    svg.graph { display:block; width:100%; height:60px; margin:8px 0 14px; overflow:visible; }
    .grid { display:grid; grid-template-columns:repeat(2, minmax(0,1fr)); gap:10px; }
    .tile { background:var(--secondary-background-color, rgba(127,127,127,.08)); border-radius:10px; padding:10px 12px; cursor:pointer; }
    .row { display:flex; align-items:baseline; justify-content:space-between; gap:6px; margin-top:2px; }
    .v { font-size:20px; font-weight:500; }
    .v small, .foot small { font-size:13px; font-weight:400; color:var(--secondary-text-color); }
    .trend { font-size:12px; white-space:nowrap; }
    .trend ha-icon { --mdc-icon-size:16px; vertical-align:-3px; }
    .up-good, .down-good { color:var(--success-color, #43a047); }
    .up-bad, .down-bad { color:var(--error-color, #db4437); }
    .flat, .neutral { color:var(--secondary-text-color); }
    .foot { display:flex; justify-content:space-between; align-items:center; margin-top:12px; padding-top:10px;
      border-top:1px solid var(--divider-color); font-size:13px; color:var(--secondary-text-color); }
    .foot b { color:var(--primary-text-color); font-weight:500; }
    .foot span { cursor:pointer; }
    .warn { color:var(--secondary-text-color); padding:8px 0; }
  `;

  class MedisanaScaleCard extends HTMLElement {
    setConfig(config) {
      this._config = { ...DEFAULTS, ...config };
      this._t = T[this._config.language] || T.nl;
      this._sig = null;
      this._histKey = null;
      if (!this.shadowRoot) {
        this.attachShadow({ mode: "open" });
        this.shadowRoot.addEventListener("click", (e) => {
          const el = e.target.closest("[data-entity]");
          if (el && el.dataset.entity) this._moreInfo(el.dataset.entity);
        });
      }
      this._render();
    }

    set hass(hass) {
      this._hass = hass;
      const c = this._config;
      const ids = ["weight", "fat", "water", "muscle", "bone", "kcal", "bmi", "last_measurement",
        "weight_change", "fat_change", "water_change", "muscle_change", "bone_change", "bmi_change"].map((k) => c[k]);
      const sig = ids.map((id) => { const s = id && hass.states[id]; return s ? s.state + "|" + s.last_updated : "-"; }).join(",");
      if (sig !== this._sig) { this._sig = sig; this._render(); }
      this._loadHistory();
    }

    getCardSize() { return 5; }

    static getStubConfig(hass) {
      const find = (re) => Object.keys(hass.states).find((e) => e.startsWith("sensor.") && re.test(e)) || "";
      return {
        name: hass.user?.name || "",
        weight: find(/scale.*weight|weegschaal.*(gewicht|weight)$/),
        fat: find(/scale.*body_fat|weegschaal.*(vet|fat)$/),
        water: find(/scale.*body_water|weegschaal.*water$/),
        muscle: find(/scale.*muscle|weegschaal.*(spier|muscle)/),
        bone: find(/scale.*bone|weegschaal.*(bot|bone)/),
        kcal: find(/scale.*(calories|kcal)|weegschaal.*kcal/),
      };
    }

    static getConfigForm() {
      const ent = (name, required = false) => ({ name, required, selector: { entity: { domain: "sensor" } } });
      return {
        schema: [
          { name: "name", selector: { text: {} } },
          { name: "subtitle", selector: { text: {} } },
          ent("weight", true),
          { type: "grid", name: "", schema: [ent("fat"), ent("water"), ent("muscle"), ent("bone"), ent("kcal"), ent("bmi")] },
          { type: "expandable", name: "", title: "Change sensors", schema: [
            ent("weight_change"), ent("fat_change"), ent("water_change"), ent("muscle_change"),
            ent("bone_change"), ent("bmi_change"), ent("last_measurement"),
          ] },
          { type: "grid", name: "", schema: [
            { name: "weight_goal", selector: { select: { mode: "dropdown", options: [
              { value: "lose", label: "Lose weight" }, { value: "gain", label: "Gain weight" }, { value: "keep", label: "Keep weight" }] } } },
            { name: "language", selector: { select: { mode: "dropdown", options: [{ value: "nl", label: "Nederlands" }, { value: "en", label: "English" }] } } },
            { name: "history_days", selector: { number: { min: 7, max: 365, mode: "box" } } },
            { name: "show_graph", selector: { boolean: {} } },
          ] },
        ],
        computeLabel: (s) => ({
          name: "Name", subtitle: "Subtitle", weight: "Weight", fat: "Body fat", water: "Body water", muscle: "Muscle mass",
          bone: "Bone mass", kcal: "Calories (BMR)", bmi: "BMI", weight_change: "Weight change", fat_change: "Fat change",
          water_change: "Water change", muscle_change: "Muscle change", bone_change: "Bone change", bmi_change: "BMI change",
          last_measurement: "Last measurement", weight_goal: "Weight goal", language: "Language",
          history_days: "Graph (days)", show_graph: "Show weight graph",
        }[s.name] || s.name),
      };
    }

    // ---------- helpers ----------
    _val(id) { const s = id && this._hass?.states[id]; return s ? num(s.state) : null; }

    _fmt(v, dec = 1) {
      const lang = this._hass?.locale?.language || this._config.language;
      return v.toLocaleString(lang, { minimumFractionDigits: dec, maximumFractionDigits: dec });
    }

    _trend(delta, good, dec = 1, unit = "") {
      if (delta === null) return "";
      const step = 0.5 * Math.pow(10, -dec);
      if (Math.abs(delta) < step) {
        return `<span class="trend flat"><ha-icon icon="mdi:arrow-right"></ha-icon> ${this._fmt(0, dec)}${unit}</span>`;
      }
      const up = delta > 0;
      const cls = good === 0 ? "neutral" : (up === good > 0 ? (up ? "up-good" : "down-good") : (up ? "up-bad" : "down-bad"));
      const icon = up ? "mdi:arrow-top-right" : "mdi:arrow-bottom-right";
      return `<span class="trend ${cls}"><ha-icon icon="${icon}"></ha-icon> ${this._fmt(Math.abs(delta), dec)}${unit}</span>`;
    }

    _when() {
      const c = this._config;
      const s = this._hass.states[c.last_measurement];
      let d = s && !BAD.has(s.state) ? new Date(s.state) : null;
      if (!d || isNaN(d)) {
        const w = this._hass.states[c.weight];
        const a = w?.attributes.laatste_meting || w?.attributes.last_measurement;
        d = w ? new Date(a || w.last_updated) : null;
      }
      if (!d || isNaN(d)) return "–";
      const lang = this._hass?.locale?.language || c.language;
      const time = d.toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" });
      const day0 = new Date(); day0.setHours(0, 0, 0, 0);
      const diff = Math.round((day0 - new Date(d).setHours(0, 0, 0, 0)) / 86400000);
      if (diff === 0) return `${this._t.today} · ${time}`;
      if (diff === 1) return `${this._t.yesterday} · ${time}`;
      return `${d.toLocaleDateString(lang, { day: "numeric", month: "short" })} · ${time}`;
    }

    _moreInfo(entityId) {
      const ev = new Event("hass-more-info", { bubbles: true, composed: true });
      ev.detail = { entityId };
      this.dispatchEvent(ev);
    }

    async _loadHistory() {
      const c = this._config;
      if (!c.show_graph || !c.weight || !this._hass) return;
      const w = this._hass.states[c.weight];
      const key = `${c.weight}|${c.history_days}|${w?.last_updated}`;
      if (key === this._histKey || this._histBusy) return;
      if (this._histAt && Date.now() - this._histAt < 60000 && this._histKey?.startsWith(`${c.weight}|${c.history_days}|`)) return;
      this._histBusy = true;
      try {
        const end = new Date();
        const start = new Date(end - c.history_days * 86400000);
        const res = await this._hass.callWS({
          type: "history/history_during_period", start_time: start.toISOString(), end_time: end.toISOString(),
          entity_ids: [c.weight], minimal_response: true, no_attributes: true, significant_changes_only: false,
        });
        const pts = (res[c.weight] || []).map((p) => {
          const t = p.lu ?? p.lc ?? (p.last_updated ? Date.parse(p.last_updated) / 1000 : null);
          return { t: t * 1000, v: num(p.s ?? p.state) };
        }).filter((p) => p.v !== null && p.t);
        this._points = pts;
        this._histKey = key;
        this._histAt = Date.now();
        this._render();
      } catch (e) {
        this._histKey = key;
      } finally {
        this._histBusy = false;
      }
    }

    _graph() {
      const pts = this._points || [];
      if (!this._config.show_graph || pts.length < 2) return "";
      const W = 300, H = 60, P = 4;
      const t0 = pts[0].t, t1 = pts[pts.length - 1].t || t0 + 1;
      let lo = Math.min(...pts.map((p) => p.v)), hi = Math.max(...pts.map((p) => p.v));
      if (hi - lo < 1) { const m = (hi + lo) / 2; lo = m - 0.5; hi = m + 0.5; }
      const x = (t) => P + ((t - t0) / Math.max(t1 - t0, 1)) * (W - 2 * P);
      const y = (v) => P + (1 - (v - lo) / (hi - lo)) * (H - 2 * P);
      const line = pts.map((p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ");
      const last = pts[pts.length - 1];
      return `<svg class="graph" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" data-entity="${esc(this._config.weight)}">
        <line x1="0" y1="${H - 1}" x2="${W}" y2="${H - 1}" stroke="var(--divider-color)" stroke-width="1" vector-effect="non-scaling-stroke"/>
        <polyline fill="none" stroke="var(--primary-color)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"
          vector-effect="non-scaling-stroke" points="${line}"/>
        <circle cx="${x(last.t).toFixed(1)}" cy="${y(last.v).toFixed(1)}" r="3.5" fill="var(--primary-color)"/>
      </svg>`;
    }

    _tile(key, icon, unit) {
      const c = this._config;
      const v = this._val(c[key]);
      const d = this._val(c[key + "_change"]);
      return `<div class="tile" data-entity="${esc(c[key + "_change"] && this._hass.states[c[key + "_change"]] ? c[key + "_change"] : c[key])}">
        <div class="lbl"><ha-icon icon="${icon}"></ha-icon> ${this._t[key]}</div>
        <div class="row"><span class="v">${v === null ? "–" : this._fmt(v)} <small>${unit}</small></span>${this._trend(d, GOOD[key])}</div>
      </div>`;
    }

    _render() {
      if (!this.shadowRoot || !this._config) return;
      const c = this._config, t = this._t;
      if (!this._hass) { this.shadowRoot.innerHTML = `<style>${STYLE}</style><ha-card></ha-card>`; return; }
      if (!c.weight) {
        this.shadowRoot.innerHTML = `<style>${STYLE}</style><ha-card><div class="warn">${t.no_weight}</div></ha-card>`;
        return;
      }
      const name = c.name || this._hass.states[c.weight]?.attributes.friendly_name || "";
      const w = this._val(c.weight);
      const wd = this._val(c.weight_change);
      const goal = { lose: -1, gain: 1, keep: 0 }[c.weight_goal] ?? -1;
      const bmi = this._val(c.bmi);
      const kcal = this._val(c.kcal);
      const tiles = [["fat", "mdi:water-percent", "%"], ["water", "mdi:water", "%"], ["muscle", "mdi:arm-flex", "%"], ["bone", "mdi:bone", "kg"]]
        .filter(([k]) => c[k]).map(([k, i, u]) => this._tile(k, i, u)).join("");

      this.shadowRoot.innerHTML = `<style>${STYLE}</style>
        <ha-card>
          <div class="head">
            <div class="who">
              <div class="avatar">${esc((name || "?").trim().charAt(0).toUpperCase())}</div>
              <div style="min-width:0"><div class="name">${esc(name)}</div><div class="sub">${esc(c.subtitle)}</div></div>
            </div>
            <div class="last" data-entity="${esc(this._hass.states[c.last_measurement] ? c.last_measurement : c.weight)}">
              <div class="lbl"><ha-icon icon="mdi:clock-outline"></ha-icon> ${t.last}</div>
              <div class="val">${w === null ? t.no_data : this._when()}</div>
            </div>
          </div>
          <div class="weight" data-entity="${esc(c.weight)}">
            <span class="big">${w === null ? "–" : this._fmt(w)}</span><span class="unit">kg</span>
            <span class="chg">${wd === null ? "" : this._trend(wd, goal, 1, " kg") + ` <span class="lbl">${t.vs_prev}</span>`}</span>
          </div>
          ${this._graph() || '<div style="height:12px"></div>'}
          ${tiles ? `<div class="grid">${tiles}</div>` : ""}
          ${bmi !== null || kcal !== null ? `<div class="foot">
            ${bmi !== null ? `<span data-entity="${esc(c.bmi)}">${t.bmi} <b>${this._fmt(bmi)}</b> ${this._trend(this._val(c.bmi_change), GOOD.bmi)}</span>` : "<span></span>"}
            ${kcal !== null ? `<span data-entity="${esc(c.kcal)}">${t.kcal} <b>${this._fmt(kcal, 0)}</b></span>` : ""}
          </div>` : ""}
        </ha-card>`;
    }
  }

  if (!customElements.get(TAG)) customElements.define(TAG, MedisanaScaleCard);
  window.customCards = window.customCards || [];
  if (!window.customCards.some((c) => c.type === TAG)) {
    window.customCards.push({
      type: TAG, name: "Medisana Scale Card", preview: true,
      description: "Weight, body composition and trend arrows for a Medisana BS444 scale (ESPHome).",
    });
  }
  console.info(`%c MEDISANA-SCALE-CARD %c v${VERSION} `, "background:#1976d2;color:#fff;border-radius:3px 0 0 3px", "background:#424242;color:#fff;border-radius:0 3px 3px 0");
})();
