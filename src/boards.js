// Pages with columns. A page of your own (config.customPages: [{ id, name, icon, path, nav }]) is always one; the start page
// and a room become one with pages[key].board.on. The blocks in the columns are in blocks.js.
//   pages[key].board = { on, cols: [{ id, w, n, blocks: [{ id, type, span, … }] }] }
//   w: a share of the width (1, 1.5 …) or a fixed width ("440px"); n: how many tiles fit side by side in the column
// To the panel a page of your own is a room without devices (pageRoom), so its title, background, pills and edit mode are a room's.
import { html, nothing } from "lit";
import { classMap } from "lit/directives/class-map.js";
import { repeat } from "lit/directives/repeat.js";
import { t } from "./i18n.js";
import { slug, labelClick, greeting } from "./util.js";
import { TYPES, drawBlock, spanOf, blockName, canToggle, COLORS } from "./blocks.js";
import { condHiddenBy, anyIco, homeCards } from "./cards.js";
import { field, text, check, condFields } from "./settings.js";
import { iconInput } from "./iconpicker.js";
import { options, entityIds } from "./lists.js";
import { emptyEnts } from "./model.js";
import { PAGES } from "./pages.js";
import { locked } from "./lock.js";

const uid = k => k + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

/* ---------- pages of your own ---------- */
export const customPages = c => (Array.isArray(c?.customPages) ? c.customPages : []).filter(x => x?.id);
export const pageDef = (p, key) => customPages(p.config).find(x => x.id === key) || null;
export const pageAt = (p, path) => customPages(p.config).find(x => x.path === path || x.id === path) || null;
export function pageRoom(p, key) {
  const x = pageDef(p, key); if (!x) return null;
  return { id: x.id, name: p.config.pages?.[x.id]?.title || x.name || t("Pagina"), slug: x.path || x.id, icon: x.icon, page: true, floor: null, pic: "", ents: emptyEnts(), temp: null, hum: null, headerSensors: [], motion: null, motionOn: false, lights: [], lightsOn: 0, active: 0 };
}
/** a room or a page of your own by its key (null for the start page) */
export const anyRoom = (p, key) => p.rooms?.find(r => r.id === key) || pageRoom(p, key);
export const pageTitle = (p, key) => key === "home" ? t("Startpagina") : anyRoom(p, key)?.name || key;
/** the pages in the top bar or under More */
export const navPages = (p, nav) => customPages(p.config).filter(x => (x.nav || "bar") === nav).map(x => pageRoom(p, x.id));

/* ---------- the board of a page ---------- */
const col = (n = 3) => ({ id: uid("c"), n, blocks: [] });
const START = { cols: [{ id: "c1", n: 3, blocks: [] }, { id: "c2", n: 3, blocks: [] }] };
/** the columns of a page, or null when the page shows its cards in a row */
export function boardOf(p, key) {
  const b = p.config.pages?.[key]?.board, own = !!pageDef(p, key);
  if (!own && !b?.on) return null;
  return b?.cols?.length ? b : { ...START, ...(own ? {} : { on: true }) };
}
export const boardOn = (p, key) => p.savePage(key, { ...p.pageCfg(key), board: { ...(p.pageCfg(key).board || START), on: true } });
export const boardOff = (p, key) => p.savePage(key, { ...p.pageCfg(key), board: { ...p.pageCfg(key).board, on: undefined } });
const save = (p, key, cols) => p.savePage(key, { ...p.pageCfg(key), board: { ...boardOf(p, key), cols } });
/** Jinja conditions of blocks, for the panel's template subscriptions */
export const blockTemplates = c => Object.values(c.pages || {}).flatMap(pc => (pc?.board?.cols || []).flatMap(x => x.blocks || [])).filter(b => b.tplVisible).map(b => ({ id: "block:" + b.id, visible: b.tplVisible }));
const gone = (p, b) => condHiddenBy(p, b, "block:" + b.id) || (b.hideUn && b.entity && (s => !s || s.state === "unavailable")(p.hass.states[b.entity]));
const width = w => /^\d+(\.\d+)?px$/.test(w || "") ? `minmax(0,${w})` : `minmax(0,${Math.max(.1, parseFloat(w) || 1)}fr)`;

export function renderBoard(p, key, title, h = null) {
  const board = boardOf(p, key), editing = p.editing(key), pc = p.pageCfg(key), drag = p._bdrag?.key === key ? p._bdrag : null, cols = drag?.cols || board.cols;
  const pills = p.renderPills(h, key), head = !pc.noHead;
  return html`<section class=${classMap({ board: true, editing })}>
    ${head || pills !== nothing ? html`<header class="bhdr">${head ? html`<h1>${title}</h1>` : nothing}${pills}</header>` : nothing}
    ${editing ? html`<div class="btools"><button @click=${() => save(p, key, [...board.cols, col()])}><ha-icon icon="mdi:table-column-plus-after"></ha-icon>${t("Kolom toevoegen")}</button>${p.preview ? nothing : html`<button @click=${() => p.openPopup({ type: "page", key })}><ha-icon icon="mdi:cog-outline"></ha-icon>${t("Pagina instellen")}</button><button class="on" @click=${() => p.stopEdit()}>${t("Klaar")}</button>`}</div>` : nothing}
    <div class="bcols" style=${`--cols:${cols.map(c => width(c.w)).join(" ")}`}>${repeat(cols, c => c.id, (c, i) => {
      const n = Math.max(1, +c.n || 3), list = (c.blocks || []).filter(b => editing || !gone(p, b));
      return html`<div class="bcol" data-col=${c.id} style=${`--n:${n}`}>${repeat(list, b => b.id, b => {
        const body = drawBlock(p, b, key), size = `--sp:${spanOf(b, n)};${b.h ? `height:${+b.h}px` : ""}`;
        if (!editing) return body === nothing ? nothing : html`<div class=${b.h ? "blk hh" : "blk"} style=${size}>${body}</div>`;
        const open = () => p.openPopup({ type: "block", key, col: c.id, id: b.id });
        return html`<div class=${classMap({ blk: true, hh: !!b.h, ecard: true, bed: true, hid: gone(p, b), lift: drag?.id === b.id })} data-id=${b.id} style=${size}>${body}
          <button class="shield" title=${blockName(p, b)} aria-label=${t("{n} bewerken", { n: blockName(p, b) })} @click=${open}></button>
          <span class="bgrip" title=${t("Sleep om te verplaatsen")} @pointerdown=${ev => dragBlock(p, ev, key, b.id)}><ha-icon icon="mdi:drag"></ha-icon></span></div>`; })}
        ${editing ? html`<div class="btools"><button @click=${() => p.openPopup({ type: "blockadd", key, col: c.id })}><ha-icon icon="mdi:plus"></ha-icon>${t("Blok")}</button><button title=${t("Kolom instellen")} aria-label=${t("Kolom instellen")} @click=${() => p.openPopup({ type: "boardcol", key, col: c.id })}><ha-icon icon="mdi:tune-vertical"></ha-icon>${t("Kolom {n}", { n: i + 1 })}</button></div>` : nothing}</div>`; })}</div>
  </section>`;
}

/* ---------- moving a block ---------- */
const without = (cols, id) => cols.map(c => ({ ...c, blocks: (c.blocks || []).filter(b => b.id !== id) }));
const find = (cols, id) => { for (const c of cols) { const b = (c.blocks || []).find(x => x.id === id); if (b) return b; } return null; };
/** drag by the grip, within a column or to another one: the block takes its new place while the finger moves */
function dragBlock(p, ev, key, id) {
  ev.preventDefault(); ev.stopPropagation();
  const start = boardOf(p, key).cols, b = find(start, id); let cols = start; if (!b) return;
  const move = e => {
    const under = p.renderRoot.elementsFromPoint(e.clientX, e.clientY), over = under.map(x => x.closest?.(".bed")).find(Boolean), c = under.map(x => x.closest?.(".bcol")).find(Boolean);
    if (!c || over?.dataset.id === id) return;
    const rest = without(cols, id), into = rest.find(x => x.id === c.dataset.col); if (!into) return;
    let at = into.blocks.length;
    if (over) { const r = over.getBoundingClientRect(), row = r.width < c.getBoundingClientRect().width * .8; at = into.blocks.findIndex(x => x.id === over.dataset.id) + ((row ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2) ? 1 : 0); }
    into.blocks.splice(at, 0, b);
    if (JSON.stringify(rest) === JSON.stringify(cols)) return;
    cols = rest; p._bdrag = { key, id, cols }; p.requestUpdate();
  };
  const end = async e => {
    removeEventListener("pointermove", move); removeEventListener("pointerup", end); removeEventListener("pointercancel", end);
    if (e.type === "pointerup" && cols !== start) await save(p, key, cols);
    p._bdrag = null; p.requestUpdate();
  };
  p._bdrag = { key, id, cols }; p.requestUpdate();
  addEventListener("pointermove", move); addEventListener("pointerup", end); addEventListener("pointercancel", end);
}
/** one place earlier or later; past the end of a column it goes to the next one */
function nudge(cols, id, dir) {
  const ci = cols.findIndex(c => c.blocks?.some(b => b.id === id)), at = cols[ci].blocks.findIndex(b => b.id === id), b = cols[ci].blocks[at], out = without(cols, id), to = at + dir;
  if (to >= 0 && to <= out[ci].blocks.length) out[ci].blocks.splice(to, 0, b);
  else if (out[ci + dir]) out[ci + dir].blocks.splice(dir > 0 ? 0 : out[ci + dir].blocks.length, 0, b); else return null;
  return out;
}

/* ---------- popups ---------- */
const close = html`<span class="hb"><button data-close title=${t("Sluiten")}><ha-icon icon="mdi:close" data-close></ha-icon></button></span>`;
const seg = (opts, cur, on) => html`<div class="seg">${opts.map(([v, l]) => html`<button class=${(cur ?? "") === v ? "on" : ""} @click=${() => on(v === "" ? undefined : v)}>${l}</button>`)}</div>`;
const fdiv = (label, control, sub) => html`<div class="f"><span>${label}${sub ? html`<small>${sub}</small>` : nothing}</span>${control}</div>`;
const numIn = (v, on, f = {}) => html`<input type="number" min=${f.min ?? nothing} max=${f.max ?? nothing} step=${f.step ?? 1} .value=${v ?? ""} placeholder=${f.ph || ""} @change=${e => { const x = e.target.value === "" ? undefined : +e.target.value; on(x === undefined || !Number.isFinite(x) ? undefined : Math.max(f.min ?? -1e9, Math.min(f.max ?? 1e9, x))); }}>`;
/** an entity by its id, with a list of the kinds that fit; the name it has shows under the label */
const entIn = (p, id, v, on, doms) => html`<input type="text" list=${id} .value=${v || ""} placeholder=${(doms?.[0] || "sensor") + ".x"} @change=${e => on(e.target.value.trim() || undefined)}><datalist id=${id}>${options(doms ? entityIds(p.hass).filter(x => doms.includes(x.split(".")[0])) : entityIds(p.hass))}</datalist>`;

function tapSelect(p, v, on, own) {
  const pages = [["home", t("Startpagina")], ...customPages(p.config).map(x => [x.id, x.name]), ...(p.rooms || []).map(r => [r.id, r.name]), ...Object.entries(PAGES).filter(([k]) => ["energie", "sensoren", "beveiliging"].includes(k)).map(([k, x]) => [k, t(x.label)])];
  const opt = (k, l) => html`<option value=${k} ?selected=${(v || "") === k}>${l}</option>`;
  return html`<select @change=${e => on(e.target.value || undefined)}>${opt("", t("standaard"))}${own ? opt("toggle", t("schakelen")) : nothing}${opt("popup", t("details"))}${opt("more", t("dialoog van Home Assistant"))}${opt("none", t("niets"))}<optgroup label=${t("Naar een pagina")}>${pages.map(([k, l]) => opt("page:" + k, l))}</optgroup></select>`;
}
const OPS = () => [["gt", ">"], ["ge", "≥"], ["lt", "<"], ["le", "≤"], ["eq", "="], ["ne", "≠"], ["diff", t("verschilt van")]];
const HUES = () => ({ yellow: t("geel"), red: t("rood"), green: t("groen"), blue: t("blauw") });
const rulesIn = (p, k, list = [], on) => { const put = (i, x) => on(list.map((r, j) => j === i ? { ...r, ...x } : r));
  return html`<div class="brules">${list.map((r, i) => html`<div><select @change=${e => put(i, { op: e.target.value })}>${OPS().map(([v, l]) => html`<option value=${v} ?selected=${(r.op || "gt") === v}>${l}</option>`)}</select>
    ${r.op === "diff" ? entIn(p, `hcn-r-${k}-${i}`, r.ref, v => put(i, { ref: v }), ["sensor", "input_number"]) : nothing}
    <input type="text" class="rv" .value=${r.value ?? ""} placeholder=${r.op === "diff" ? "≥ 5" : "70"} aria-label=${t("Waarde")} @change=${e => put(i, { value: e.target.value.trim() })}>
    <select @change=${e => put(i, { color: e.target.value })} aria-label=${t("Kleur")}>${Object.keys(COLORS).map(c => html`<option value=${c} ?selected=${(r.color || "yellow") === c}>${HUES()[c]}</option>`)}</select>
    <button title=${t("Verwijderen")} aria-label=${t("Verwijderen")} @click=${() => on(list.filter((_, j) => j !== i))}>×</button></div>`)}<button class="addline" @click=${() => on([...list, { op: "gt", value: "", color: "yellow" }])}>${t("+ regel")}</button></div>`; };
const entsIn = (p, list = [], on) => html`<div class="brules">${list.map((x, i) => { const put = y => on(list.map((r, j) => j === i ? { ...r, ...y } : r));
  return html`<div>${entIn(p, "hcn-l-" + i, x.entity, v => put({ entity: v }))}<input type="text" .value=${x.name || ""} placeholder=${t("Naam")} @change=${e => put({ name: e.target.value || undefined })}><button title=${t("Verwijderen")} aria-label=${t("Verwijderen")} @click=${() => on(list.filter((_, j) => j !== i))}>×</button></div>`; })}<button class="addline" @click=${() => on([...list, {}])}>${t("+ entiteit")}</button></div>`;
/** every card HaCasa has: the start page's, and those of each room */
function cardSelect(p, v, on) {
  const opt = c => html`<option value=${c.key} ?selected=${v === c.key}>${c.label}</option>`;
  return html`<select @change=${e => on(e.target.value || undefined)}><option value="">${t("kies")}</option><optgroup label=${t("Startpagina")}>${homeCards(p, p.home, true).map(opt)}</optgroup>${(p.rooms || []).map(r => html`<optgroup label=${r.name}>${p.roomCards(r, true).map(c => opt(c.key.includes(".") ? c : { ...c, key: `room:${r.id}:${c.key}` }))}</optgroup>`)}</select>`;
}
function control(p, f, d, upd) {
  const v = d[f.k], on = x => upd({ [f.k]: x }), L = (c, sub = f.sub) => field(f.label, c, sub);
  switch (f.type) {
    case "entity": return L(entIn(p, "hcn-b-" + f.k, v, on, f.doms), v ? p.hass.states[v]?.attributes.friendly_name || t("niet gevonden in Home Assistant") : f.sub);
    case "num": return L(numIn(v, on, f));
    case "check": return L(check(v, x => on(x || undefined)));
    case "pick": return fdiv(f.label, seg(f.opts, v, on), f.sub);
    case "icon": return L(iconInput(p, v, on));
    case "tap": return L(tapSelect(p, v, on, canToggle(d.entity)));
    case "rules": return fdiv(f.label, rulesIn(p, f.k, v, x => on(x.length ? x : undefined)), t("de eerste regel die klopt, geeft de kleur"));
    case "ents": return fdiv(f.label, entsIn(p, v, x => on(x.length ? x : undefined)));
    case "modes": return fdiv(f.label, html`<div class="chips">${(p.hass.states[d.entity]?.attributes.hvac_modes || ["heat", "cool", "off"]).map(m => html`<button class=${v?.includes(m) ? "on" : ""} @click=${() => { const l = v?.includes(m) ? v.filter(x => x !== m) : [...(v || []), m]; on(l.length ? l : undefined); }}>${({ heat: t("Verwarmen"), cool: t("Koelen"), off: t("Uit"), heat_cool: t("Verwarmen en koelen"), auto: t("Automatisch") })[m] || m}</button>`)}</div>`);
    case "card": return L(cardSelect(p, v, on));
    default: return L(text(v, x => on(x || undefined), f.ph));
  }
}
const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ""));

export function boardPopup(p, pop) {
  const { key } = pop;
  if (pop.type === "cpage") return pagePopup(p, pop);
  const board = boardOf(p, key), c = board?.cols.find(x => x.id === pop.col); if (!c) return nothing;
  if (pop.type === "blockadd") return html`<div class="popup wide"><h2>${t("Blok toevoegen")} ${close}</h2><div class="big">${pageTitle(p, key)}</div>
    <div class="bkinds">${Object.entries(TYPES()).map(([type, x]) => html`<button @click=${() => p.openPopup({ type: "block", key, col: c.id, draft: { id: uid("b"), type } })}><ha-icon icon=${x.icon}></ha-icon><span>${x.label}${x.sub ? html`<small>${x.sub}</small>` : nothing}</span></button>`)}</div></div>`;
  if (pop.type === "boardcol") return colPopup(p, pop, board, c);
  const saved = find(board.cols, pop.id), d = pop.draft || saved; if (!d) return nothing;
  const T = TYPES()[d.type], n = Math.max(1, +c.n || 3), upd = x => p.openPopup({ ...pop, draft: { ...d, ...x } }), mode = pop.vmode || (d.tplVisible ? "tpl" : "simple");
  const put = cols => save(p, key, cols), store = () => { const b = clean(d); return put(saved ? board.cols.map(x => ({ ...x, blocks: (x.blocks || []).map(y => y.id === b.id ? b : y) })) : board.cols.map(x => x.id === c.id ? { ...x, blocks: [...(x.blocks || []), b] } : x)); };
  const spans = [["", t("standaard")], ...Array.from({ length: n - 1 }, (_, i) => [i + 1, `${i + 1}/${n}`]), [0, t("hele kolom")]];
  const go = dir => { const cols = nudge(board.cols, saved.id, dir); if (cols) put(cols); };
  return html`<div class="popup wide bpop"><h2>${saved ? t("Blok instellen") : t("Blok toevoegen")} ${close}</h2><div class="big">${T?.label || d.type}</div>
    <div class="bprev" style=${`--n:${n}`}><div class=${d.h ? "blk hh" : "blk"} style=${`--sp:${spanOf(d, n)};${d.h ? `height:${+d.h}px` : ""}`}>${drawBlock(p, { ...d, id: "pv-" + d.id, stream: d.type === "stream" || d.type === "audio" ? undefined : d.stream }, key)}</div></div>
    <div class="form">${(T?.fields() || []).map(f => control(p, f, d, upd))}
      ${fdiv(t("Breedte"), seg(spans, d.span, v => upd({ span: v })))}
      ${field(t("Hoogte (pixels)"), numIn(d.h, v => upd({ h: v }), { min: 40, max: 1600, ph: t("automatisch") }))}
      ${T?.fields().some(f => f.k === "entity") ? field(t("Verbergen als onbereikbaar"), check(d.hideUn, v => upd({ hideUn: v || undefined }))) : nothing}
      ${condFields(d, upd, mode, (m, x) => p.openPopup({ ...pop, vmode: m, draft: { ...d, ...x } }), fdiv, t("leeg = altijd zichtbaar"), "hcn-b-entity")}</div>
    ${saved ? html`<div class="modes n4 bacts"><button @click=${() => go(-1)}>${t("Naar voren")}</button><button @click=${() => go(1)}>${t("Naar achteren")}</button><button @click=${() => put(board.cols.map(x => { const i = (x.blocks || []).findIndex(y => y.id === saved.id); return i < 0 ? x : { ...x, blocks: x.blocks.toSpliced(i + 1, 0, { ...clean(d), id: uid("b") }) }; }))}>${t("Dupliceren")}</button><button @click=${() => put(without(board.cols, saved.id))}>${t("Verwijderen")}</button></div>` : nothing}
    <div class="foot"><div class="modes n2"><button class="on" @click=${store}>${saved ? t("Opslaan") : t("Toevoegen")}</button><button data-close>${t("Annuleren")}</button></div></div></div>`;
}

function colPopup(p, pop, board, c) {
  const d = pop.draft || c, upd = x => p.openPopup({ ...pop, draft: { ...d, ...x } }), i = board.cols.indexOf(c), fixed = /px$/.test(d.w || ""), put = cols => save(p, pop.key, cols);
  const move = dir => { const cols = [...board.cols]; cols.splice(i, 1); cols.splice(i + dir, 0, c); put(cols); };
  return html`<div class="popup"><h2>${t("Kolom instellen")} ${close}</h2><div class="big">${t("Kolom {n}", { n: i + 1 })}</div>
    <div class="form">${field(t("Tegels naast elkaar"), numIn(d.n, v => upd({ n: v }), { min: 1, max: 12, ph: "3" }))}
      ${fdiv(t("Breedte"), seg([["", t("aandeel")], ["px", t("vast")]], fixed ? "px" : "", v => upd({ w: v ? "440px" : undefined })), t("een aandeel van het scherm, of altijd even breed"))}
      ${fixed ? field(t("Pixels"), numIn(parseFloat(d.w), v => upd({ w: (v || 440) + "px" }), { min: 60, max: 2000 })) : field(t("Aandeel"), numIn(d.w, v => upd({ w: v ? String(v) : undefined }), { min: .1, max: 20, step: .1, ph: "1" }), t("2 = twee keer zo breed als een kolom met 1"))}</div>
    <div class="modes n3 bacts"><button ?disabled=${!i} @click=${() => move(-1)}>${t("Naar links")}</button><button ?disabled=${i === board.cols.length - 1} @click=${() => move(1)}>${t("Naar rechts")}</button>
      <button ?disabled=${board.cols.length < 2} @click=${() => { if (!c.blocks?.length || confirm(t("Deze kolom met {n} blokken verwijderen?", { n: c.blocks.length }))) put(board.cols.filter(x => x !== c)); }}>${t("Verwijderen")}</button></div>
    <div class="foot"><div class="modes n2"><button class="on" @click=${() => put(board.cols.map(x => x === c ? { ...clean(d), blocks: c.blocks || [] } : x))}>${t("Opslaan")}</button><button data-close>${t("Annuleren")}</button></div></div></div>`;
}

/** make a page, or change its name, icon, address and place in the navigation */
function pagePopup(p, pop) {
  const all = customPages(p.config), cur = all.find(x => x.id === pop.id), d = pop.draft || cur || { nav: "bar" }, upd = x => p.openPopup({ ...pop, draft: { ...d, ...x } });
  const addr = slug(d.path || d.name || ""), taken = all.some(x => x.id !== pop.id && x.path === addr), i = all.indexOf(cur);
  const store = async () => {
    if (!d.name || !addr || taken) return;
    const x = clean({ ...d, id: cur?.id || uid("pg_"), path: addr, nav: d.nav === "bar" ? undefined : d.nav });
    await p.saveUser({ customPages: cur ? all.map(y => y.id === cur.id ? x : y) : [...all, x] }); p.popup = null;
    if (!cur && p.settings) p.openPopup({ type: "page", key: x.id });   // the new page beside its settings
  };
  const move = dir => { const l = [...all]; l.splice(i, 1); l.splice(i + dir, 0, cur); return p.saveUser({ customPages: l }); };
  const del = async () => {
    if (!confirm(t("De pagina {n} verwijderen, met alles wat erop staat?", { n: cur.name }))) return;
    const pages = { ...(p.userConfig?.pages || {}) }; delete pages[cur.id];
    if (p.pvPage === cur.id) p.pvPage = "home"; if (p._backKey === cur.id) p._backKey = "home"; if (p.spage?.key === cur.id) p.spage = null;
    await p.saveUser({ customPages: all.filter(x => x.id !== cur.id), pages }); p.popup = null;
  };
  return html`<div class="popup"><h2>${cur ? t("Pagina") : t("Nieuwe pagina")} ${close}</h2><div class="big">${d.name || t("Nieuwe pagina")}</div>
    <div class="form">${field(t("Naam"), text(d.name, v => upd({ name: v || undefined }), t("bv. Verwarming")))}${field(t("Icoon"), iconInput(p, d.icon, v => upd({ icon: v }), "mdi:view-dashboard-outline"))}
      ${field(t("Adres"), text(d.path, v => upd({ path: v ? slug(v) : undefined }), addr), taken ? t("dit adres is al in gebruik") : addr ? p.pagePath("page/" + addr) : t("volgt de naam"))}
      ${fdiv(t("Waar"), seg([["", t("in de bovenbalk")], ["more", t("onder Meer")], ["link", t("alleen via een link")]], d.nav === "bar" ? "" : d.nav, v => upd({ nav: v || "bar" })))}</div>
    ${cur ? html`<div class="modes n3 bacts"><button ?disabled=${i < 1} @click=${() => move(-1)}>${t("Naar links")}</button><button ?disabled=${i === all.length - 1} @click=${() => move(1)}>${t("Naar rechts")}</button><button @click=${del}>${t("Verwijderen")}</button></div>` : nothing}
    <div class="foot"><div class="modes n2"><button class="on" ?disabled=${!d.name || !addr || taken} @click=${store}>${t("Opslaan")}</button><button data-close>${t("Annuleren")}</button></div></div></div>`;
}
/** the list in Settings → Pages */
export const pageList = p => html`<ul class="rooms">${customPages(p.config).map(x => html`<li class="on"><span>${x.name}<small>${p.pagePath("page/" + x.path)}${x.nav === "more" ? " · " + t("onder Meer") : x.nav === "link" ? " · " + t("alleen via een link") : ""}</small></span>
  <button class="ib" title=${t("Naam en adres")} aria-label=${t("Naam en adres")} @click=${() => p.openPopup({ type: "cpage", id: x.id })}><ha-icon icon="mdi:pencil-outline"></ha-icon></button><button class="ib" title=${t("Instellingen")} aria-label=${t("Instellingen")} @click=${() => p.openPopup({ type: "page", key: x.id })}><ha-icon icon="mdi:cog-outline"></ha-icon></button></li>`)}</ul>
  <button class="addline" ?disabled=${locked(p)} @click=${() => p.openPopup({ type: "cpage" })}>${t("+ nieuwe pagina")}</button>`;

export const boardStyles = `
  .board{position:absolute;inset:calc(98px + var(--safe-area-inset-top, env(safe-area-inset-top, 0px))) 0 0;--bp:clamp(16px,2vw,32px);--bgap:10px;--bh:calc(100vh - 130px);overflow-y:auto;overflow-x:hidden;scrollbar-width:none;padding:6px var(--bp) 24px;box-sizing:border-box;animation:upT .4s var(--ease) both}
  @keyframes upT{from{opacity:0;transform:translateY(10px)}}
  :host(.board-on) .nav{top:calc(26px + var(--safe-area-inset-top, env(safe-area-inset-top, 0px)));left:clamp(16px,2vw,32px);right:clamp(16px,2vw,32px)}
  .bhdr{display:flex;flex-wrap:wrap;align-items:center;gap:10px 22px;margin:0 0 14px;color:var(--hc-ink)} .bhdr h1{margin:0;font-size:30px;font-weight:600;letter-spacing:-.8px} .bhdr .pills{margin:0}
  .bcols{display:grid;grid-template-columns:var(--cols);gap:22px;align-items:start}
  .bcol{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:var(--bgap);align-items:start;min-width:0}
  .blk{grid-column:span var(--sp);min-width:0;position:relative} .blk.hh>:first-child{height:100%}
  .bed{--cp:0px;min-height:44px} .bed>*:not(.shield,.bgrip){pointer-events:none} .bed .shield{width:100%;height:100%;padding:0;border:0;background:none;cursor:pointer;border-radius:var(--hc-radius-2xl);touch-action:auto} .bed .shield:hover{box-shadow:inset 0 0 0 2px var(--hc-line-on)}
  .bed.hid{opacity:.45} .bed.lift{opacity:.4} .bed .bgrip{position:absolute;top:4px;right:4px;z-index:3;width:32px;height:32px;display:grid;place-items:center;border-radius:50%;background:rgba(var(--hc-pane-2-rgb),.72);color:white;cursor:grab;touch-action:none;--mdc-icon-size:18px}   /* literal: on the dark grip */
  .btools{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:8px} .board>.btools{margin-bottom:12px}
  .btools button{display:inline-flex;align-items:center;gap:7px;height:38px;padding:0 14px 0 11px;border:1px dashed var(--hc-line-on);border-radius:999px;background:var(--hc-fill-3);color:var(--hc-ink);font:inherit;font-size:13px;font-weight:600;cursor:pointer;--mdc-icon-size:18px} .btools button.on{background:var(--hc-accent);color:var(--hc-on-accent);border-style:solid;padding:0 16px}
  .bkinds{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px} .bkinds button{display:flex;align-items:center;gap:12px;padding:12px 14px;border:1px solid var(--line);border-radius:var(--hc-radius-xl);background:var(--hc-fill-1);color:var(--hc-ink);font:inherit;font-size:14px;font-weight:600;text-align:left;cursor:pointer;--mdc-icon-size:24px} .bkinds button:hover{background:var(--hc-fill-4)} .bkinds ha-icon{flex:none} .bkinds small{display:block;margin-top:2px;font-size:12px;font-weight:500;color:var(--hc-ink-3)}
  .bprev{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:10px;max-width:440px;max-height:300px;overflow:hidden;margin:4px auto 14px;--bh:300px} .bprev>*{pointer-events:none}
  .bacts{margin-top:12px} .popup .modes.n4{grid-template-columns:repeat(4,minmax(0,1fr))}
  .brules{display:grid;gap:6px;min-width:0} .brules>div{display:flex;flex-wrap:wrap;gap:6px;align-items:center} .brules input{flex:1 1 120px;min-width:0} .brules .rv{flex:0 1 80px} .brules>div>button{width:32px;height:32px;border:0;border-radius:50%;background:var(--hc-fill-3);color:var(--hc-ink);font:inherit;cursor:pointer}
  @media (max-width:900px){
    .board{position:static;padding:calc(84px + var(--safe-area-inset-top, env(safe-area-inset-top, 0px))) var(--pad) 120px;overflow:visible} .bcols{grid-template-columns:minmax(0,1fr)} .bhdr h1{font-size:26px}
  }
`;
