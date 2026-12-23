// A weather alert that is on the air right now (NOAA Weather Radio): while the chosen entity is on, one fixed line takes
// over the bar at the bottom of every page; the loop with the weather warnings and motion (banner.js) waits until the
// broadcast is over. It flashes red and white, whatever the alert is. The entities are the settings' choice (home.liveAlert: { active, name, code, until }).
import { html, nothing } from "lit";
import { classMap } from "lit/directives/class-map.js";
import { t } from "./i18n.js";
import { unavailable } from "./util.js";
import { warningBars, untilText } from "./weather-info.js";

const ON = new Set(["on", "true", "yes", "active", "1"]);
/** the alert on the air: { name, code, until, tap }, or null */
export function liveAlert(p) {
  const c = p.config?.home?.liveAlert, on = c?.active && p.hass?.states[c.active];
  if (!on || !ON.has(String(on.state).toLowerCase())) return null;
  // without an entity of its own a value comes from the attributes of the first one, if it has them
  const val = (k, attr) => { const s = c[k] && p.hass.states[c[k]]; return String((c[k] ? s && !unavailable(s) && s.state !== "unknown" ? s.state : "" : on.attributes?.[attr]) ?? "").trim(); };
  const code = val("code", "event_code").toUpperCase(), name = val("name", "event_name"), end = new Date(val("until", "expires_utc"));
  const same = name && warningBars(p).find(x => x.name.toLowerCase() === name.toLowerCase());   // the same alert from the weather service: its text
  return { name: name || code || t("Waarschuwing"), code: name ? code : "", until: end > Date.now() ? untilText(end) : "",
    tap: same?.tap || (() => p.moreInfo(c.active)) };
}

export function liveBanner(p, x) {
  if (!x) return nothing;
  return html`<div class=${classMap({ banner: true, live: true, show: true, nobnav: p.config.phoneNav === "top" })} role="alert">
    <button class="lv" @click=${x.tap}>
      <span class="on"><i></i>NOAA All-Hazards Bulletin</span>
      <span class="ev"><b>${x.name}</b>${x.code ? html`<em>${x.code}</em>` : nothing}</span>
      <span class="un">${x.until ? t("tot {t}", { t: x.until }) : nothing}</span>
    </button></div>`;
}

export const liveAlertStyles = `
  .banner.live{padding:0;z-index:43}
  .banner .lv{all:unset;box-sizing:border-box;flex:1;min-width:0;display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:20px;padding:15px 24px;cursor:pointer;background:#d32f2f;color:#fff;animation:lvIn .5s var(--ease),lvFlash 1s infinite}   /* literal: alarm red with white, the same whatever the theme */
  .banner .lv:focus-visible{outline:2px solid currentColor;outline-offset:-4px}
  .banner .lv span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .banner .lv .on{text-align:left}
  .banner .lv .on i{display:inline-block;width:9px;height:9px;margin:0 10px 0 2px;border-radius:50%;background:currentColor}
  .banner .lv .ev{padding:3px 0}
  .banner .lv .ev b{font-size:14px}
  .banner .lv .ev em{font-style:normal;margin-left:12px;padding:1px 6px 1px 8px;border:1px solid currentColor;border-radius:var(--hc-radius-sm,6px)}
  .banner .lv .un{text-align:right}
  /* what is at the bottom of the settings and of edit mode (Save, Done) stays above it */
  :host(.onair) .studio{bottom:52px}
  :host(.onair) .ebar{bottom:52px}
  @media (max-width:900px){
    .banner.live{height:auto;width:max-content;padding:0;overflow:hidden;border-radius:var(--r-sm)}
    .banner .lv{grid-template-columns:auto auto;justify-content:center;gap:1px 6px;padding:6px 14px 7px;animation-name:fadeIn,lvFlash}
    .banner .lv .ev{grid-column:1/-1;grid-row:1;padding:1px 0;text-align:center}
    .banner .lv .ev em{margin-left:8px;padding:0 5px;font-size:11px}
    .banner .lv .un:empty{display:none}
    .banner .lv .on i{width:7px;height:7px;margin:0 7px 1px 0}
    :host(.onair) :is(.strip,.page){padding-bottom:calc(160px + var(--sb))}
    :host(.onair.np) :is(.strip,.page){padding-bottom:calc(234px + var(--sb))}
    :host(.onair) .studio{bottom:calc(66px + var(--sb))}
    .studio~.banner.live,:host(.np) .studio~.banner.live{bottom:calc(8px + var(--sb))}
  }
  @keyframes lvIn{from{transform:translateY(100%)}}
  /* once a second, well under the three a second that can set off a seizure */
  @keyframes lvFlash{0%,49.9%{background:#d32f2f;color:#fff}50%,100%{background:#fff;color:#d32f2f}}   /* literal: the two sides of the flash */
  @media (prefers-reduced-motion:reduce){.banner .lv{animation:none}}
`;
