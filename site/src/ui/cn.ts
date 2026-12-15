import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// Teach tailwind-merge our custom spacing/size names and type scale so later classes win properly.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      spacing: ['touch', 'ctl', 'ctl-sm', 'sidebar', 'tabbar', 'topbar', 'sheet-half', 'sheet-full', 'logo', 'ring', 'dot', 'stepper', 'bar', 'hair'],
      text: ['xs', 'sm', 'base', 'md', 'lg', 'xl', '2xl', '3xl', 'display'],
      'font-weight': ['regular', 'semibold', 'display'],
      container: ['prose', 'page', 'dialog', 'menu', 'phone', 'toast', 'search', 'palette'],
    },
    classGroups: {
      'font-size': [{ text: ['xs', 'sm', 'base', 'md', 'lg', 'xl', '2xl', '3xl', 'display'] }],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
