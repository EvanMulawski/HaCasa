// Editing switched off for some people (Settings → Back-up en info → Bewerken uitschakelen, admins only): their dashboard
// works as always, but nothing on it can be changed. No settings, no edit mode, no card or page settings, no ⋯ menu.
// The list (noEdit: user ids) is a house setting (profiles.js), so it lives in Home Assistant's system store that only an
// admin can write; it needs Home Assistant 2025.12 or later, before that every person's settings are their own.

/** is editing switched off for the person signed in? */
export const locked = p => { const id = p?.hass?.user?.id, list = p?.config?.noEdit; return !!id && Array.isArray(list) && list.includes(id); };
/** popups that change the dashboard rather than use it */
const EDIT_POPUPS = new Set(["page", "pilledit", "sensorPageSettings", "cardcfg", "tpl", "add", "actionCard", "hidden", "topbar", "defaults", "block", "blockadd", "boardcol", "cpage"]);
/** may this popup open for someone whose editing is switched off? */
export const editPopup = pop => !!pop && (EDIT_POPUPS.has(pop.type) || !!pop.menu || !!pop.form || !!pop.manage || !!pop.adding);
