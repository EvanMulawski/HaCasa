const LEVELS = { yellow: [1, "#ffeb3b"], orange: [2, "#ff9800"], red: [3, "#f44336"] };   // literal: official warning level colours
const NWS_LEVELS = { Extreme: [4, "#9c27b0"], Severe: [3, "#d32f2f"], Moderate: [2, "#ff9800"], Minor: [1, "#ffeb3b"], Unknown: [0, "#546e7a"] };   // literal: one colour per severity of the National Weather Service
const available = source => source && !["unknown", "unavailable"].includes(source.state);
const native = entry => entry?.platform === "nl_weather" && entry.translation_key === "weather_alert";
/** the "Alerts" sensor of the nws_alerts integration; its other sensor is the time of the last update */
export const nwsSource = (state, entry) => Array.isArray(state?.attributes?.Alerts) || (entry?.platform === "nws_alerts" && !!state && state.attributes?.device_class !== "timestamp");

export function warningSource(states, entities = {}, preferred, weather) {
  const candidates = Object.values(entities).filter(entry => native(entry) && states[entry.entity_id] && !entry.disabled_by);
  if (preferred) return preferred;
  const device = entities[weather]?.device_id;
  candidates.sort((left, right) => Number(right.device_id === device && !!device) - Number(left.device_id === device && !!device) || left.entity_id.localeCompare(right.entity_id));
  if (candidates.length) return candidates[0].entity_id;
  const dwd = Object.values(entities).find(entry => entry.platform === "dwd_weather_warnings" && entry.translation_key === "current_warning_level" && states[entry.entity_id]);
  if (dwd) return dwd.entity_id;
  const nws = Object.keys(states).sort().find(id => id.startsWith("sensor.") && nwsSource(states[id], entities[id]));
  return nws || Object.keys(states).sort().find(id => id.startsWith("sensor.") && states[id].attributes?.warning_count != null && !/vorwarn|advance|prewarn/.test(id)) || null;
}

function timestamp(value) {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day, hour, minute, second] = match.slice(1).map(Number);
  if (month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate() || hour > 23 || minute > 59 || second > 59) return null;
  const result = new Date(value);
  return Number.isFinite(result.getTime()) ? result : null;
}

/** the text of an alert comes with a line break every 70 characters: only the breaks between paragraphs stay */
const unwrap = text => String(text || "").replace(/([^\n])\n(?=[^\n*-])/g, "$1 ").trim();
function nwsData(alerts, now) {
  const warnings = [];
  let invalid = false;
  for (const alert of alerts) {
    if (typeof alert?.Event !== "string" || !alert.Event) { invalid = true; continue; }
    // "Ends" is when the weather is over, "Expires" when this message is; the integration keeps an alert until the later of the two
    const ends = timestamp(alert.Ends), expires = timestamp(alert.Expires), last = Math.max(ends?.getTime() ?? 0, expires?.getTime() ?? 0);
    if (last && last <= now) continue;
    const [level, color] = Object.hasOwn(NWS_LEVELS, alert.Severity) ? NWS_LEVELS[alert.Severity] : NWS_LEVELS.Unknown;
    warnings.push({ name: alert.Event, level, color, start: timestamp(alert.Onset), end: ends || expires, headline: alert.Headline || "", text: [alert.Description, alert.Instruction].map(unwrap).filter(Boolean).join("\n\n") });
  }
  warnings.sort((left, right) => right.level - left.level || (left.start?.getTime() ?? 0) - (right.start?.getTime() ?? 0));
  return { status: invalid ? "invalid" : "ok", warnings };
}

export function warningData(source, now = Date.now(), language = "en") {
  if (!available(source)) return { status: "unavailable", warnings: [] };
  const attributes = source.attributes || {};
  if (Array.isArray(attributes.Alerts)) return nwsData(attributes.Alerts, now);
  if (!Object.hasOwn(attributes, "alerts")) {
    const count = Number(attributes.warning_count);
    if (!Number.isInteger(count) || count < 0 || count > 100 || attributes.warning_count == null) return { status: "invalid", warnings: [] };
    const warnings = [];
    let invalid = false;
    for (let index = 1; index <= count; index++) {
      const name = attributes[`warning_${index}_name`];
      if (typeof name !== "string" || !name) { invalid = true; continue; }
      const end = timestamp(attributes[`warning_${index}_end`]);
      if (end && end.getTime() <= now) continue;
      warnings.push({ name: name.charAt(0) + name.slice(1).toLowerCase(), level: Number(attributes[`warning_${index}_level`]) || 1, color: attributes[`warning_${index}_color`] || "#ffeb3b", start: timestamp(attributes[`warning_${index}_start`]), end, headline: attributes[`warning_${index}_headline`] || "", text: attributes[`warning_${index}_description`] || "" });   // literal: official warning level colours
    }
    return { status: invalid ? "invalid" : "ok", warnings: warnings.sort((left, right) => right.level - left.level) };
  }
  if (!Array.isArray(attributes.alerts)) return { status: "invalid", warnings: [] };
  const labels = language.startsWith("nl") ? { yellow: "geel", orange: "oranje", red: "rood" } : { yellow: "yellow", orange: "orange", red: "red" };
  const warnings = [];
  let invalid = attributes.alert_count != null && attributes.alert_count !== attributes.alerts.length;
  for (const alert of attributes.alerts) {
    const code = typeof alert?.code === "string" ? alert.code.toLowerCase() : "";
    const severity = Object.hasOwn(LEVELS, code) ? LEVELS[code] : null, start = timestamp(alert?.onset), end = timestamp(alert?.expires);
    if (!severity || !start || !end || start >= end || [alert.headline, alert.description, alert.details].some(value => value != null && typeof value !== "string")) { invalid = true; continue; }
    if (end.getTime() <= now) continue;
    const headline = alert.headline || alert.description || `Code ${labels[code]}`;
    warnings.push({ name: headline.startsWith(`Code ${labels[code]}`) ? headline : `Code ${labels[code]}: ${headline}`, level: severity[0], color: severity[1], start, end, headline, text: [...new Set([alert.description, alert.details].filter(Boolean))].join("\n\n") });
  }
  warnings.sort((left, right) => right.level - left.level || left.start - right.start);
  return { status: invalid ? "invalid" : "ok", warnings };
}
