// When did an entity really get its current state? Home Assistant sets last_changed again whenever a state is set, so after a
// restart (or a device that drops off for a moment) every card says "since <the restart>". changedAt() walks back through the
// recorder history, past unavailable / unknown and past repeats of the same state, to the moment the state really began.
// Changes seen happening while the panel is open need no history; the rest is fetched once per last_changed, in batches.
import { unavailable } from "./util.js";

const LOOKBACK = 10 * 86400000;                 // the recorder's default keep_days: older history is usually gone anyway
const GROUP = 3600000;                          // entities whose last_changed lie within an hour share one history call (a restart: all of them)
const known = new Map();                        // entity_id -> { lc, at }: for the state with this last_changed, the real moment (null while loading)
const queue = new Set();
let host = null, timer = 0;

/** the panel passes every new hass here; a plain change from one real state to another is its own answer */
export function trackChanges(panel, old, hass) {
  host = panel;
  const a = old?.states, b = hass?.states;
  if (!a || !b || a === b) return;
  for (const id in b) {
    const was = a[id], now = b[id];
    if (was && was !== now && was.last_changed !== now.last_changed && was.state !== now.state && !unavailable(was) && !unavailable(now)) known.set(id, { lc: now.last_changed, at: now.last_changed });
  }
}

/** the ISO time the entity's current state began, ignoring unavailable / unknown in between. While an entity is unavailable
 *  itself this is simply when it went unavailable */
export function changedAt(s) {
  const lc = s?.last_changed;
  if (!lc || unavailable(s) || !s.entity_id) return lc;
  const k = known.get(s.entity_id);
  if (k && k.lc === lc) return k.at || lc;
  if (!host?.hass?.callWS) return lc;
  known.set(s.entity_id, { lc, at: null });
  queue.add(s.entity_id);
  if (!timer) timer = setTimeout(flush, 50);
  return lc;
}

function flush() {
  timer = 0;
  const hass = host?.hass, items = [...queue].map(id => ({ id, s: hass?.states[id] })).filter(x => x.s && known.get(x.id)?.lc === x.s.last_changed);
  queue.clear();
  if (!items.length) return;
  items.sort((a, b) => Date.parse(a.s.last_changed) - Date.parse(b.s.last_changed));
  let group = [];
  for (const x of items) {
    if (group.length && Date.parse(x.s.last_changed) - Date.parse(group[0].s.last_changed) > GROUP) { load(hass, group); group = []; }
    group.push(x);
  }
  load(hass, group);
}

async function load(hass, group) {
  const first = Date.parse(group[0].s.last_changed), last = Date.parse(group[group.length - 1].s.last_changed);
  let r = null;
  try {
    r = await hass.callWS({ type: "history/history_during_period", start_time: new Date(first - LOOKBACK).toISOString(), end_time: new Date(last + 1000).toISOString(),
      entity_ids: group.map(x => x.id), minimal_response: true, no_attributes: true, significant_changes_only: false });
  } catch (e) { console.warn("[hacasa-nova] history for last changed failed", e); }
  for (const { id, s } of group) {
    const k = known.get(id);
    if (k?.lc !== s.last_changed) continue;                    // changed again meanwhile: that state gets its own lookup
    k.at = realStart(r?.[id], s) || s.last_changed;
  }
  host?.requestUpdate?.();
}

/** walk back from the current state: repeats of it and unavailable / unknown are part of it, any other state ends it */
function realStart(rows, s) {
  if (!Array.isArray(rows) || !rows.length) return null;
  const lc = Date.parse(s.last_changed);
  let at = lc;
  for (let i = rows.length - 1; i >= 0; i--) {
    const x = rows[i], ts = (x.lc ?? x.lu) * 1000;
    if (!Number.isFinite(ts) || ts > lc + 1000) continue;
    if (x.s === s.state) at = Math.min(at, ts);
    else if (x.s !== "unavailable" && x.s !== "unknown") break;
  }
  return at < lc - 1000 ? new Date(at).toISOString() : null;
}
