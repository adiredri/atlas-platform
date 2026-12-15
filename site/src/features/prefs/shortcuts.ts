import { useSyncExternalStore } from 'react';

export interface Shortcut {
  /** the key combination as shown, e.g. "Ctrl + K". Always rendered left to right. */
  keys: string;
  label: string;
}
export interface ShortcutGroup {
  id: string;
  title: string;
  items: Shortcut[];
}

const groups = new Map<string, ShortcutGroup>([
  [
    'global',
    {
      id: 'global',
      title: 'בכל האתר',
      items: [
        { keys: '⌘ K  או  Ctrl K  או  /', label: 'חיפוש מונח, כלי או שיעור' },
        { keys: '?', label: 'חלון הקיצורים הזה' },
        { keys: 'Alt Shift A', label: 'נראות ונגישות' },
        { keys: 'Alt Shift G', label: 'חסר לי כאן (הוספה למחברת)' },
        { keys: 'Esc', label: 'סגירת חלון או תפריט' },
      ],
    },
  ],
  [
    'keyboard',
    {
      id: 'keyboard',
      title: 'ניווט במקלדת',
      items: [
        { keys: 'Tab  /  Shift Tab', label: 'לרכיב הבא או הקודם' },
        { keys: 'Enter  או  Space', label: 'הפעלת כפתור או קישור' },
        { keys: '↑  ↓', label: 'מעבר בין תוצאות וברשימות' },
      ],
    },
  ],
]);
const listeners = new Set<() => void>();
let snapshot: ShortcutGroup[] = [...groups.values()];

/** A feature adds its own shortcuts to the sheet (replacing its previous list when called again with the same id). */
export function registerShortcuts(group: ShortcutGroup): () => void {
  groups.set(group.id, group);
  snapshot = [...groups.values()];
  listeners.forEach((l) => l());
  return () => {
    groups.delete(group.id);
    snapshot = [...groups.values()];
    listeners.forEach((l) => l());
  };
}

export function useShortcutGroups(): ShortcutGroup[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
    () => snapshot,
  );
}
