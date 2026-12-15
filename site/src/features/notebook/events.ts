import type { GapKind } from './model';

/** Opens the "חסר לי כאן" dialog from anywhere (a button on a lesson, a keyboard shortcut, the palette). */
export const openGapEvent = 'atlas:open-gap';
export interface OpenGapDetail {
  kind?: GapKind;
  /** pre-filled text */
  text?: string;
}
export const openGap = (detail: OpenGapDetail = {}) => window.dispatchEvent(new CustomEvent<OpenGapDetail>(openGapEvent, { detail }));
