/** Shapes of the JSON that `python -m tools.course_ci build` writes to /content (see course/AUTHORING.md section 11). */

export type RoleKey = 'analyst' | 'analytics_engineer' | 'engineer' | 'platform' | 'architect' | 'head';
export type RoleWeights = Record<RoleKey, number>;
export type Stage = 'entry' | 'source' | 'ingestion' | 'storage' | 'processing' | 'serving' | 'career';

export interface ManifestFile {
  name: string;
  bytes: number;
  hash: string;
}
export interface ManifestArea {
  count: number;
  files: ManifestFile[];
  lookup: Record<string, string>;
}
export interface Manifest {
  version: number;
  commit: string;
  domains: unknown[];
  areas: Record<string, ManifestArea>;
}

export interface LessonIndexEntry {
  id: string;
  order: number;
  title_he: string;
  title_en: string;
  minutes: number;
  level: 1 | 2 | 3 | 4 | 5;
  status: 'draft' | 'ready';
}
export interface ModuleData {
  id: string;
  order: number;
  stage: Stage;
  coverage: 'full' | 'part' | 'theory';
  title_he: string;
  title_en: string;
  summary: string;
  lessons: string[];
  lab?: string | null;
  roles: RoleWeights;
  lesson_index: LessonIndexEntry[];
}

export interface LessonSection {
  id: 'field' | 'concept' | 'terms' | 'code' | 'play' | 'why' | 'quiz' | 'bug' | 'architect' | 'exercise';
  heading: string;
  html: string;
}
export interface QuizOptionData {
  text: string;
  correct: boolean;
  explain: string;
}
export interface QuizQuestion {
  id: string;
  q: string;
  options: QuizOptionData[];
}
export interface CodeRefLink {
  path: string;
  symbol: string;
  line: number;
  url: string;
}
export interface Lesson {
  id: string;
  module: string;
  order: number;
  title_he: string;
  title_en: string;
  minutes: number;
  level: 1 | 2 | 3 | 4 | 5;
  terms: string[];
  prereq_terms: string[];
  adr?: string[];
  roles: RoleWeights;
  exercise: { kind: 'repo' | 'sql' | 'python'; run: string; check: string };
  interview: { q: string; model_answer: string; rubric: string[] };
  bug_hunt: { language: 'python' | 'sql' | 'yaml'; code: string; culprit_lines: number[]; explanation: string; real_fix?: string };
  verified: string;
  status: 'draft' | 'ready';
  widget: string | null;
  path_index: number;
  code_refs: CodeRefLink[];
  sections: LessonSection[];
  quiz: QuizQuestion[];
}

export interface Term {
  id: string;
  he: string;
  en: string;
  short: string;
  kind?: string;
  domains?: string[];
  has_long?: boolean;
}

export interface SearchRecord {
  k: string;
  id: string;
  t: string;
  e: string;
  n: string;
}
