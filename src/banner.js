// The bar at the bottom of the home page and the rooms (on a phone a pill above the navigation): motion, and the active
// weather warnings (weather-info.js), one after the other in the colour of their severity. With both, motion takes its turn.
// nextTickerLine (panel.js) moves the "show" class every 4 s without a render; live() compares with what is really on
// screen, so a list that gets shorter never leaves the bar empty.
import { html, nothing } from "lit";
import { classMap } from "lit/directives/class-map.js";
import { live } from "lit/directives/live.js";
import { icon } from "./util.js";
import { lightBg } from "./pills.js";
import { warningBars } from "./weather-info.js";
import { liveAlert } from "./live-alert.js";

/** motion: is there any now, text: the line about it, tap: where a tap on it goes (null = nowhere) */
export function bottomBanner(p, { editing, motion, text, tap = null }) {
  if (!p.preview && liveAlert(p)) return nothing;   // on the air now: that line has the bar (live-alert.js)
  const alerts = warningBars(p), open = !editing && !p.searchOpen, nobnav = p.config.phoneNav === "top";
  const body = html`<img class="ico" src=${icon("motion")} alt=""><span>${text}</span>`;
  if (!alerts.length) return html`<div class=${classMap({ banner: true, go: !!tap, nobnav, show: motion && open })} role=${tap ? "button" : nothing} @click=${() => tap?.()}>${body}</div>`;
  const now = p.tick % (alerts.length + (motion ? 1 : 0)), cls = (i, more = "") => live(`al${more}${i === now ? " show" : ""}`);
  return html`<div class=${classMap({ banner: true, alerts: true, nobnav, show: open })}>
    ${alerts.map((x, i) => html`<button class=${cls(i, lightBg(x.color) ? " dark" : "")} style=${`--ac:${x.color}`} @click=${x.tap}><ha-icon icon="mdi:alert-outline"></ha-icon><span><b>${x.name}</b>${x.text ? html`<i class="dt"></i><em>${x.text}</em>` : nothing}</span></button>`)}
    ${motion ? html`<div class=${cls(alerts.length, tap ? " mot go" : " mot")} role=${tap ? "button" : nothing} @click=${() => tap?.()}>${body}</div>` : nothing}
  </div>`;
}
