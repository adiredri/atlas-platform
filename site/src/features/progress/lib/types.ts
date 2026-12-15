/** Shapes of the content areas `roles`, `interview`, `interview-meta` and `progress-index` (see course/AUTHORING.md section 13). */

export interface SkillDef {
  id: string;
  he: string;
  en: string;
  module: string | null;
  /** more modules whose lessons also credit this skill */
  modules?: string[];
}
export interface RoleDef {
  id: string;
  he: string;
  en: string;
  summary: string;
  target?: number;
  modules: Record<string, number>;
  extra?: Record<string, number>;
}
export interface RolesContent {
  id: 'roles';
  skills: SkillDef[];
  roles: RoleDef[];
}

export interface Round {
  id: string;
  he: string;
  en: string;
  asks: string;
  practice: string;
  link?: string;
  skills?: string[];
  depth: Record<string, number>;
  extra?: boolean;
}
export interface BankQuestion {
  id: string;
  round: string;
  level: 1 | 2 | 3 | 4 | 5;
  roles?: string[];
  q: string;
  model_answer: string;
  rubric: string[];
  follow_ups?: string[];
  skills: string[];
  terms?: string[];
  lessons?: string[];
  adr?: string[];
  code_refs?: Array<{ path: string; symbol: string; line: number; url: string }>;
  verified?: string;
}
export interface Story {
  id: string;
  title_he: string;
  situation: string;
  task: string;
  action: string;
  result: string;
  skills: string[];
  adr?: string[];
}
export interface StoriesContent {
  id: 'stories';
  pitch: { en: string; he_notes: string; rubric: string[] };
  stories: Story[];
  limits: string[];
}

/** One lesson as the progress meters need it (built by tools/course_ci/build_content.py: build_progress_index). */
export interface IndexedLesson {
  id: string;
  module: string;
  title_he: string;
  minutes: number;
  terms: string[];
  files: string[];
  questions: number;
  interview_q: string;
}
export interface ProgressIndex {
  id: 'progress-index';
  lessons: IndexedLesson[];
}

/** Rows of the derived tables, as the server returns them. */
export interface SkillRow {
  skill: string;
  xp: number;
  level: number;
  correct_count?: number;
  wrong_count?: number;
}
export interface SrsRow {
  card_id: string;
  box: number;
  due_at: string;
  reviews: number;
  lapses: number;
  last_reviewed_at: string | null;
}
export interface WeakRow {
  skill: string;
  term: string;
  score: number;
  wrong_count: number;
  hint_count: number;
  lapse_count: number;
  correct_days: number;
  status: 'open' | 'closed';
  last_event_at: string;
}
export interface LessonStateRow {
  lesson_id: string;
  status: 'in_progress' | 'completed';
  times_completed: number;
  quiz_correct: number;
  quiz_total: number;
  last_completed_at?: string | null;
}
export interface WeeklyRow {
  week_start: string;
  minutes: number;
  lessons: number;
  problems: number;
  points: number;
}
