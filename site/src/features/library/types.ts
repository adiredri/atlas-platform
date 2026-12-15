/** One glossary or library entry as tools/course_ci writes it (course/glossary/terms/<id>.yaml plus `has_long`). */
export type EntryKind = 'term' | 'tool' | 'language' | 'format' | 'role';

export interface GlossaryTerm {
  id: string;
  en: string;
  he: string;
  kind: EntryKind;
  /** ids from glossary/domains.yaml; the first one sets the card colour */
  domains: string[];
  /** 1 core, 2 common, 3 advanced or niche: an editorial popularity rank (see course/glossary/README.md) */
  tier: 1 | 2 | 3;
  icon: string | null;
  aliases: string[];
  short: string;
  long?: string | null;
  has_long?: boolean;
  lessons?: string[];
  see?: string[];
  in_project?: boolean;
  used_by_site?: boolean;
  status?: string;
  verified?: string;
}

/** The extended entry: the build renders the six Hebrew sections to sanitised HTML. */
export interface LibraryEntry {
  id: string;
  html: string;
}

export interface GlossaryDomain {
  id: string;
  he: string;
  en: string;
  /** one of the lifecycle colours: entry, source, ingestion, storage, processing, serving, career, cross */
  stage: string;
}
