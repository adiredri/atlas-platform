/** The shape of data/hub.json, written by tools/course_ci/hub (python -m tools.course_ci.hub). */

export type Layer = 'bronze' | 'silver' | 'gold' | 'serving';

export interface CodeRef {
  path: string;
  symbol: string;
  line?: number;
}

export interface Column {
  name: string;
  type: string;
  nullable: boolean;
  description?: string;
  pii?: boolean;
  pii_class?: string;
  /** a lineage column the pipeline adds (where and when a row came from) */
  lineage?: boolean;
}

export interface DqRule {
  name: string;
  description: string;
  severity: 'error' | 'warn';
  max_failure_ratio?: number;
  max_failing_rows?: number;
}

export interface Fk {
  columns: string[];
  references: string;
}

export interface TableCard {
  id: string;
  /** "layer.name", the form used in lineage lists */
  key: string;
  name: string;
  layer: Layer;
  summary: string;
  grain: string;
  columns: Column[];
  keys: { primary: string[]; foreign?: Fk[] };
  writer: CodeRef | null;
  readers: CodeRef[];
  dq_rules: DqRule[];
  lineage: { upstream: string[]; downstream: string[] };
  lessons: string[];
  contracts: string[];
  mode: string | null;
  partition_by: string[];
  built_by: Array<{ job: string; task: string }>;
  source: string | null;
  sample: Array<Record<string, string | number | boolean | null>>;
  note?: string;
  /** serving views only */
  of?: string;
  masked_columns?: string[];
  row_filtered?: boolean;
}

export interface Contract {
  name: string;
  owner: string;
  description: string;
  primary_key: string[];
  load_type: string;
  freshness_sla_hours: number;
  path: string;
  columns: Record<string, { required: boolean; pii?: string }>;
}

export interface LandingSource {
  id: string;
  system: string;
  critical: boolean;
  folder: string;
  feeds: string[];
}

export interface Task {
  key: string;
  kind: 'python' | 'condition' | 'run_job' | 'for_each' | 'other';
  summary?: string;
  depends_on: Array<{ task: string; outcome?: string }>;
  run_if: string;
  max_retries: number;
  retry_interval_s: number;
  timeout_s: number | null;
  entry_point?: string;
  code?: CodeRef;
  builds?: string[];
  condition?: string;
  job?: string;
  concurrency?: number;
  inputs?: string;
}

export interface Job {
  id: string;
  name: string;
  kind: 'job' | 'pipeline';
  description: string;
  summary?: string;
  why?: string;
  schedule: { cron: string; timezone: string; time: string | null } | null;
  max_concurrent_runs?: number;
  queue?: boolean;
  timeout_s?: number | null;
  parameters?: Array<{ name: string; default: string }>;
  code: CodeRef;
  source?: CodeRef;
  tasks: Task[];
}

export interface Adr {
  id: string;
  /** unique even when two ADRs share a number; used for anchors */
  key: string;
  slug: string;
  title: string;
  title_en: string;
  status: string;
  date: string | null;
  path: string;
  summary: string;
  tags?: string[];
  tables: string[];
  scope: 'project' | 'course';
}

export interface Phase {
  id: string;
  title: string;
  status: 'done' | 'later';
  summary: string;
}

export interface HistoryItem {
  pr: number;
  title: string;
  title_en: string;
  date: string;
  phase: string;
  summary: string;
  adrs?: string[];
  tables?: string[];
}

export interface DayStep {
  time: string;
  job: string;
  task: string;
  title: string;
  body: string;
}

export interface Failure {
  task: string;
  when: string;
  why: string;
  what: string;
}

export interface StoryStep {
  id: string;
  title: string;
  body: string;
  tables?: string[];
  adrs?: string[];
}

export interface Story {
  title: string;
  intro: string;
  code?: CodeRef;
  rules: Array<{ label: string; value: string; text: string }>;
  steps: StoryStep[];
}

export interface Guide {
  id: string;
  title: string;
  audience: string;
  steps: Array<{ label: string; to: string }>;
}

export interface ArchNode {
  id: string;
  column?: string;
  title: string;
  sub: string;
  icon: string | null;
  text: string;
  tables?: string[];
  code?: Array<{ label: string; path: string }>;
  adrs?: string[];
}

export interface Architecture {
  columns: Array<{ id: string; title: string; note: string }>;
  nodes: ArchNode[];
  rails: ArchNode[];
}

export interface HubData {
  tables: TableCard[];
  sources: LandingSource[];
  contracts: Contract[];
  jobs: Job[];
  adrs: Adr[];
  published: string[];
  history: HistoryItem[];
  phases: Phase[];
  day: DayStep[];
  failures: Failure[];
  story: Story;
  guides: Guide[];
  architecture: Architecture;
}
