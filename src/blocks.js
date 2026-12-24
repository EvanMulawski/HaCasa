// The blocks of a page with columns (boards.js): small tiles, readings and larger blocks (clock, weather, thermostat, garage
// door, camera …). A block keeps its own settings, so the same light can have another name or size on another page.
// TYPES lists every kind: its fields (drawn by the block editor) and how it is drawn.
import { html, svg, nothing } from "lit";
import { classMap } from "lit/directives/class-map.js";
import { t, tn, locale, timeOpts, hourLabel } from "./i18n.js";
import { domain, num, isOn, unavailable } from "./util.js";
import { pressDir, anyIco, condText, addedCard } from "./cards.js";
import { openFor } from "./search.js";
import { wxIcon, nightAt, nightCond, condNow } from "./sky.js";
import { loadGraph, line, DC_ICON } from "./graph.js";
import { webrtcInstalled } from "./camrtc.js";
import { INK } from "./tokens.js";
import "./camsnap.js";

const st = (p, id) => id ? p.hass.states[id] || null : null;
const nm = (p, b, id = b.entity) => b.name || st(p, id)?.attributes?.friendly_name || id || t("Kies een entiteit");
const TOGGLES = ["light", "switch", "input_boolean", "fan", "lock", "automation", "siren", "humidifier"];
export const canToggle = id => !!id && TOGGLES.includes(domain(id));
/** dates as Home Assistant writes them for this person: month first in the US, also where HaCasa's own English is British */
const dates = p => { const l = locale(), f = p.hass.locale?.date_format; return l.startsWith("en") && (f === "MDY" || (!["DMY", "YMD"].includes(f) && p.hass.config?.country === "US")) ? "en-US" : l; };
const DOM = { light: "mdi:lightbulb", switch: "mdi:toggle-switch-variant", input_boolean: "mdi:toggle-switch-outline", lock: "mdi:lock-outline", fan: "mdi:fan", climate: "mdi:thermostat", cover: "mdi:garage-variant", media_player: "mdi:speaker", camera: "mdi:cctv", input_number: "mdi:ray-vertex", number: "mdi:ray-vertex", binary_sensor: "mdi:radiobox-blank", person: "mdi:account" };
const BIN = { moisture: ["mdi:water-alert", "mdi:water-off"], door: ["mdi:door-open", "mdi:door-closed"], garage_door: ["mdi:garage-open-variant", "mdi:garage-variant"], window: ["mdi:window-open", "mdi:window-closed"], motion: ["mdi:motion-sensor", "mdi:motion-sensor-off"], battery: ["mdi:battery-alert", "mdi:battery"] };
const MORE = { precipitation: "mdi:weather-rainy", atmospheric_pressure: "mdi:gauge", irradiance: "mdi:sun-wireless-outline", wind_speed: "mdi:weather-windy" };
function iconOf(s, own) {
  if (own) return own; if (!s) return "mdi:help-circle-outline";
  const dc = s.attributes.device_class, d = domain(s.entity_id);
  if (s.attributes.icon) return s.attributes.icon;
  if (d === "binary_sensor" && BIN[dc]) return BIN[dc][isOn(s) ? 0 : 1];
  return (d === "sensor" && (DC_ICON[dc] || MORE[dc])) || DOM[d] || "mdi:eye-outline";
}
/** a reading as [value, unit]; dec: how many decimals, else what Home Assistant shows */
export function reading(p, s, dec) {
  if (!s || s.state === "unavailable") return [t("Onbereikbaar"), ""];
  if (s.state === "unknown") return [t("Onbekend"), ""];
  const d = domain(s.entity_id), n = /^-?\d*\.?\d+(e-?\d+)?$/i.test(s.state) ? num(s.state) : null, u = s.attributes.unit_of_measurement || "";
  if (n != null && ["sensor", "input_number", "number", "counter"].includes(d)) {
    const k = dec ?? p.hass.entities?.[s.entity_id]?.display_precision;
    return [n.toLocaleString(locale(), k != null ? { minimumFractionDigits: k, maximumFractionDigits: k } : { maximumFractionDigits: 2 }), u.startsWith("°") ? "°" : u];
  }
  if (d === "light" && isOn(s)) { const x = s.attributes.brightness; return x != null ? [Math.round(x / 2.55) + "%", ""] : [t("Aan"), ""]; }
  if (s.state === "on" && d !== "binary_sensor") return [t("Aan"), ""];
  if (s.state === "off" && d !== "binary_sensor") return [t("Uit"), ""];
  const f = p.hass.formatEntityState?.(s) ?? s.state.replace(/_/g, " ");
  return [f.charAt(0).toUpperCase() + f.slice(1), ""];
}
const val = (p, s, dec) => { const [v, u] = reading(p, s, dec); return html`${v}${!u ? nothing : u === "°" ? u : html`<small>${u === "%" ? u : " " + u}</small>`}`; };

/* ---------- colours by rule ---------- */
export const COLORS = { yellow: "var(--hc-warn)", red: "var(--hc-alert)", green: "var(--hc-ok)", blue: "var(--hc-open)" };
/** the first rule that holds gives its colour. "diff" compares with another sensor, both in whole numbers, so a reading that
 *  hovers between two values doesn't flicker */
export function ruleColor(p, rules, s) {
  if (!s) return null;
  for (const r of rules || []) {
    const v = num(s.state), w = num(r.value), o = r.op === "diff" ? num(st(p, r.ref)?.state) : null;
    const hit = r.op === "eq" ? s.state === String(r.value ?? "") : r.op === "ne" ? s.state !== String(r.value ?? "")
      : v == null || w == null ? false : r.op === "gt" ? v > w : r.op === "ge" ? v >= w : r.op === "lt" ? v < w : r.op === "le" ? v <= w : r.op === "diff" ? o != null && Math.abs(Math.floor(v) - Math.floor(o)) >= w : false;
    if (hit) return COLORS[r.color] || COLORS.yellow;
  }
  return null;
}

/* ---------- what a tap does ---------- */
const flip = (p, s) => domain(s.entity_id) === "lock" ? p.call("lock", s.state === "locked" ? "unlock" : "lock", { entity_id: s.entity_id }) : p.call("homeassistant", "toggle", { entity_id: s.entity_id });
const ask = (p, b, s, run) => b.confirm ? p.openPopup({ type: "confirm", big: nm(p, b), sub: t("Weet je het zeker?"), ok: run }) : run();
function act(p, b, s, what) {
  if (!what || what === "none") return;
  if (what.startsWith("page:")) return p.goKey(what.slice(5));
  if (!s) return;
  if (what === "toggle") return unavailable(s) ? undefined : ask(p, b, s, () => flip(p, s));
  if (what === "more") return p.moreInfo(s.entity_id);
  return openFor(p, s, null);
}
const press = (p, b, s, def = "popup") => pressDir(p, { tap: () => act(p, b, s, b.tap || def), hold: () => act(p, b, s, b.hold || (def === "none" ? "none" : "popup")) });

/* ---------- tile ---------- */
function tile(p, b) {
  const s = st(p, b.entity), tog = canToggle(b.entity), un = !s || s.state === "unavailable", on = !un && (tog || domain(b.entity || "") === "binary_sensor") && (domain(b.entity) === "lock" ? s.state === "unlocked" : isOn(s));
  const al = un ? COLORS.red : ruleColor(p, b.rules, s), s2 = st(p, b.entity2), c2 = s2 && ruleColor(p, b.rules2, s2);
  const second = s2 ? b.word2 ? html`<span class="b2" style=${c2 ? `color:${c2}` : ""}>${val(p, s2)}</span>` : html`<span class="b2">${b.name2 ? html`<em>${b.name2}</em> ` : nothing}<b>${val(p, s2, b.dec)}</b></span>` : nothing;
  return html`<div class=${classMap({ bk: true, bt: true, row: b.look === "row", lamp: domain(b.entity || "") === "light", on: on && !al, off: tog && !on && !un, al: !!al })} style=${al ? `--al:${al}` : ""} ${press(p, b, s, tog ? "toggle" : "popup")}>
    <span class="bi">${anyIco(iconOf(s, b.icon))}</span><span class="bn">${nm(p, b)}</span>${second}<span class="bv">${val(p, s, b.dec)}</span></div>`;
}

/* ---------- wind ---------- */
const DIRS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
export const cardinal = deg => { const n = num(deg); return n == null ? "–" : DIRS[Math.round((n % 360 + 360) % 360 / 22.5) % 16]; };
function wind(p, b) {
  const d = st(p, b.entity), s = st(p, b.speed), g = st(p, b.gust), m = st(p, b.gustMax), r = x => x && num(x.state) != null ? Math.round(num(x.state)) : "–";
  return html`<div class="bk bwind" ${press(p, b, s || d)}><span class="bi">${anyIco(b.icon || "mdi:weather-windy")}</span><b class="wd">${cardinal(d?.state)}</b><b class="ws">${r(s)}<small> ${s?.attributes.unit_of_measurement || ""}</small></b>
    ${g || m ? html`<span class="wg"><small>${t("Windstoten")}</small><span>${g ? html`<b>${r(g)}</b>` : nothing}${m ? html`<i title=${t("hoogste onlangs")}>${r(m)}</i>` : nothing}</span></span>` : nothing}</div>`;
}

/* ---------- clock ---------- */
const clockBlock = (p, b) => html`<div class=${"bclock " + (b.align || "")}><b>${new Date().toLocaleTimeString(locale(), timeOpts())}</b><span>${new Date().toLocaleDateString(dates(p), { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</span></div>`;

/* ---------- weather ---------- */
const wxEnt = (p, b) => st(p, b.entity) || p.home?.weather || null;
/** the forecast of one weather entity, read again every half hour; a failed read is tried again after a minute */
function forecast(p, id) {
  const m = p._bwx ||= new Map(), c = m.get(id);
  if (c && Date.now() - c.at < (c.ok === false ? 6e4 : 18e5)) return c;
  const next = { ...(c || { hourly: null, daily: null }), at: Date.now() }; m.set(id, next);
  const get = async type => (await p.hass.callWS({ type: "call_service", domain: "weather", service: "get_forecasts", service_data: { type }, target: { entity_id: id }, return_response: true }))?.response?.[id]?.forecast || [];
  Promise.allSettled([get("hourly"), get("daily")]).then(([h, d]) => { m.set(id, { at: next.at, ok: h.status === "fulfilled" || d.status === "fulfilled", hourly: h.value || next.hourly || [], daily: d.value || next.daily || [] }); p.requestUpdate(); });
  return next;
}
function weather(p, b) {
  const w = wxEnt(p, b), s = st(p, b.temp), x = st(p, b.text), v = s ? num(s.state) : num(w?.attributes.temperature);
  return html`<div class="bwx" ${press(p, b, w)}><div class="wt"><b>${v == null ? "–" : Math.round(v)}<sup>°</sup></b>${w && !unavailable(w) ? wxIcon(condNow(p, w), 76) : nothing}</div>
    <div class="wc">${x ? reading(p, x)[0] : w ? condText(condNow(p, w)) : t("Kies een entiteit")}</div></div>`;
}
const pop = f => { const n = num(f.precipitation_probability); return n == null ? nothing : html`<span class=${n >= 10 ? "pp" : "pp dry"}>${Math.round(n)}%</span>`; };
const waiting = l => html`<div class="bk bnone">${l ? t("Geen verwachting beschikbaar") : t("Laden…")}</div>`;
function daily(p, b) {
  const w = wxEnt(p, b); if (!w) return waiting([]);
  const today = new Date(); today.setHours(0, 0, 0, 0); const from = new Date(today); if (b.tomorrow) from.setDate(from.getDate() + 1);
  const all = forecast(p, w.entity_id).daily, list = (all || []).filter(f => new Date(f.datetime) >= from && f.is_daytime !== false).slice(0, b.days || 5);
  if (!list.length) return waiting(all);
  return html`<div class="bk bdays" style=${`--n:${list.length}`} ${press(p, b, w)}>${list.map(f => { const d = new Date(f.datetime), hi = num(f.temperature), lo = num(f.templow);
    return html`<div><em>${d.toDateString() === today.toDateString() ? t("Vandaag") : d.toLocaleDateString(locale(), { weekday: "short" })}</em>${wxIcon(f.condition, 34)}<b>${hi == null ? "–" : Math.round(hi) + "°"}</b><span>${lo == null ? "" : Math.round(lo) + "°"}</span>${pop(f)}${b.amount && num(f.precipitation) != null ? html`<span class="pa">${num(f.precipitation).toLocaleString(locale(), { maximumFractionDigits: 2 })} ${w.attributes.precipitation_unit || ""}</span>` : nothing}</div>`; })}</div>`;
}
/** a wind barb: a half line for 5 knots, a full one for 10, a flag for 50; it points to where the wind comes from */
function barb(speed, unit, deg) {
  const kn = speed * ({ mph: .869, "km/h": .54, "m/s": 1.944, "ft/s": .592 }[unit] || 1); let k = Math.round(kn / 5) * 5, y = 2; const out = [];
  if (k < 5) return svg`<svg viewBox="0 0 28 28" class="barb"><circle cx="14" cy="14" r="4" fill="none"/></svg>`;
  for (; k >= 50; k -= 50, y += 5) out.push(svg`<path d=${`M14 ${y}h8l-8 4z`} class="fl"/>`);
  for (; k >= 10; k -= 10, y += 3) out.push(svg`<path d=${`M14 ${y}l8-3`}/>`);
  if (k >= 5) { if (y === 2) y = 5; out.push(svg`<path d=${`M14 ${y}l4.5-1.7`}/>`); }
  return svg`<svg viewBox="0 0 28 28" class="barb"><g transform=${`rotate(${num(deg) || 0} 14 14)`}><path d="M14 2v24"/>${out}</g></svg>`;
}
function hourly(p, b) {
  const w = wxEnt(p, b); if (!w) return waiting([]);
  const all = forecast(p, w.entity_id).hourly, list = (all || []).filter(f => new Date(f.datetime).getTime() > Date.now() - 36e5).slice(0, b.hours || 48);
  if (!list.length) return waiting(all);
  const step = list.length <= 16 ? 1 : list.length <= 32 ? 2 : 3, unit = w.attributes.wind_speed_unit || "", ts = list.map(f => num(f.temperature)).filter(v => v != null);
  const cells = []; for (let i = 0; i < list.length; i += step) cells.push(list.slice(i, i + step));
  return html`<div class="bk bhours" style=${`--n:${cells.length}`} ${press(p, b, w)}>
    <div class="hl">${line(ts)}</div>
    <div class="hg">${cells.map((c, i) => { const f = c[0], d = new Date(f.datetime), prev = i && new Date(cells[i - 1][0].datetime), day = !i || prev.toDateString() !== d.toDateString(), sp = num(f.wind_speed), r = c.map(x => num(x.precipitation_probability)).filter(v => v != null);
      return html`<div class=${day && i ? "nd" : ""}><em>${day ? d.toLocaleDateString(locale(), { weekday: "short" }) : nothing}</em>${wxIcon(nightCond(f.condition, nightAt(p.hass, f.datetime, f.is_daytime)), 30)}<b>${Math.round(num(f.temperature) ?? 0)}°</b>
        <span class="rb"><i style=${`height:${r.length ? Math.max(...r) : 0}%`}></i></span>${r.length ? pop({ precipitation_probability: Math.max(...r) }) : nothing}${sp == null ? nothing : html`${barb(sp, unit, f.wind_bearing)}<span class="sp">${Math.round(sp)}</span>`}<small>${hourLabel(d, t("{h}u", { h: d.getHours() }))}</small></div>`; })}</div>
    <div class="hu">${t("wind in {u}", { u: unit })} · ${t("kans op neerslag")}</div></div>`;
}

/* ---------- thermostat ---------- */
/** With a request helper (an input_number that an automation passes on), + and − change the helper and never the thermostat; the
 *  number asked for blinks until the thermostat has it. A tap elsewhere does nothing then: the thermostat's own popup would go around the helper */
function climate(p, b) {
  const s = st(p, b.entity), rq = st(p, b.request), un = !s || unavailable(s), a = s?.attributes || {}, tgt = num(a.temperature), ask0 = rq && !unavailable(rq) ? num(rq.state) : null;
  const name = st(p, b.nameEntity), title = b.name || (name && !unavailable(name) ? name.state : "") || nm(p, b), wait = !un && tgt != null && ask0 != null && ask0 !== tgt;
  const big = un ? "--" : tgt == null ? t("Uit") : fmt(wait ? ask0 : tgt), act = un ? "" : a.hvac_action;
  const hide = new Set([...(b.hide || []), ...(b.coolOff && isOn(st(p, b.coolOff)) ? ["cool"] : [])]), modes = un ? [] : ["heat", "off", "cool", "heat_cool", "auto"].filter(m => (a.hvac_modes || []).includes(m) && !hide.has(m));
  const step = dir => { if (un || tgt == null) return;
    if (b.request) { if (rq && !unavailable(rq)) p.call(domain(b.request), dir > 0 ? "increment" : "decrement", { entity_id: b.request }); else p.showToast(t("De helper voor het verzoek is onbereikbaar")); return; }
    p.call("climate", "set_temperature", { entity_id: b.entity, temperature: Math.max(a.min_temp ?? -99, Math.min(a.max_temp ?? 199, Math.round((tgt + dir * (a.target_temp_step || .5)) * 100) / 100)) }); };
  const g = b.graph && st(p, b.graph) ? history(p, b.graph, 24) : null;
  return html`<div class=${classMap({ bk: true, bclim: true, un, heating: act === "heating", cooling: act === "cooling", wait })} ${press(p, b, s, b.request ? "none" : "popup")}>
    ${g ? html`<div class="cg">${line(g.pts)}</div>` : nothing}
    <div class="ct"><b class="cn">${big}</b><span class="cl">${title}</span>
      <span class="cs">${un ? t("Offline") : html`<span>${anyIco("mdi:thermometer")}${a.current_temperature ?? "–"}°</span>${a.current_humidity != null ? html`<span>${anyIco("mdi:water-percent")}${Math.round(a.current_humidity)}%</span>` : nothing}`}</span></div>
    ${modes.length ? html`<div class="cm">${modes.map(m => html`<button class=${classMap({ on: s.state === m, [m]: true })} title=${MODE_LBL()[m]} aria-label=${MODE_LBL()[m]} aria-pressed=${s.state === m} @pointerdown=${stop} @click=${e => { stop(e); p.call("climate", "set_hvac_mode", { entity_id: b.entity, hvac_mode: m }); }}><ha-icon icon=${MODE_ICO[m]}></ha-icon></button>`)}</div>` : nothing}
    ${un ? nothing : html`<div class="cu"><button ?disabled=${tgt == null} title=${t("Warmer")} aria-label=${t("Warmer")} @pointerdown=${stop} @click=${e => { stop(e); step(1); }}><ha-icon icon="mdi:chevron-up"></ha-icon></button><button ?disabled=${tgt == null} title=${t("Koeler")} aria-label=${t("Koeler")} @pointerdown=${stop} @click=${e => { stop(e); step(-1); }}><ha-icon icon="mdi:chevron-down"></ha-icon></button></div>`}
  </div>`;
}
const stop = e => e.stopPropagation();
const fmt = v => v.toLocaleString(locale(), { maximumFractionDigits: 1 });
const MODE_ICO = { heat: "mdi:fire", off: "mdi:power", cool: "mdi:snowflake", heat_cool: "mdi:sun-snowflake-variant", auto: "mdi:thermostat-auto" };
const MODE_LBL = () => ({ heat: t("Verwarmen"), off: t("Uit"), cool: t("Koelen"), heat_cool: t("Verwarmen en koelen"), auto: t("Automatisch") });
const history = (p, entity, hours) => { const id = "b:" + entity, h = p.graphHist?.[id + ":" + hours]; if (!h || Date.now() - h.at > 3e5) loadGraph(p, { id, entity, hours }); return h || { pts: [] }; };

/* ---------- garage door ---------- */
function door(p, b) {
  const s = st(p, b.entity), un = !s || unavailable(s), shut = s?.state === "closed", busy = ["opening", "closing"].includes(s?.state), f = s?.attributes.supported_features ?? 11;
  const go = svc => e => { stop(e); ask(p, b, s, () => p.call("cover", svc, { entity_id: b.entity })); }, extra = [[b.light, "mdi:lightbulb", t("Lamp")], [b.lock, "mdi:lock-outline", t("Slot")]].filter(x => st(p, x[0]));
  const word = { open: t("Open"), closed: t("Dicht"), opening: t("Gaat open"), closing: t("Gaat dicht") }[s?.state] || t("Onbereikbaar");
  return html`<div class=${classMap({ bk: true, bdoor: true, shut, open: !un && !shut, busy, un })}><b class="dn">${nm(p, b)}</b><span class="ds">${word}</span>
    <ha-icon class="di" icon=${shut ? "mdi:garage-variant" : "mdi:garage-open-variant"}></ha-icon>
    <div class="dc">${[["open_cover", 1, "mdi:arrow-up", t("Openen"), s?.state === "open" && (s.attributes.current_position ?? 100) >= 100], ["stop_cover", 8, "mdi:stop", t("Stop"), false], ["close_cover", 2, "mdi:arrow-down", t("Sluiten"), shut]].filter(x => f & x[1]).map(([svc, , ic, l, off]) => html`<button ?disabled=${un || off} title=${l} aria-label=${l} @click=${go(svc)}><ha-icon icon=${ic}></ha-icon></button>`)}</div>
    ${extra.length ? html`<div class="dx">${extra.map(([id, ic, l]) => { const x = st(p, id), lk = domain(id) === "lock", on = lk ? x.state === "locked" : isOn(x);
      return html`<button class=${on ? "on" : ""} ?disabled=${unavailable(x)} title=${x.attributes.friendly_name || l} aria-label=${x.attributes.friendly_name || l} aria-pressed=${on} @click=${() => flip(p, x)}><ha-icon icon=${lk ? on ? "mdi:lock" : "mdi:lock-open-variant" : ic}></ha-icon></button>`; })}</div>` : nothing}</div>`;
}

/* ---------- graph, number, list, heading ---------- */
function graph(p, b) {
  const s = st(p, b.entity), h = s ? history(p, b.entity, b.hours || 24) : { pts: [] };
  return html`<div class="bk bgraph" ${press(p, b, s)}><span class="bi">${anyIco(iconOf(s, b.icon))}</span><span class="bn">${nm(p, b)}</span><b class="bv">${val(p, s, b.dec)}</b><div class="gg">${line(h.pts)}</div></div>`;
}
function number(p, b) {
  const s = st(p, b.entity), un = !s || unavailable(s), a = s?.attributes || {}, v = num(s?.state);
  const set = d => { if (un || v == null) return; const step = +a.step || 1, n = Math.max(a.min ?? -1e9, Math.min(a.max ?? 1e9, Math.round((v + d * step) * 1e4) / 1e4)); if (n !== v) p.call(domain(b.entity), "set_value", { entity_id: b.entity, value: n }); };
  return html`<div class=${classMap({ bk: true, bnum: true, un })}><span class="bi">${anyIco(iconOf(s, b.icon))}</span><span class="bn">${nm(p, b)}</span>
    <span class="nc"><button ?disabled=${un || v <= a.min} title=${t("Minder")} aria-label=${t("Minder")} @click=${() => set(-1)}><ha-icon icon="mdi:minus"></ha-icon></button><b>${val(p, s, b.dec)}</b><button ?disabled=${un || v >= a.max} title=${t("Meer")} aria-label=${t("Meer")} @click=${() => set(1)}><ha-icon icon="mdi:plus"></ha-icon></button></span></div>`;
}
const list = (p, b) => html`<div class="bk blist">${b.name ? html`<h4>${b.name}</h4>` : nothing}${(b.list || []).filter(x => x.entity).map(x => { const s = st(p, x.entity), c = ruleColor(p, b.rules, s), bat = s?.attributes.device_class === "battery", n = num(s?.state);
  return html`<div ${pressDir(p, { tap: () => s && openFor(p, s, null) })}>${anyIco(x.icon || (bat && !unavailable(s) && n != null ? n >= 95 ? "mdi:battery" : n < 10 ? "mdi:battery-outline" : `mdi:battery-${Math.round(n / 10) * 10}`.replace("-100", "") : iconOf(s)))}<span>${x.name || s?.attributes.friendly_name || x.entity}</span><b style=${c ? `color:${c}` : ""}>${val(p, s)}</b></div>`; })}</div>`;
const heading = (p, b) => html`<h3 class="bhead">${b.name || t("Kop")}</h3>`;

/* ---------- pictures ---------- */
const ratioCss = (b, own) => b.ratio && b.ratio !== "auto" ? b.ratio.replace("/", " / ") : own || "16 / 9";
/** own height: a picture never gets taller than the screen has room for; it gets narrower instead, so the whole picture shows */
const box = (b, own) => `aspect-ratio:${ratioCss(b, own)};--ar:${(([w, h]) => w / h)(ratioCss(b, own).split("/").map(Number)).toFixed(4)}`;
const still = s => { const u = s?.attributes.entity_picture; return u && !unavailable(s) ? u : null; };
function image(p, b) {
  const s = st(p, b.entity), src = still(s), own = (p._bar ||= new Map()).get(b.entity);
  return html`<div class=${classMap({ bpic: true, max: !b.h })} style=${box(b, own)} ${press(p, b, s)}>
    ${src ? html`<hcn-cam-snap .src=${src} .fit=${b.fit || "cover"} .interval=${Math.max(2, b.every || 10) * 1000} @snap-size=${e => { const r = `${e.detail.w} / ${e.detail.h}`; if (p._bar.get(b.entity) !== r) { p._bar.set(b.entity, r); p.requestUpdate(); } }}></hcn-cam-snap>` : html`<span class="bnone">${anyIco("mdi:cctv-off")}${t("Geen beeld beschikbaar")}</span>`}
    ${b.name ? html`<span class="pn">${b.name}</span>` : nothing}</div>`;
}
function stream(p, b) {
  const ok = webrtcInstalled(p.hass), has = b.stream || b.entity, bad = p._bbad?.has(b.id);
  return html`<div class=${classMap({ bpic: true, max: !b.h })} style=${box(b, "16 / 9")}>${ok && has && !bad ? html`<hcn-cam-rtc .controls=${!b.plain} .fit=${b.fit || "cover"} .stream=${b.stream || undefined} .entity=${b.stream ? undefined : b.entity} .prefer=${!!b.rtc} .hass=${p.hass} @rtc-failed=${() => { (p._bbad ||= new Set()).add(b.id); p.requestUpdate(); }}></hcn-cam-rtc>`
    : html`<span class="bnone">${anyIco("mdi:cctv-off")}${!has ? t("Geen streamnaam") : !ok ? t("WebRTC Camera niet gevonden") : t("Geen beeld beschikbaar")}</span>`}</div>`;
}

/* ---------- weather alerts and the weather radio ---------- */
const NONE = new Set(["", "unknown", "unavailable", "none", "###"]);
function onAir(p, b) {
  const c = st(p, b.entity), n = st(p, b.nameEntity), code = String(c?.state ?? "").trim(), name = n && !unavailable(n) ? n.state.trim() : "";
  if (!c || NONE.has(code.toLowerCase())) return p.edit ? html`<div class="bk bnone">${t("Verschijnt zodra de weerradio een waarschuwing uitzendt")}</div>` : nothing;
  return html`<div class="bair" role="alert"><ha-icon icon="mdi:radio-tower"></ha-icon><b>${name || code}</b><span>${t("Weerradio zendt een waarschuwing uit")}</span></div>`;
}
const SEV = { extreme: "x", severe: "s", moderate: "m", minor: "l" };
function alerts(p, b) {
  const s = st(p, b.entity), l = Array.isArray(s?.attributes.Alerts) ? s.attributes.Alerts : [], zone = p.hass.config?.time_zone;
  const when = v => { const d = new Date(v); return isNaN(d) ? "–" : d.toLocaleString(dates(p), { dateStyle: "short", timeStyle: "short", hour12: timeOpts().hour12, ...(zone ? { timeZone: zone } : {}) }); };
  // the weather service puts each part of a description behind "* WHAT...": every part on a line of its own
  const parts = x => String(x).replace(/\s+(?=\* [A-Z]+(?: [A-Z]+)*\.\.\.)/g, "\n");
  return html`<div class="balerts"><h3>${!s || s.state === "unavailable" ? t("Weerwaarschuwingen onbereikbaar") : l.length ? tn(l.length, "{n} weerwaarschuwing", "{n} weerwaarschuwingen") : t("Geen weerwaarschuwingen")}</h3>
    ${l.map(a => html`<article class=${"bk " + (SEV[String(a.Severity).toLowerCase()] || "")}><h4>${a.Event}</h4>
      <small>${a.Type === "Alert" ? t("Uitgegeven {at}, geldig van {from} tot {to}", { at: when(a.Sent), from: when(a.Onset), to: when(a.Ends || a.Expires) }) : t("Bijgewerkt {at}, geldig van {from} tot {to}", { at: when(a.Sent), from: when(a.Onset), to: when(a.Ends || a.Expires) })}</small>
      ${a.Headline ? html`<p><b>${a.Headline}</b></p>` : nothing}${a.Description ? html`<p>${parts(a.Description)}</p>` : nothing}${a.Instruction ? html`<p>${a.Instruction}</p>` : nothing}</article>`)}</div>`;
}
/** sound only: a go2rtc stream that plays while this page is open. Muted follows an entity (on = muted); the button switches a helper */
function audio(p, b) {
  const m = st(p, b.mute), muted = m ? m.state !== "off" : !p._bsound?.has(b.id), ok = webrtcInstalled(p.hass), held = p._bheld?.has(b.id) && !muted;
  const tap = e => { const el = e.currentTarget.parentElement.querySelector("hcn-cam-rtc");
    if (held) { el?.wake?.(); p._bheld.delete(b.id); p.requestUpdate(); return; }   // the browser held the sound back until a tap
    const sw = b.toggle || (m && canToggle(b.mute) ? b.mute : null);
    if (sw) p.call("homeassistant", "toggle", { entity_id: sw }); else if (!m) { const x = p._bsound ||= new Set(); if (muted) x.add(b.id); else x.delete(b.id); p.requestUpdate(); } };
  const live = ok && b.stream && !p.preview;   // not in the editor's preview: that would play it twice
  return html`<div class=${classMap({ bk: true, baudio: true, on: !muted && !held })}><button @click=${tap} aria-pressed=${!muted}><ha-icon icon=${muted || held ? "mdi:volume-mute" : "mdi:volume-high"}></ha-icon><span>${nm(p, b, null) === t("Kies een entiteit") ? b.stream || t("Geluid") : b.name}<small>${!b.stream ? t("Geen streamnaam") : !ok ? t("WebRTC Camera niet gevonden") : held ? t("Tik om het geluid te starten") : muted ? t("Gedempt") : t("Geluid staat aan")}</small></span></button>
    ${live ? html`<hcn-cam-rtc hidden .audio=${true} .mute=${muted} .stream=${b.stream} .hass=${p.hass} @rtc-held=${() => { (p._bheld ||= new Set()).add(b.id); p.requestUpdate(); }}></hcn-cam-rtc>` : nothing}</div>`;
}

/* ---------- a card of HaCasa itself ---------- */
const card = (p, b, key) => { const c = b.key && addedCard(p, b.key, key); return c ? html`<div class="bcard">${c.tpl}</div>` : html`<div class="bk bnone">${b.key ? t("Kaart niet gevonden") : t("Kies een kaart")}</div>`; };

/* ---------- the kinds ---------- */
const E = (k, label, doms, sub) => ({ k, label, type: "entity", doms, sub }), NAME = () => ({ k: "name", label: t("Naam"), type: "text", ph: t("automatisch") }), ICON = () => ({ k: "icon", label: t("Icoon"), type: "icon" });
const DEC = () => ({ k: "dec", label: t("Decimalen"), type: "num", min: 0, max: 4, ph: t("automatisch") }), TAP = () => [{ k: "tap", label: t("Tikken"), type: "tap" }, { k: "hold", label: t("Vasthouden"), type: "tap" }], RULES = (k = "rules", label = t("Kleur bij waarde")) => ({ k, label, type: "rules" });
const ASK = () => ({ k: "confirm", label: t("Eerst bevestigen"), type: "check" });
const PIC = auto => [{ k: "ratio", label: t("Verhouding"), type: "pick", opts: [...(auto ? [["", t("van het beeld zelf")]] : [["", "16:9"]]), ["16/9", "16:9"], ["16/10", "16:10"], ["15/9", "15:9"], ["4/3", "4:3"], ["1/1", "1:1"]].filter((x, i, l) => auto || i !== 1) }, { k: "fit", label: t("Beeld vullen"), type: "pick", opts: [["", t("bijsnijden")], ["contain", t("heel beeld")], ["fill", t("uitrekken")]] }];
export const TYPES = () => ({
  tile: { label: t("Tegel"), sub: t("lamp, schakelaar of meting"), icon: "mdi:square-rounded-outline", span: 1, draw: tile, fields: () => [E("entity", t("Entiteit")), NAME(), ICON(), { k: "look", label: t("Vorm"), type: "pick", opts: [["", t("vierkant")], ["row", t("rij")]] }, DEC(), RULES(), E("entity2", t("Tweede waarde")), { k: "name2", label: t("Naam van de tweede waarde"), type: "text" }, { k: "word2", label: t("Tweede waarde als woord"), type: "check", sub: t("zonder naam, met een eigen kleur") }, RULES("rules2", t("Kleur van de tweede waarde")), ...TAP(), ASK()] },
  heading: { label: t("Kop"), sub: t("een titel boven een groep"), icon: "mdi:format-title", draw: heading, fields: () => [{ k: "name", label: t("Tekst"), type: "text" }] },
  clock: { label: t("Klok en datum"), sub: t("groot, zonder kaart"), icon: "mdi:clock-outline", draw: clockBlock, fields: () => [{ k: "align", label: t("Uitlijnen"), type: "pick", opts: [["", t("links")], ["mid", t("midden")], ["end", t("rechts")]] }] },
  weather: { label: t("Weer nu"), sub: t("temperatuur en een zin, ook van je eigen weerstation"), icon: "mdi:weather-partly-cloudy", draw: weather, fields: () => [E("entity", t("Weer"), ["weather"]), E("temp", t("Temperatuur"), ["sensor"], t("leeg = van het weer")), E("text", t("Omschrijving"), null, t("een sensor met een zin; leeg = van het weer")), ...TAP()] },
  daily: { label: t("Verwachting per dag"), icon: "mdi:calendar-week", draw: daily, fields: () => [E("entity", t("Weer"), ["weather"]), { k: "days", label: t("Dagen"), type: "num", min: 1, max: 14, ph: "5" }, { k: "tomorrow", label: t("Vanaf morgen"), type: "check" }, { k: "amount", label: t("Hoeveelheid neerslag"), type: "check" }, ...TAP()] },
  hourly: { label: t("Verwachting per uur"), sub: t("temperatuur, kans op neerslag en wind"), icon: "mdi:chart-timeline-variant", draw: hourly, fields: () => [E("entity", t("Weer"), ["weather"]), { k: "hours", label: t("Uren"), type: "num", min: 6, max: 48, ph: "48" }, ...TAP()] },
  wind: { label: t("Wind"), sub: t("richting, snelheid en windstoten"), icon: "mdi:weather-windy", draw: wind, fields: () => [E("entity", t("Richting (graden)"), ["sensor"]), E("speed", t("Snelheid"), ["sensor"]), E("gust", t("Windstoten"), ["sensor"]), E("gustMax", t("Hoogste windstoot onlangs"), ["sensor"]), ...TAP()] },
  climate: { label: t("Thermostaat"), sub: t("groot, met de temperatuur op de achtergrond"), icon: "mdi:thermostat", draw: climate, fields: () => [E("entity", t("Thermostaat"), ["climate"]), NAME(), E("nameEntity", t("Naam uit entiteit"), ["input_text", "sensor"]), E("request", t("Verzoek via helper"), ["input_number", "number"].slice(0, 1), t("+ en − veranderen deze helper in plaats van de thermostaat; een automatisering geeft het door")), E("graph", t("Grafiek op de achtergrond"), ["sensor"]), { k: "hide", label: t("Standen verbergen"), type: "modes" }, E("coolOff", t("Koelen verbergen als dit aan is"), ["input_boolean", "switch", "binary_sensor"])] },
  door: { label: t("Garagedeur"), sub: t("openen, stoppen en sluiten, met lamp en slot"), icon: "mdi:garage-variant", draw: door, fields: () => [E("entity", t("Deur"), ["cover"]), NAME(), E("light", t("Lamp"), ["light", "switch"]), E("lock", t("Slot"), ["lock"]), ASK()] },
  graph: { label: t("Grafiek"), icon: "mdi:chart-line", draw: graph, fields: () => [E("entity", t("Entiteit"), ["sensor"]), NAME(), ICON(), DEC(), { k: "hours", label: t("Uren"), type: "num", min: 1, max: 168, ph: "24" }, ...TAP()] },
  number: { label: t("Getal met + en −"), icon: "mdi:plus-minus-variant", draw: number, fields: () => [E("entity", t("Entiteit"), ["input_number", "number"]), NAME(), ICON(), DEC()] },
  list: { label: t("Lijst"), sub: t("metingen onder elkaar, zoals batterijen"), icon: "mdi:format-list-bulleted", draw: list, fields: () => [{ k: "name", label: t("Titel"), type: "text" }, { k: "list", label: t("Entiteiten"), type: "ents" }, RULES()] },
  image: { label: t("Camerabeeld"), sub: t("foto of GIF die ververst"), icon: "mdi:image-outline", draw: image, fields: () => [E("entity", t("Camera of afbeelding"), ["camera", "image"]), { k: "name", label: t("Naam"), type: "text" }, ...PIC(true), { k: "every", label: t("Verversen (seconden)"), type: "num", min: 2, max: 3600, ph: "10" }, ...TAP()] },
  stream: { label: t("Camerastream"), sub: t("live, met WebRTC Camera"), icon: "mdi:cctv", draw: stream, fields: () => [{ k: "stream", label: t("Streamnaam"), type: "text", ph: "front_door", sub: t("zoals de stream in go2rtc heet") }, E("entity", t("Of een camera"), ["camera"]), ...PIC(false), { k: "plain", label: t("Zonder knoppen"), type: "check" }, { k: "rtc", label: t("Voorkeur voor RTC"), type: "check" }] },
  alerts: { label: t("Weerwaarschuwingen"), sub: t("de hele tekst van elke waarschuwing (NWS Alerts)"), icon: "mdi:alert-outline", draw: alerts, fields: () => [E("entity", t("Entiteit"), ["sensor"])] },
  onair: { label: t("Weerradio: nu op zender"), icon: "mdi:radio-tower", draw: onAir, fields: () => [E("entity", t("Code van de waarschuwing"), ["input_text", "sensor"]), E("nameEntity", t("Naam uit entiteit"), ["input_text", "sensor"])] },
  audio: { label: t("Geluid"), sub: t("een stream met alleen geluid, zolang de pagina open is"), icon: "mdi:volume-high", draw: audio, fields: () => [{ k: "stream", label: t("Streamnaam"), type: "text", ph: "weather_radio" }, { k: "name", label: t("Naam"), type: "text" }, E("mute", t("Gedempt volgens"), ["binary_sensor", "input_boolean", "switch"], t("aan = gedempt")), E("toggle", t("Knop schakelt"), ["input_boolean", "switch"])] },
  card: { label: t("Kaart van HaCasa"), sub: t("elke kaart die ook op een kamer past"), icon: "mdi:card-outline", draw: card, fields: () => [{ k: "key", label: t("Kaart"), type: "card" }] },
});
export const FULL = 0;   // span 0 = the whole width of the column
export const spanOf = (b, n) => { const s = b.span ?? (b.type === "tile" ? b.look === "row" ? FULL : 1 : FULL); return !s || s > n ? n : s; };
export const blockName = (p, b) => { const T = TYPES()[b.type], s = st(p, b.entity); return b.name || s?.attributes.friendly_name || b.stream || T?.label || b.type; };
export function drawBlock(p, b, key) { const T = TYPES()[b.type]; if (!T) return nothing; try { return T.draw(p, b, key); } catch (e) { console.warn("[hacasa-nova] block failed", b.type, e); return html`<div class="bk bnone">${t("Dit blok kan niet worden getoond")}</div>`; } }

const LIT = `--hc-ink-rgb:29,29,31;--hc-ink-inverse-rgb:255,255,255;--icof:brightness(0);${INK}`;
export const blockStyles = `
  .bk{position:relative;box-sizing:border-box;width:100%;min-width:0;overflow:hidden;border-radius:var(--hc-radius-2xl);background:var(--card);border:1px solid var(--line);box-shadow:var(--hc-highlight);color:var(--hc-ink);backdrop-filter:blur(var(--hc-blur)) saturate(1.2);-webkit-backdrop-filter:blur(var(--hc-blur)) saturate(1.2);-webkit-tap-highlight-color:transparent}
  :host(.classic) .bk{background:var(--k-surf,var(--k-card));border-color:transparent;box-shadow:var(--k-shs);backdrop-filter:var(--k-bf,none);-webkit-backdrop-filter:var(--k-bf,none)}
  :host(.perf) .bk{backdrop-filter:none;-webkit-backdrop-filter:none}
  .bk small{font-weight:600;color:var(--hc-ink-3)}
  .bk button{border:0;background:var(--hc-fill-3);color:var(--hc-ink);font:inherit;cursor:pointer;display:grid;place-items:center;-webkit-tap-highlight-color:transparent;transition:background .15s}
  .bk button:active{background:var(--hc-fill-6)} .bk button:disabled{opacity:.3;cursor:default}
  .bi{display:inline-grid;place-items:center;--mdc-icon-size:26px} .bi img.ico{width:26px;height:26px}
  .bnone{display:flex;align-items:center;justify-content:center;gap:10px;padding:18px;text-align:center;font-size:13px;font-weight:500;color:var(--hc-ink-3)}
  /* tile: icon, name and state from top to bottom, square */
  .bt{aspect-ratio:1;display:grid;grid-template-rows:max-content 1fr max-content max-content;justify-items:start;padding:11px 12px;cursor:pointer;transition:background .2s}
  .bt:active{background:var(--hc-fill-6)}
  .bt .bi{margin:-1px 0 0 -2px}
  .bt .bn{grid-row:2;align-self:end;font-size:14px;font-weight:600;line-height:1.2;color:var(--hc-ink-2);overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
  .bt .b2{grid-row:3;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;font-weight:600;color:var(--hc-open)} .bt .b2 em{font-style:normal} .bt .b2 small{color:inherit}
  .bt .bv{grid-row:4;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px;font-size:18px;font-weight:700;letter-spacing:-.4px} .bt .bv small{font-size:.75em;letter-spacing:0}
  .bt.off .bv{color:var(--hc-ink-3)} .bt.off .bi{opacity:.65}
  .bt.on{background:rgb(255 255 255 / .92);${LIT}}   /* literal: a tile that is on is bright, whatever the page behind it */
  .bt.on.lamp .bi{color:color-mix(in srgb,var(--hc-warn) 88%,black)}   /* literal: the lamp's yellow, readable on white */
  .bt.al{background:var(--al);border-color:transparent;${LIT}} .bt.al .bv small,.bt.al .bn,.bt.al .b2{color:inherit}
  .bt.row{aspect-ratio:auto;min-height:56px;grid-template:"i n v" max-content / max-content minmax(0,1fr) max-content;align-items:center;column-gap:12px;padding:12px 16px}
  .bt.row>*{grid-row:1;margin:0} .bt.row .bn{align-self:center;color:var(--hc-ink)} .bt.row .bv{font-size:16px} .bt.row .b2{display:none}
  /* wind */
  .bwind{display:flex;align-items:center;gap:14px;min-height:70px;padding:10px 16px;cursor:pointer}
  .bwind .wd,.bwind .ws{font-size:28px;font-weight:700;letter-spacing:-1px;line-height:1;white-space:nowrap} .bwind .ws small{font-size:14px;letter-spacing:0}
  .bwind .wg{margin-left:auto;display:grid;justify-items:center;gap:5px;font-weight:700;font-size:18px} .bwind .wg>small{font-size:10.5px;letter-spacing:1.2px;text-transform:uppercase}
  .bwind .wg span{display:flex;align-items:center;gap:9px} .bwind .wg i{font-style:normal;padding:1px 7px;border-radius:var(--hc-radius-sm);background:var(--hc-ink);color:var(--hc-ink-inverse)}
  /* clock and weather stand on the page itself */
  .bclock,.bwx{color:var(--hc-ink)} .bclock b{display:block;font-size:64px;font-weight:500;letter-spacing:-3px;line-height:1;white-space:nowrap} .bclock span{display:block;margin-top:12px;font-size:21px;font-weight:500;color:var(--hc-ink-2)}
  .bclock.end{text-align:right} .bclock.mid{text-align:center}
  .bwx{cursor:pointer} .bwx .wt{display:flex;align-items:center;gap:14px} .bwx .wt b{font-size:64px;font-weight:500;letter-spacing:-3px;line-height:1} .bwx sup{font-size:.5em;vertical-align:.7em;line-height:0} .bwx .wc{margin-top:12px;font-size:21px;font-weight:500;line-height:1.25;color:var(--hc-ink-2)}
  /* forecast */
  .bdays{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));padding:12px 6px;cursor:pointer} .bdays>div{display:grid;justify-items:center;align-content:start;gap:5px;font-weight:600} .bdays>div+div{border-left:1px solid var(--hc-line-soft)}
  .bdays em{font-style:normal;font-size:12.5px;color:var(--hc-ink-2)} .bdays b{font-size:17px} .bdays span{font-size:14px;color:var(--hc-ink-3)}
  .bk .pp{font-size:12px;font-weight:600;color:var(--hc-open)} .bk .pp.dry{color:var(--hc-ink-4)}
  .bhours{padding:14px 10px 10px;cursor:pointer} .bhours .hl{height:46px;padding:0 calc(50% / var(--n));opacity:.75} .bhours .hl svg{display:block;width:100%;height:100%}
  .bhours .hg{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr))} .bhours .hg>div{display:grid;justify-items:center;gap:5px;font-weight:600} .bhours .nd{box-shadow:-1px 0 0 var(--hc-line)}
  .bhours em{font-style:normal;height:16px;font-size:12px;color:var(--hc-ink-2)} .bhours b{font-size:16px} .bhours .rb{width:60%;height:34px;display:flex;align-items:flex-end;border-radius:4px;background:var(--hc-fill-1);overflow:hidden} .bhours .rb i{width:100%;background:var(--hc-open)}   /* literal radius below the token scale */
  .bhours .sp{font-size:12px;color:var(--hc-ink-2)} .bhours .hg small{font-size:11.5px} .bhours .hu{margin-top:8px;text-align:right;font-size:11.5px;font-weight:500;color:var(--hc-ink-3)}
  .barb{width:26px;height:26px;fill:none;stroke:var(--hc-ink);stroke-width:1.6;stroke-linecap:round} .barb .fl{fill:var(--hc-ink)}
  /* thermostat */
  .bclim{display:flex;align-items:stretch;gap:12px;height:100%;min-height:230px;padding:24px}
  .bclim .cg{position:absolute;left:0;right:0;bottom:0;height:55%;opacity:.4;pointer-events:none} .bclim .cg svg{display:block;width:100%;height:100%}
  .bclim .ct{position:relative;flex:1;min-width:0;display:flex;flex-direction:column} .bclim .cn{font-size:88px;font-weight:700;letter-spacing:-5px;line-height:.95}
  .bclim.heating .cn{color:var(--hc-heat)} .bclim.cooling .cn{color:var(--hc-mode-cool)} .bclim.wait .cn{color:var(--hc-warn);animation:bwait 3s ease-in-out infinite}
  @keyframes bwait{0%,100%{opacity:.12}25%,75%{opacity:1}} @media (prefers-reduced-motion:reduce){.bclim.wait .cn{animation:none}}
  .bclim .cl{margin-top:auto;font-size:19px;font-weight:600} .bclim .cs{display:flex;gap:16px;margin:6px 0 0 -4px;font-size:21px;font-weight:600;color:var(--hc-ink-2)} .bclim .cs span{display:inline-flex;align-items:center;gap:3px;--mdc-icon-size:21px}
  .bclim .cm,.bclim .cu{position:relative;flex:none;width:62px;display:flex;flex-direction:column;justify-content:space-between;border-radius:999px;background:rgba(var(--hc-shade-rgb),.28);padding:5px} .bclim .cu{background:var(--hc-fill-6)}
  .bclim .cm button,.bclim .cu button{width:52px;height:52px;border-radius:50%;background:none;color:var(--hc-ink-3);--mdc-icon-size:26px} .bclim .cu button{height:76px;border-radius:999px;color:var(--hc-ink);--mdc-icon-size:34px} .bclim :is(.cm,.cu) button:active{background:var(--hc-fill-6)}
  .bclim .cm button.on{color:var(--hc-ink);background:var(--hc-fill-5)} .bclim .cm button.on.heat{color:var(--hc-heat)} .bclim .cm button.on.cool{color:var(--hc-mode-cool)}
  /* garage door */
  .bdoor{display:grid;justify-items:center;gap:6px;padding:26px 24px} .bdoor .dn{font-size:22px;font-weight:600} .bdoor .ds{font-size:15px;font-weight:600;color:var(--hc-ink-3)} .bdoor .di{--mdc-icon-size:150px;margin:6px 0 12px;color:var(--hc-alert)} .bdoor.shut .di{color:var(--hc-ok)} .bdoor.un .di{color:var(--hc-ink-4)} .bdoor.busy .di{animation:bwait 2s ease-in-out infinite}
  .bdoor .dc,.bdoor .dx{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:8px;width:100%} .bdoor .dx{margin-top:4px} .bdoor button{height:62px;border-radius:var(--hc-radius-xl);--mdc-icon-size:28px} .bdoor .dx button.on{background:rgb(255 255 255 / .92);${LIT}}   /* literal: on is bright, as the tiles */
  /* graph, number, list, heading */
  .bgraph{display:grid;grid-template:"i n v" max-content "g g g" 1fr / max-content minmax(0,1fr) max-content;align-items:center;gap:10px;padding:13px 15px;cursor:pointer} .bgraph .bn,.bnum .bn{font-size:14px;font-weight:600;line-height:1.2;min-width:0} .bgraph .bv{font-size:20px;font-weight:700} .bgraph .bv small{font-size:.65em} .bgraph .gg{grid-area:g;height:54px} .bgraph .gg svg{display:block;width:100%;height:100%}
  .bnum{display:flex;align-items:center;gap:12px;min-height:64px;padding:8px 8px 8px 16px} .bnum .bn{flex:1} .bnum .nc{display:flex;align-items:center;gap:6px} .bnum .nc b{min-width:58px;text-align:center;font-size:18px} .bnum button{width:48px;height:48px;border-radius:var(--hc-radius-xl);--mdc-icon-size:22px}
  .blist{padding:6px 16px} .blist h4{margin:10px 0 6px;font-size:15px;font-weight:700} .blist>div{display:flex;align-items:center;gap:12px;min-height:46px;font-size:15px;font-weight:500;cursor:pointer;--mdc-icon-size:22px} .blist>div+div{border-top:1px solid var(--hc-line-soft)} .blist>div span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap} .blist>div img.ico{width:22px;height:22px}
  .bhead{margin:10px 2px 2px;font-size:20px;font-weight:600;letter-spacing:-.3px;color:var(--hc-ink)}
  /* pictures: the whole picture on the screen, narrower when it would be too tall */
  .bpic{position:relative;overflow:hidden;width:100%;height:auto;margin:0 auto;border-radius:var(--hc-radius-2xl);background:rgba(var(--hc-shade-rgb),.3);cursor:pointer;color:var(--hc-ink)} .bpic.max{max-width:calc((var(--bh,100vh) - 12px) * var(--ar))} .bpic .bnone{position:absolute;inset:0;--mdc-icon-size:22px}
  .bpic hcn-cam-rtc{position:absolute;inset:0;display:block;height:100%} .bpic .pn{position:absolute;left:12px;bottom:10px;padding:3px 10px;border-radius:999px;background:rgba(var(--hc-pane-rgb),.6);font-size:13px;font-weight:600;color:white}   /* literal: on a picture */
  /* alerts */
  .balerts{display:grid;gap:14px;color:var(--hc-ink)} .balerts h3{margin:0;font-size:28px;font-weight:700;letter-spacing:-.5px} .balerts article{padding:22px 24px;border-left:6px solid var(--sv,var(--hc-line-on))} .balerts article.x{--sv:var(--hc-alert)} .balerts article.s{--sv:var(--hc-heat)} .balerts article.m{--sv:var(--hc-warn)} .balerts article.l{--sv:var(--hc-open)}
  .balerts h4{margin:0 0 4px;font-size:23px;font-weight:700} .balerts p{margin:12px 0 0;font-size:18px;line-height:1.45;white-space:pre-line;overflow-wrap:anywhere}
  .bair{display:grid;grid-template-columns:max-content 1fr;column-gap:22px;align-items:center;padding:22px 28px;border-radius:var(--hc-radius-2xl);color:white;background:#b71c1c;animation:bair 1.4s steps(1) infinite;--mdc-icon-size:58px}   /* literal: an alert on the air is red in every theme */
  .bair ha-icon{grid-row:1/3} .bair b{font-size:30px;font-weight:700;text-transform:uppercase;line-height:1.1} .bair span{font-size:16px;font-weight:500}
  @keyframes bair{50%{background:#5a0000}}   /* literal: the dark side of the flash */
  @media (prefers-reduced-motion:reduce){.bair{animation:none}}
  .baudio button{display:flex;align-items:center;gap:14px;width:100%;min-height:64px;padding:10px 18px;background:none;text-align:left;font-size:15px;font-weight:600;--mdc-icon-size:28px} .baudio small{display:block;font-size:13px;font-weight:500} .baudio.on ha-icon{color:var(--hc-ok)}
  .bcard .card{--u:1px;--card-w:100%;width:100%;height:200px;animation:none}
`;
