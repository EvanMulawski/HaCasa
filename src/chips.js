// The user's own chips in the top bar (config.topbar.chips): an entity as a button next to the clock, on every page. A
// switch-like entity toggles with a tap and is filled while it is on; anything else shows its state and opens Home
// Assistant's dialog. topbar.js puts them in the bar (part "chips" of its order), the editor sits under its options.
import { html, nothing } from "lit";
import { classMap } from "lit/directives/class-map.js";
import { t } from "./i18n.js";
import { domain, isDown, isOn } from "./util.js";
import { anyIco, condHiddenBy, deviceHidden, guardSwitch, pressDir } from "./cards.js";
import { defaultActionService } from "./action-card.js";
import { toggleMode } from "./extras3.js";
import { DOM_ICON } from "./search.js";
import { PILL_COLORS, lightBg } from "./pills.js";
import { condFields } from "./settings.js";
import { iconInput } from "./iconpicker.js";
import { swatches } from "./themes.js";
import { options, entityIds } from "./lists.js";
import { dragRows } from "./drag.js";

/** tapping these switches them; the ones in ASKED only when the chip says so (a cover or a player is easily set off by accident) */
const TOGGLES = new Set(["light", "switch", "input_boolean", "fan", "automation", "humidifier", "siren", "group"]), ASKED = new Set(["cover", "media_player", "valve", "remote", "climate"]);
const RUNS = new Set(["scene", "script", "button", "input_button"]);
const HEX6 = /^#[0-9a-f]{6}$/i;
const tplKey = x => "chip:" + x.id;
export const chipList = c => (c?.chips || []).filter(Boolean);
/** render_template subscriptions for the chips' conditions (panel.subscribeTemplates) */
export const chipTemplates = config => chipList(config.topbar).filter(x => x.tplVisible).map(x => ({ id: tplKey(x), visible: x.tplVisible }));

const dom = x => domain(x.entity || "");
/** what a tap can do for this chip, its default first */
const tapsOf = x => TOGGLES.has(dom(x)) ? ["toggle", "more", "nav", "none"] : RUNS.has(dom(x)) ? ["run", "more", "nav", "none"] : ASKED.has(dom(x)) ? ["more", "toggle", "nav", "none"] : ["more", "nav", "none"];
const tapOf = x => tapsOf(x).includes(x.tap) ? x.tap : tapsOf(x)[0];
/** name for something you switch or run, the state for something you read */
const showDef = x => TOGGLES.has(dom(x)) || RUNS.has(dom(x)) ? "name" : "state";
const chipName = (p, x) => x.name || p.hass.states[x.entity]?.attributes.friendly_name || x.entity || t("Nieuwe chip");
const chipIcon = (p, x) => x.icon || p.hass.states[x.entity]?.attributes.icon || DOM_ICON[dom(x)] || (RUNS.has(dom(x)) ? "mdi:gesture-tap-button" : "mdi:information-outline");

function run(p, x) {
  const id = x.entity, more = () => p.moreInfo(id), tap = tapOf(x);
  if (tap === "none") return;
  if (tap === "nav") return x.path ? p.goPath(x.path) : undefined;
  if (tap === "more" || isDown({ id, state: p.hass.states[id] })) return more();
  const go = tap === "run" ? () => { const [d, s] = defaultActionService(id).split("."); return p.call(d, s, { entity_id: id }); } : () => toggleMode(p, { entity: id });
  return (guardSwitch(p, [id], chipName(p, x), go) || more)();   // "measure only" and "confirm first" of the entity's card count here too
}

/** the chips to show now: the ones whose entity exists, on this kind of device, with their condition met */
export const chipsNow = p => chipList(p.config.topbar).filter(x => !x.hidden && p.hass.states[x.entity] && !deviceHidden(x) && !condHiddenBy(p, x, tplKey(x)));

/** the chips as pills of the bar; in edit mode a tap opens the top bar's options, and a + adds the first one */
export function chipPills(p, editing, cfg) {
  const out = chipsNow(p).map(x => {
    const s = p.hass.states[x.entity], show = x.show || showDef(x), down = isDown({ id: x.entity, state: s }), on = !down && isOn(s), tap = tapOf(x), name = chipName(p, x);
    const state = down ? t("Onbereikbaar") : String(p.hass.formatEntityState?.(s) ?? s.state), tint = HEX6.test(x.color || "");
    return html`<button class=${classMap({ npill: true, pill: true, chip: true, on, down, tint, tdark: tint && lightBg(x.color), still: tap === "none" && !editing })} data-chip=${x.id} style=${tint ? `--pc:${x.color}` : ""} title=${RUNS.has(dom(x)) ? name : `${name}: ${state}`} aria-label=${RUNS.has(dom(x)) ? name : `${name}: ${state}`} aria-pressed=${tap === "toggle" ? String(on) : nothing}
      ${pressDir(p, { tap: () => editing ? cfg() : run(p, x), hold: () => editing ? cfg() : p.moreInfo(x.entity) })}>${anyIco(chipIcon(p, x))}${show === "icon" ? nothing : html`<span class=${show === "name" ? "ct nm" : "ct"}>${show === "name" ? name : state}</span>`}</button>`;
  });
  return html`${out}${editing ? html`<button class="npill pill chip" title=${t("Chip toevoegen")} aria-label=${t("Chip toevoegen")} @click=${ev => { ev.stopPropagation(); cfg(); }}><ha-icon icon="mdi:plus"></ha-icon></button>` : nothing}`;
}

/* ---------- editor: the list under the top bar's options, in the settings and in the edit-mode popup ---------- */
const condSummary = x => x.visEntity ? `${x.visEntity} ${x.visOp === "ne" ? "≠" : x.visOp === "gt" ? ">" : x.visOp === "lt" ? "<" : "="} ${x.visValue ?? ""}` : x.tplVisible ? t("voorwaarde (Jinja)") : "";
const TAP_NAMES = () => ({ toggle: t("schakelen"), run: t("uitvoeren"), more: t("Home Assistant-dialoog"), nav: t("naar pagina"), none: t("niets") });

/** tbc: the top bar's settings (a draft), setTb: sets one of them; head: with a title line of its own. Which chip is open is kept on the panel (p._chipEd) */
export function chipEditor(p, tbc, setTb, head = true) {
  const list = chipList(tbc), set = next => setTb("chips", next.length ? next : undefined);
  const patch = (id, ch) => set(list.map(x => x.id === id ? Object.fromEntries(Object.entries({ ...x, ...ch }).filter(([, v]) => v !== undefined)) : x));
  const open = (id, vis) => { p._chipEd = id ? { id, vis } : null; p.requestUpdate(); };
  const add = () => { const id = "c" + Date.now().toString(36); p._chipEd = { id }; set([...list, { id }]); };
  const order = (keys, drag) => { p._chipDrag = drag; set(keys.map(k => list.find(x => x.id === k)).filter(Boolean)); };
  const row = (lbl, ctrl, sub) => html`<div class="f"><span>${lbl}${sub ? html`<small>${sub}</small>` : nothing}</span>${ctrl}</div>`;
  const inp = (x, k, ph, ls) => html`<input type="text" list=${ls || nothing} .value=${x[k] || ""} placeholder=${ph} @change=${e => patch(x.id, { [k]: e.target.value.trim() || undefined })}>`;
  /** choices of which the first is the default (stored as nothing) */
  const seg = (x, k, cur, opts) => html`<div class="seg">${opts.map(([v, l], i) => html`<button class=${cur === v ? "on" : ""} @click=${() => patch(x.id, { [k]: i ? v : undefined })}>${l}${i ? nothing : html`<sup>${t("std")}</sup>`}</button>`)}</div>`;
  const sub = x => [x.name || !p.hass.states[x.entity] ? x.entity || t("kies een entiteit") : TAP_NAMES()[tapOf(x)], x.entity && !p.hass.states[x.entity] && t("niet gevonden in Home Assistant"),
    x.showOn === "phone" && t("alleen op telefoon"), x.showOn === "desktop" && t("alleen op tablet en computer"), condSummary(x) && t("als {c}", { c: condSummary(x) })].filter(Boolean).join(" · ");
  const editor = x => { const def = showDef(x), shows = [["name", t("Naam")], ["state", t("Staat")], ["icon", t("Alleen icoon")]].sort((a, b) => (b[0] === def) - (a[0] === def)), names = TAP_NAMES();
    return html`<li class="ped"><div class="form">
      ${row(t("Entiteit"), inp(x, "entity", "input_boolean.tts", "hcn-chip-entities"), t("wat de chip toont en schakelt"))}
      ${row(t("Naam"), inp(x, "name", p.hass.states[x.entity]?.attributes.friendly_name || ""), t("leeg = de naam uit Home Assistant"))}
      ${row(t("Icoon"), iconInput(p, x.icon, v => patch(x.id, { icon: v }), chipIcon(p, { ...x, icon: undefined })), t("leeg = het standaardicoon"))}
      ${row(t("Tekst"), seg(x, "show", x.show || def, shows), t("op een telefoon toont een chip met een naam alleen het icoon, op een kleine tablet ook vanaf drie chips"))}
      ${row(t("Tikken"), seg(x, "tap", tapOf(x), tapsOf(x).map(k => [k, names[k]])), t("vasthouden opent altijd de Home Assistant-dialoog"))}
      ${tapOf(x) === "nav" ? row(t("Pagina"), inp(x, "path", "/hacasa/keuken"), t("een pad in Home Assistant, bv. /hacasa/keuken of /config")) : nothing}
      ${row(t("Kleur"), swatches(x.color, PILL_COLORS, t("standaard"), c => patch(x.id, { color: c || undefined }), t("Kleur")), t("getint als de chip uit is, gevuld als hij aan is"))}
      ${row(t("Tonen op"), seg(x, "showOn", x.showOn || "all", [["all", t("overal")], ["phone", t("telefoon")], ["desktop", t("tablet en computer")]]))}
      <div class="sh" style="margin-top:12px">${t("Zichtbaar")}</div>
      ${condFields(x, ch => patch(x.id, ch), p._chipEd.vis || (x.tplVisible ? "tpl" : "simple"), (v, ch) => { p._chipEd = { id: x.id, vis: v }; patch(x.id, ch); }, row, t("leeg = altijd zichtbaar"), "hcn-chip-entities")}
      <div class="modes n2" style="margin-top:10px"><button class="on" @click=${() => open(null)}>${t("Klaar")}</button><button @click=${() => { p._chipEd = null; set(list.filter(y => y.id !== x.id)); }}>${t("Verwijderen")}</button></div>
    </div></li>`; };
  return html`
    ${head ? html`<div class="prow" style="margin-top:18px"><span>${t("Eigen chips")}</span><b>${list.length ? t("sleep om te ordenen · tik om te wijzigen") : t("een schakelaar of meting naast de klok, op elke pagina")}</b></div>` : nothing}
    <ul class="plist" data-drag>${list.map(x => { const isOpen = p._chipEd?.id === x.id, toggle = () => open(isOpen ? null : x.id);
      return html`<li data-k=${x.id} class=${classMap({ off: !!x.hidden, drag: p._chipDrag === x.id, open: isOpen })}>
        <span class="grip" @pointerdown=${ev => dragRows(ev, x.id, keys => order(keys, x.id), keys => order(keys, null))}><ha-icon icon="mdi:drag"></ha-icon></span>
        <div class="pt" style=${HEX6.test(x.color || "") ? `--pc:${x.color}` : ""} @click=${toggle}>${anyIco(chipIcon(p, x))}<div>${chipName(p, x)}<small>${sub(x)}</small></div></div>
        <span class="btns"><button title=${x.hidden ? t("Tonen") : t("Verbergen")} @click=${() => patch(x.id, { hidden: x.hidden ? undefined : true })}><ha-icon icon=${x.hidden ? "mdi:eye-off-outline" : "mdi:eye-outline"}></ha-icon></button>
          <button title=${t("Bewerken")} @click=${toggle}><ha-icon icon="mdi:pencil-outline"></ha-icon></button></span>
      </li>${isOpen ? editor(x) : nothing}`; })}</ul>
    <button class="addbtn" @click=${add}>+ ${t("Chip toevoegen")}</button>
    <datalist id="hcn-chip-entities">${options(entityIds(p.hass))}</datalist>`;
}

export const chipStyles = `
  .nav .chip{flex:none;white-space:nowrap;-webkit-tap-highlight-color:transparent;transition:background .2s}
  .nav .chip .ct{max-width:170px;overflow:hidden;text-overflow:ellipsis}
  .nav .npills .chip.chip.on{background:var(--hc-accent);color:var(--hc-on-accent);border-color:transparent}   /* the doubled class: over the glass of light mode and themes */
  .nav .chip.down{opacity:.5}
  .nav .chip.still{cursor:default}
  .nav .npills .chip.chip.tint{background:color-mix(in srgb,var(--pc) 22%,transparent);border-color:color-mix(in srgb,var(--pc) 55%,transparent)}
  .nav .npills .chip.chip.tint ha-icon{color:var(--pc)}
  .nav .npills .chip.chip.tint.on{background:var(--pc);border-color:var(--pc);color:#fff;--hc-ink-rgb:255,255,255}   /* literal: text on the user's own chip colour, light or dark by contrast */
  .nav .npills .chip.chip.tint.on.tdark{color:#1d1d1f;--hc-ink-rgb:29,29,31}   /* literal: dark text on a light chip colour */
  .nav .npills .chip.chip.tint.on ha-icon{color:inherit}
  @media (max-width:1200px){ .nav.manychips .chip .ct.nm{display:none} }   /* a small tablet: the rooms need the space more than the names */
  @media (max-width:900px){
    .nav .chip{padding:0 12px}
    .nav .chip .ct{font-size:13px;max-width:90px}
    .nav .chip .ct.nm{display:none}
    /* many chips: the home mark stays, the pills scroll sideways in the rest of the bar */
    .nav.chipped{grid-template-columns:minmax(46px,1fr) minmax(0,max-content)}
    .nav.chipped.topnav{grid-template-columns:minmax(46px,1fr) minmax(0,max-content) max-content max-content}
    .nav.chipped .npills{min-width:0;overflow-x:auto;scrollbar-width:none}
    .nav.chipped .npills::-webkit-scrollbar{display:none}
    .nav.chipped .npills>*{flex:none}
  }
`;
