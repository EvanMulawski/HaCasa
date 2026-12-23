// <hcn-cam-rtc>: a camera played by the WebRTC Camera integration (github.com/AlexxIT/WebRTC), the card setting "WebRTC".
// The integration brings its own player, <webrtc-camera>, which picks WebRTC, MSE, HLS or MJPEG itself, reconnects, and
// stops while the tab is hidden or the camera is scrolled out of view. This element loads that player, sets it up and
// passes hass on. Without `controls` (on a card) it fills its box and leaves every tap to the card.
// The camera is an `entity`, or a `stream`: the name of a stream in go2rtc, without an entity (stream-card.js).
// The player starts MSE and WebRTC together and keeps the one with the most tracks: MSE, when only that has sound (AAC).
// With `prefer` (card setting "preferRtc") WebRTC wins as soon as it has a picture; MSE stays the fallback.
// Events: rtc-playing (there is a moving picture), rtc-idle (it went away again), rtc-failed (the player can't be loaded).
const PLAYER = "webrtc-camera", FILE = "/webrtc/webrtc-camera.js";
const FILL = "ha-card{background:none;border:0;border-radius:0;box-shadow:none}.player{background:none}.header{display:none}video{object-fit:cover}";
const BOX = "ha-card{background:none;border:0;border-radius:inherit;box-shadow:none}";

export const webrtcInstalled = hass => !!hass?.config?.components?.includes("webrtc");

let loading = null;
/** the integration's player. Dashboards load it as a resource with a version in its address; the same address is used here,
 *  so the browser keeps it as one module and the player is never defined twice */
function loadPlayer(hass) {
  if (customElements.get(PLAYER)) return Promise.resolve();
  return loading ||= (async () => {
    const list = await hass.callWS({ type: "lovelace/resources" }).catch(() => null);
    const url = (Array.isArray(list) && list.find(r => r.url?.split("?")[0] === FILE)?.url) || FILE;
    await import(new URL(hass.hassUrl ? hass.hassUrl(url) : url, location.href).href);
    if (!customElements.get(PLAYER)) throw new Error("webrtc-camera is not defined");
  })().catch(e => { loading = null; throw e; });
}

export class CamRtc extends HTMLElement {
  controls = false;
  set hass(h) { this._hass = h; if (this._cam) this._cam.hass = h; else this._make(); }
  get hass() { return this._hass; }
  set entity(id) { if (id === this._entity) return; this._entity = id; this._again(); }
  get entity() { return this._entity; }
  set stream(name) { if (name === this._stream) return; this._stream = name; this._again(); }
  get stream() { return this._stream; }
  set prefer(v) { if (!!v === this.prefer) return; this._prefer = !!v; this._again(); }
  get prefer() { return !!this._prefer; }
  connectedCallback() { this._make(); }   // moved or shown again: the player inside picks its stream up by itself

  _again() { if (this._cam) { this._cam.remove(); this._cam = null; this._say("rtc-idle"); } this._make(); }
  _say(type) { this.dispatchEvent(new CustomEvent(type)); }
  async _make() {
    if (this._cam || this._busy || this._bad || !this._hass || !(this._entity || this._stream) || !this.isConnected) return;
    this._busy = true;
    try { await loadPlayer(this._hass); } catch (e) { this._bad = true; console.warn("[hacasa-nova] WebRTC Camera did not load", e); this._say("rtc-failed"); return; } finally { this._busy = false; }
    if (!this.isConnected || this._cam) return;
    const cam = this._cam = document.createElement(PLAYER), own = this.controls;
    cam.setConfig({ ...(this._stream ? { url: this._stream } : { entity: this._entity }), muted: true, intersection: .2, style: own ? BOX : FILL, ...(own ? {} : { digital_ptz: false }) });
    if (this.prefer) { const pick = cam.onpcvideo; cam.onpcvideo = v => { if (v.srcObject?.getVideoTracks().length) cam.mseCodecs = ""; pick.call(cam, v); }; }   // no MSE codecs to compare with: WebRTC wins
    cam.hass = this._hass; cam.style.cssText = "display:block;height:100%";
    (this.shadowRoot || this.attachShadow({ mode: "open" })).append(cam);   // builds its <video>. In a shadow root: a copy of the card or popup, made for a transition, must not start a player of its own
    if (!own) cam.video.controls = false;
    cam.video.addEventListener("playing", () => { if (cam === this._cam) this._say("rtc-playing"); });
    cam.video.addEventListener("emptied", () => { if (cam === this._cam) this._say("rtc-idle"); });
  }
}
if (!customElements.get("hcn-cam-rtc")) customElements.define("hcn-cam-rtc", CamRtc);
