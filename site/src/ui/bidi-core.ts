/*
  Bidirectional-text helpers (pure, no React).

  Why this exists: in right-to-left Hebrew text, a Latin run such as "Delta Lake" or "SCD2"
  followed by punctuation can visually jump to the wrong side. Wrapping every Latin run in an
  isolate (<bdi>) fixes the order. This is a port of the iso() function in the spec page; the
  Python build step for Markdown (tools/course_ci) mirrors the same regular expression.
*/

/** A Latin run: starts with a letter, may contain digits and the joiners tools use (_ - / + # . ' &),
 *  and may continue over single spaces into more Latin words ("Apache Spark", "Delta Lake"). */
export const LATIN_RUN = /[A-Za-z][A-Za-z0-9_\-/+#.'&]*(?: [A-Za-z0-9][A-Za-z0-9_\-/+#.'&]*)*/g;

const HEBREW = /[֐-׿]/;
const LATIN = /[A-Za-z]/;

export interface BidiSegment {
  text: string;
  /** true when this segment is a Latin run that must be isolated */
  latin: boolean;
}

/** Splits text into plain and Latin segments. Text with no Hebrew, or no Latin, is returned as one plain segment:
 *  a fully English string needs no isolation. Trailing dots and apostrophes stay outside the run. */
export function isoSegments(text: string): BidiSegment[] {
  if (!HEBREW.test(text) || !LATIN.test(text)) return [{ text, latin: false }];
  const out: BidiSegment[] = [];
  let last = 0;
  for (const m of text.matchAll(LATIN_RUN)) {
    const idx = m.index ?? 0;
    const run = m[0].replace(/[.']+$/, '');
    if (idx > last) out.push({ text: text.slice(last, idx), latin: false });
    out.push({ text: run, latin: true });
    last = idx + run.length;
  }
  if (last < text.length) out.push({ text: text.slice(last), latin: false });
  return out;
}

/** Detects the first strong direction of a string: 'rtl' if Hebrew/Arabic comes first, else 'ltr'. */
export function firstStrongDir(text: string): 'rtl' | 'ltr' {
  for (const ch of text) {
    if (/[֐-ࣿ]/.test(ch)) return 'rtl';
    if (/[A-Za-z]/.test(ch)) return 'ltr';
  }
  return 'rtl';
}
