/**
 * Appearance and accessibility preferences (spec #prefs).
 *
 * Every preference ends up as a `data-*` attribute on <html> (and `--fs-scale` for text size). Components never read
 * a preference: the design tokens and the rules in prefs.css respond to the attributes. That is also what lets
 * /theme-init.js apply them before the first paint without loading any of the app.
 */

export type ThemeChoice = 'system' | 'light' | 'dark';
export const TEXT_SCALES = [100, 115, 130, 150] as const;
export type TextScale = (typeof TEXT_SCALES)[number];

export interface Prefs {
  theme: ThemeChoice;
  /** text size in percent */
  textScale: TextScale;
  /** wider line, letter and word spacing */
  spacing: 'normal' | 'wide';
  /** the device's own font instead of the site font */
  font: 'site' | 'system';
  contrast: 'normal' | 'high';
  /** `reduce` overrides a device that does not ask for reduced motion */
  motion: 'system' | 'reduce';
  /** underlined links and a thick focus ring */
  links: 'normal' | 'strong';
  /** lesson reading mode: one narrow column, no bars */
  reading: boolean;
  /** statuses also by shape and symbol, and a colour palette that survives colour blindness */
  colorblind: boolean;
}

export const DEFAULT_PREFS: Prefs = {
  theme: 'system',
  textScale: 100,
  spacing: 'normal',
  font: 'site',
  contrast: 'normal',
  motion: 'system',
  links: 'normal',
  reading: false,
  colorblind: false,
};

const pick = <T extends string | number>(v: unknown, allowed: readonly T[], dflt: T): T => (allowed.includes(v as T) ? (v as T) : dflt);

/** Turns anything (old storage, the server, a typo) into a valid Prefs. Unknown keys are dropped, bad values reset. */
export function sanitizePrefs(x: unknown): Prefs {
  const o = x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {};
  const d = DEFAULT_PREFS;
  return {
    theme: pick(o.theme, ['system', 'light', 'dark'] as const, d.theme),
    textScale: pick(o.textScale, TEXT_SCALES, d.textScale),
    spacing: pick(o.spacing, ['normal', 'wide'] as const, d.spacing),
    font: pick(o.font, ['site', 'system'] as const, d.font),
    contrast: pick(o.contrast, ['normal', 'high'] as const, d.contrast),
    motion: pick(o.motion, ['system', 'reduce'] as const, d.motion),
    links: pick(o.links, ['normal', 'strong'] as const, d.links),
    reading: o.reading === true,
    colorblind: o.colorblind === true,
  };
}

export const isDefaultPrefs = (p: Prefs) => JSON.stringify(p) === JSON.stringify(DEFAULT_PREFS);

/** The attributes and CSS variables a set of preferences produces. `null` means "remove it". */
export interface Applied {
  attrs: Record<string, string | null>;
  style: Record<string, string | null>;
}

export function toApplied(p: Prefs): Applied {
  return {
    attrs: {
      'data-theme': p.theme === 'system' ? null : p.theme,
      'data-text': p.textScale === 100 ? null : String(p.textScale),
      'data-spacing': p.spacing === 'wide' ? 'wide' : null,
      'data-font': p.font === 'system' ? 'system' : null,
      'data-contrast': p.contrast === 'high' ? 'high' : null,
      'data-motion': p.motion === 'reduce' ? 'reduce' : null,
      'data-links': p.links === 'strong' ? 'strong' : null,
      'data-reading': p.reading ? 'on' : null,
      'data-cb': p.colorblind ? 'on' : null,
    },
    style: { '--fs-scale': p.textScale === 100 ? null : String(p.textScale / 100) },
  };
}

export function applyPrefs(p: Prefs, root: HTMLElement = document.documentElement): Applied {
  const a = toApplied(p);
  for (const [k, v] of Object.entries(a.attrs)) {
    if (v === null) root.removeAttribute(k);
    else root.setAttribute(k, v);
  }
  for (const [k, v] of Object.entries(a.style)) {
    if (v === null) root.style.removeProperty(k);
    else root.style.setProperty(k, v);
  }
  return a;
}

/** `lesson` pages are where reading mode applies (CSS keys on html[data-page='lesson']). */
export const pageKind = (pathname: string) => (pathname.startsWith('/lesson/') ? 'lesson' : 'other');

// ----- storage ------------------------------------------------------------------------------------------------

export const PREFS_KEY = 'atlas:prefs';
/** the key the first version of the site used for the theme alone; still written so the two never disagree */
export const LEGACY_THEME_KEY = 'atlas:theme';

export interface StoredPrefs {
  v: 1;
  /** when the person last changed something here (ms since epoch); 0 = never. Decides who wins against the server. */
  t: number;
  prefs: Prefs;
  /** what /theme-init.js applies before first paint, so it needs no copy of the mapping above */
  applied: Applied;
}

export interface KV {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export function readStored(kv: KV): { prefs: Prefs; t: number } {
  try {
    const raw = kv.getItem(PREFS_KEY);
    if (raw) {
      const o = JSON.parse(raw) as Partial<StoredPrefs>;
      return { prefs: sanitizePrefs(o.prefs), t: typeof o.t === 'number' && o.t > 0 ? o.t : 0 };
    }
    // someone who only ever picked a theme with the first version keeps it
    const legacy = kv.getItem(LEGACY_THEME_KEY);
    if (legacy === 'light' || legacy === 'dark') return { prefs: { ...DEFAULT_PREFS, theme: legacy }, t: 0 };
  } catch {
    /* blocked or broken storage: defaults */
  }
  return { prefs: DEFAULT_PREFS, t: 0 };
}

export function writeStored(kv: KV, prefs: Prefs, t: number): void {
  try {
    const value: StoredPrefs = { v: 1, t, prefs, applied: toApplied(prefs) };
    kv.setItem(PREFS_KEY, JSON.stringify(value));
    if (prefs.theme === 'system') kv.removeItem(LEGACY_THEME_KEY);
    else kv.setItem(LEGACY_THEME_KEY, prefs.theme);
  } catch {
    /* storage full or blocked: the choice still applies for this visit */
  }
}
