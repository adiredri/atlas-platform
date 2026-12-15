/** Window events that let any part of the site open the accessibility panel or the shortcut sheet without importing them. */
export const openPrefsEvent = 'atlas:open-prefs';
export const openShortcutsEvent = 'atlas:open-shortcuts';
export const openPrefs = () => window.dispatchEvent(new Event(openPrefsEvent));
export const openShortcuts = () => window.dispatchEvent(new Event(openShortcutsEvent));
