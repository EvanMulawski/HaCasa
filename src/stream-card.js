// Camera stream card: a camera without an entity, played straight from go2rtc by its stream name through the WebRTC Camera
// integration (camrtc.js). Each card has a key of its own, "stream:<id>"; its settings are cards[key]: stream (the name in
// go2rtc), name, icon, hideName, hideSub, preferRtc.
import { html, nothing } from "lit";
import { classMap } from "lit/directives/class-map.js";
import { t } from "./i18n.js";
import { cardCfg, pressDir, uico } from "./cards.js";
import { webrtcInstalled } from "./camrtc.js";

export const isStream = key => !!key?.startsWith?.("stream:");
export const newStreamKey = () => "stream:" + Date.now().toString(36);
export const streamLabel = (p, key) => { const c = cardCfg(p, key); return c.name || c.stream || t("Camerastream"); };

/** the players that have a moving picture, by stream (p._streams), or "failed" when the player can't be loaded. Per player: one that
 *  went with the page you left only stops seconds later, while another already plays the same stream */
const streamOn = (p, stream) => { const x = p._streams?.get(stream); return x === "failed" ? x : x?.size ? "on" : null; };
const failed = (p, stream) => { (p._streams ||= new Map()).set(stream, "failed"); p.requestUpdate(); };
const heard = (p, stream, el, on) => {
  const m = p._streams ||= new Map(), was = streamOn(p, stream); let set = m.get(stream); if (!(set instanceof Set)) m.set(stream, set = new Set());
  if (on) set.add(el); else set.delete(el);
  if (streamOn(p, stream) !== was) p.requestUpdate();
};

export function streamCard(p, key) {
  const c = cardCfg(p, key), stream = c.stream, ok = webrtcInstalled(p.hass), st = stream && ok ? streamOn(p, stream) : null;
  const sub = !stream ? t("Geen streamnaam") : !ok ? t("WebRTC Camera niet gevonden") : st === "on" ? t("Live") : st === "failed" ? t("Geen beeld beschikbaar") : t("Verbinden…");
  return html`<div class=${classMap({ card: true, cam: true, noname: !!c.hideName, nosub: !!c.hideSub })} ${pressDir(p, { tap: () => p.openPopup({ type: "stream", key }) })}>
    ${stream && ok ? html`<hcn-cam-rtc .stream=${stream} .prefer=${c.preferRtc} .hass=${p.hass} @rtc-playing=${e => heard(p, stream, e.currentTarget, true)} @rtc-idle=${e => heard(p, stream, e.currentTarget, false)} @rtc-failed=${() => failed(p, stream)}></hcn-cam-rtc>` : nothing}
    <div class="n">${streamLabel(p, key)}</div>
    <div class="s">${sub}</div>
    ${st === "on" ? nothing : html`<div class="i">${uico(c.icon, "mdi:cctv", "camera")}</div>`}
  </div>`;
}

/** the "prefer RTC" setting, also for a camera card that plays over WebRTC */
export const preferRow = (draft, upd, row) => row(t("Voorkeur voor RTC"), html`<input type="checkbox" .checked=${!!draft.preferRtc} @change=${e => upd({ preferRtc: e.target.checked || undefined })}>`, t("gebruikt RTC zodra dat beeld geeft, ook als alleen MSE geluid heeft; lukt RTC niet, dan blijft MSE"));

/** the card's own settings, drawn inside the card settings form */
export function streamFields(p, draft, upd, row) {
  return html`${row(t("Streamnaam"), html`<input type="text" .value=${draft.stream || ""} placeholder="front_door" autocapitalize="off" autocorrect="off" spellcheck="false" @change=${e => upd({ stream: e.target.value.trim() || undefined })}>`,
      webrtcInstalled(p.hass) ? t("zoals de stream in go2rtc heet; een camera-entiteit is niet nodig") : t("werkt met de integratie WebRTC Camera; die is niet gevonden in Home Assistant"))}
    ${preferRow(draft, upd, row)}
    ${row(t("Tonen"), html`<div class="chips">${[["hideName", t("Naam")], ["hideSub", t("Ondertitel")]].map(([k, l]) => html`<button class=${draft[k] ? "" : "on"} @click=${() => upd({ [k]: draft[k] ? undefined : true })}>${l}</button>`)}</div>`)}`;
}

/** the popup: the same stream, large and with the player's controls */
export function streamView(p, key) {
  const { stream, preferRtc } = cardCfg(p, key), ok = webrtcInstalled(p.hass);
  if (!stream || !ok || streamOn(p, stream) === "failed") return html`<div class="sub">${!stream ? t("Geen streamnaam") : !ok ? t("WebRTC Camera niet gevonden") : t("Geen beeld beschikbaar")}</div>`;
  return html`<hcn-cam-rtc class="stream" .controls=${true} .stream=${stream} .prefer=${preferRtc} .hass=${p.hass} @rtc-failed=${() => failed(p, stream)}></hcn-cam-rtc>`;
}
