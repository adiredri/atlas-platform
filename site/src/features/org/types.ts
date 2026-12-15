/** The shapes tools/course_ci writes into the `org`, `templates` and `english` content areas. */

export interface CodeLink {
  path: string;
  symbol?: string;
  line: number;
  url: string;
}

export interface Division {
  id: string;
  kind: 'division';
  slug: string;
  order: number;
  he: string;
  en: string;
  summary: string;
}

export interface RoleCard {
  id: string;
  kind: 'role';
  slug: string;
  division: string;
  en: string;
  he: string;
  summary: string;
  day: string[];
  tools: string[];
  works_with: string[];
  data_meets: string;
  conflicts: string[];
  questions: { q: string; hint: string }[];
  term?: string;
  insurance?: string;
  repo_hint?: string;
}

export interface Person {
  id: string;
  kind: 'person';
  slug: string;
  order: number;
  name_he: string;
  role: string;
  reports_to: string | null;
  dotted_to?: string[];
  bio_he: string;
  portrait?: string;
  learner?: boolean;
}

export interface Meeting {
  id: string;
  kind: 'meeting';
  slug: string;
  en: string;
  he: string;
  purpose: string;
  participants: string;
  minutes: string;
  bring: string[];
  how_to_run: string[];
  phrases: { phrase: string; he: string }[];
  pitfalls: string[];
  data_angle: string;
  documents: string[];
  repo: CodeLink | null;
}

export interface DocumentType {
  id: string;
  kind: 'document';
  slug: string;
  en: string;
  he: string;
  what: string;
  author: string;
  contents: string[];
  when: string;
  mistakes: string[];
  template?: string;
  repo: CodeLink | null;
}

export interface JourneyStep {
  title: string;
  text: string;
  roles: string[];
  meeting?: string | null;
  document?: string | null;
  stuck?: string;
}
export interface Journey {
  id: 'journey';
  kind: 'journey';
  intro: string;
  steps: JourneyStep[];
}

export type OrgItem = Division | RoleCard | Person | Meeting | DocumentType | Journey;

export interface OrgData {
  divisions: Division[];
  divisionById: Map<string, Division>;
  roles: Map<string, RoleCard>;
  people: Person[];
  personById: Map<string, Person>;
  meetings: Meeting[];
  documents: DocumentType[];
  journey: Journey | undefined;
}

export interface Template {
  id: string;
  title_he: string;
  title_en: string;
  purpose: string;
  document: string;
  md: string;
  html: string;
}

export interface LevelQuestion {
  id: string;
  skill: 'reading' | 'vocabulary' | 'listening' | 'writing';
  cefr: string;
  q: string;
  passage?: string;
  say?: string;
  prompt?: string;
  rubric?: string[];
  options?: { text: string; correct: boolean; explain: string }[];
}
export interface EnglishLevelCheck {
  id: 'level-check';
  title_he: string;
  intro_he: string;
  levels: Record<'simple' | 'normal' | 'advanced', string>;
  questions: LevelQuestion[];
}
export interface PronunciationFile {
  id: 'pronunciation';
  title_he: string;
  intro_he: string;
  items: { id: string; word: string; say_he: string; note: string; term?: string }[];
}
export interface FalseFriendsFile {
  id: 'false-friends';
  title_he: string;
  intro_he: string;
  items: { id: string; trap: string; en: string; meaning: string; example: string }[];
}
export interface Scenario {
  id: string;
  title_he: string;
  persona: string;
  setup_he: string;
  opener: string;
  goals: string[];
  rubric: string[];
  meeting?: string;
  levels: Record<'simple' | 'normal' | 'advanced', string>;
}
export interface ScenariosFile {
  id: 'scenarios';
  title_he: string;
  intro_he: string;
  items: Scenario[];
}
