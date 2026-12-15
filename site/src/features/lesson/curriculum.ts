import type { RoleKey, Stage } from './types';

/*
  The map of the whole path (spec #structure). Modules whose lessons are not written yet still show here
  as "בקרוב", so the learner sees the full road. Built content (module.yaml) overrides these fields.
*/

export interface StageInfo {
  id: Stage;
  he: string;
  en: string;
}
export const STAGES: StageInfo[] = [
  { id: 'entry', he: 'כניסה', en: 'Overview' },
  { id: 'source', he: 'מקור', en: 'Generation' },
  { id: 'ingestion', he: 'קליטה', en: 'Ingestion' },
  { id: 'storage', he: 'אחסון', en: 'Storage' },
  { id: 'processing', he: 'עיבוד', en: 'Transformation' },
  { id: 'serving', he: 'הגשה', en: 'Serving' },
  { id: 'career', he: 'יציאה לשוק', en: 'Career' },
];

export type Coverage = 'full' | 'part' | 'theory';
export const COVERAGE_HE: Record<Coverage, string> = {
  full: 'מכוסה במלואו בפרויקט',
  part: 'מכוסה חלקית, עם מעבדת הרחבה',
  theory: 'תיאוריה ומעבדת הרחבה',
};

export interface PlannedModule {
  id: string;
  stage: Stage;
  /** cross-cutting topic: shown in the "נושאים חוצים" row under the lifecycle stages */
  cross?: boolean;
  coverage: Coverage;
  title_he: string;
  title_en: string;
  summary: string;
}

export const PLANNED: PlannedModule[] = [
  { id: 'm-1', stage: 'entry', coverage: 'full', title_he: 'יסודות למתחילים מאפס', title_en: 'Data foundations from zero', summary: 'למי שמתחיל מאפס או רוצה לסגור חורים: נתון, טבלה, קבצים, מסד נתונים, SQL ו-Python ראשונים, שורת פקודה ו-Git, ענן ו-API.' },
  { id: 'm00', stage: 'entry', coverage: 'part', title_he: 'מפת עולם הדאטה', title_en: 'The data landscape', summary: 'מסלול של שקל עמלה מהמקור ועד הדוח, תפקידי הדאטה, מחזור החיים, ו-OLTP מול OLAP.' },
  { id: 'm01', stage: 'source', coverage: 'full', title_he: 'מקורות נתונים', title_en: 'Source systems', summary: 'ארבעת המקורות בפרויקט ומה משתבש במקור אמיתי.' },
  { id: 'm02', stage: 'ingestion', coverage: 'full', title_he: 'קליטה', title_en: 'Ingestion', summary: 'Batch מול streaming, Auto Loader, manifest, אידמפוטנטיות ו-failover.' },
  { id: 'm03', stage: 'storage', coverage: 'full', title_he: 'אחסון ו-Lakehouse', title_en: 'Storage and lakehouse', summary: 'Parquet, Delta, ACID, time travel, partitioning ו-Liquid Clustering.' },
  { id: 'm04', stage: 'processing', coverage: 'part', title_he: 'Spark מבפנים', title_en: 'Spark internals', summary: 'Driver, executors, shuffle, skew, AQE וקריאת Spark UI.' },
  { id: 'm05', stage: 'processing', coverage: 'full', title_he: 'מידול נתונים', title_en: 'Data modeling', summary: 'Star schema, grain, fact ו-dimension, SCD1 ו-SCD2, surrogate keys ומודלים חלופיים.' },
  { id: 'm06', stage: 'processing', coverage: 'full', title_he: 'טרנספורמציות אינקרמנטליות', title_en: 'Incremental transformations', summary: 'Watermark, MERGE, dedup, נתונים שמגיעים באיחור ו-full refresh.' },
  { id: 'm07', stage: 'processing', cross: true, coverage: 'full', title_he: 'איכות נתונים וחוזים', title_en: 'Data quality and contracts', summary: 'Expectations, quarantine, שער איכות, data contracts ו-schema drift.' },
  { id: 'm08', stage: 'processing', cross: true, coverage: 'full', title_he: 'תזמור', title_en: 'Orchestration', summary: 'DAG, תזמון, sensor, retries, backfill ו-SLA.' },
  { id: 'm09', stage: 'processing', coverage: 'full', title_he: 'Pipelines הצהרתיים', title_en: 'Declarative pipelines', summary: 'Lakeflow Declarative Pipelines, Auto CDC ו-expectations מובנות.' },
  { id: 'm10', stage: 'processing', cross: true, coverage: 'full', title_he: 'ממשל ואבטחה', title_en: 'Governance and security', summary: 'Unity Catalog, הרשאות, masks, PII ו-GDPR.' },
  { id: 'm11', stage: 'processing', cross: true, coverage: 'full', title_he: 'DataOps ו-CI/CD', title_en: 'DataOps, CI/CD and IaC', summary: 'Git, pytest, Asset Bundles, GitHub Actions ו-Terraform.' },
  { id: 'm12', stage: 'processing', cross: true, coverage: 'part', title_he: 'ניטור ועלויות', title_en: 'Observability and FinOps', summary: 'Freshness, SLA, התראות ועלות לכל ריצה.' },
  { id: 'm13', stage: 'serving', coverage: 'full', title_he: 'הגשה ו-BI', title_en: 'Serving and BI', summary: 'Gold marts, שכבה סמנטית, דשבורדים ודוח התאמה. הגשר מהעולם שאתה כבר מכיר.' },
  { id: 'm14', stage: 'ingestion', coverage: 'part', title_he: 'Streaming ואירועים', title_en: 'Streaming and events', summary: 'Kafka, exactly-once, watermark בזרם, Kappa מול Lambda.' },
  { id: 'm15', stage: 'processing', cross: true, coverage: 'part', title_he: 'ארכיטקטורה וענן', title_en: 'Architecture and Azure', summary: 'Lakehouse מול warehouse מול Data Mesh, ADLS, ADF, Fabric וכתיבת ADR.' },
  { id: 'm16', stage: 'serving', coverage: 'theory', title_he: 'ML ו-AI על הנתונים', title_en: 'ML and AI on data', summary: 'Feature tables, MLflow, Vector Search ו-RAG.' },
  { id: 'm17', stage: 'career', coverage: 'full', title_he: 'קריירה וראיונות', title_en: 'Career and interviews', summary: 'מפת תפקידים, קורות חיים מבוססי פרויקט וראיון טכני.' },
];

export interface RoleTrack {
  id: 'bi_de' | RoleKey;
  label: string;
  /** weight 0-3 per module, in the order of PLANNED (m-1, m00, m01 ... m17) */
  weights: number[];
}

/** The role heatmap from the spec. The first track is the default path for Adir. */
export const ROLE_TRACKS: RoleTrack[] = [
  { id: 'bi_de', label: 'מ-BI ל-Data Engineer', weights: [2, 3, 2, 3, 2, 2, 3, 3, 3, 2, 2, 2, 2, 1, 3, 1, 1, 1, 3] },
  { id: 'analyst', label: 'Data Analyst', weights: [3, 2, 1, 0, 1, 0, 2, 1, 2, 0, 0, 1, 0, 0, 3, 0, 0, 1, 2] },
  { id: 'analytics_engineer', label: 'Analytics Engineer', weights: [2, 2, 1, 1, 2, 1, 3, 3, 3, 2, 2, 2, 2, 1, 3, 0, 1, 0, 2] },
  { id: 'engineer', label: 'Data Engineer', weights: [2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2, 3, 2, 2, 3, 2, 1, 2] },
  { id: 'platform', label: 'Platform Engineer', weights: [1, 1, 1, 2, 3, 2, 1, 1, 1, 3, 1, 3, 3, 3, 0, 2, 3, 1, 1] },
  { id: 'architect', label: 'Data Architect', weights: [1, 3, 3, 2, 3, 2, 3, 2, 3, 2, 2, 3, 2, 2, 2, 2, 3, 2, 3] },
  { id: 'head', label: 'Head of Data', weights: [1, 3, 1, 1, 1, 0, 2, 1, 3, 1, 1, 3, 2, 3, 2, 1, 3, 2, 3] },
];

export const ROLE_LABEL_HE: Record<RoleKey, string> = {
  analyst: 'אנליסט',
  analytics_engineer: 'מהנדס אנליטיקה',
  engineer: 'מהנדס נתונים',
  platform: 'מהנדס פלטפורמה',
  architect: 'ארכיטקט',
  head: 'ראש תחום דאטה',
};
export const WEIGHT_HE = ['לא נדרש', 'בסיס', 'חשוב', 'ליבה'] as const;

/**
 * The recommended order for "from BI to Data Engineer": start where a BI developer is at home
 * (serving and modelling), then walk backwards towards the source. Modules not listed keep their place at the end.
 */
export const BI_FIRST_ORDER = ['m-1', 'm00', 'm13', 'm05', 'm06', 'm07', 'm03', 'm02', 'm01', 'm04', 'm08', 'm09', 'm10', 'm11', 'm12', 'm14', 'm15', 'm16', 'm17'];

export const moduleIndex = (id: string) => PLANNED.findIndex((m) => m.id === id);

/** Short label for a module tile: the number, or "יסודות". */
export function moduleTick(id: string): string {
  return id === 'm-1' ? 'יסודות' : String(Number(id.slice(1)));
}
