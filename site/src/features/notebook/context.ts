import { MAX_QUOTE, cleanText, pageRefOf } from './model';

export interface GapContext {
  /** a site path, with the nearest heading's #anchor when it has one */
  page_ref: string | null;
  /** the page title, for display only (not stored) */
  title: string;
  /** the selected text, or null */
  quote: string | null;
  /** the heading the note is about, for display only */
  heading: string | null;
}

/** The nearest heading above `node` inside the page's main area, or null. */
export function headingBefore(node: Node | null, root: ParentNode = document): HTMLElement | null {
  const main = root.querySelector('main');
  if (!main || !node) return null;
  let found: HTMLElement | null = null;
  for (const h of main.querySelectorAll<HTMLElement>('h1, h2, h3, h4')) {
    // 4 = the heading comes before the node in the document
    if (h === node || h.contains(node) || node.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_PRECEDING) found = h;
    else break;
  }
  return found;
}

/** What to attach to a note written right now: where the person is, what they selected, and the heading above it. */
export function captureContext(selection?: Selection | null): GapContext {
  const sel = selection ?? window.getSelection();
  const text = sel && !sel.isCollapsed ? cleanText(sel.toString(), MAX_QUOTE) : '';
  const anchor = sel && !sel.isCollapsed ? sel.anchorNode : null;
  const h = headingBefore(anchor);
  const hash = h?.id ? `#${h.id}` : window.location.hash;
  return {
    page_ref: pageRefOf(window.location.pathname, hash),
    title: document.title.replace(/\s*·\s*אטלס הדאטה$/, ''),
    quote: text || null,
    heading: h ? cleanText(h.textContent ?? '', 80) || null : null,
  };
}
