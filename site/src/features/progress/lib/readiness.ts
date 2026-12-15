import type { RoleDef, SkillDef } from './types';

/** Skill levels as the server stores them: 0 exposed, 1 understood, 2 practiced, 3 mastered, 4 can teach. */
export const LEVEL_HE = ['נחשפתי', 'הבנתי', 'תרגלתי', 'שולט', 'מלמד'] as const;
export const XP_STEPS = [5, 20, 50, 100] as const;

export function levelFromXp(xp: number): number {
  return xp >= 100 ? 4 : xp >= 50 ? 3 : xp >= 20 ? 2 : xp >= 5 ? 1 : 0;
}

/** Progress inside the current level, 0..1 (for a thin bar under the level name). */
export function levelProgress(xp: number): number {
  const lvl = levelFromXp(xp);
  if (lvl >= 4) return 1;
  const from = lvl === 0 ? 0 : XP_STEPS[lvl - 1]!;
  const to = XP_STEPS[lvl]!;
  return Math.min(1, Math.max(0, (xp - from) / (to - from)));
}

/** How much a skill matters to a role: the module weight for a module skill, `extra` for sql and python. 0-3. */
export function skillWeight(role: RoleDef, skill: SkillDef): number {
  const w = skill.module ? role.modules[skill.module] : role.extra?.[skill.id];
  return typeof w === 'number' ? w : 0;
}

/** The level a role wants: weight 3 (core) wants level 3 (mastered), 2 wants 2, 1 wants 1. */
export const requiredLevel = (weight: number) => Math.min(3, Math.max(0, weight));

export interface ReadinessItem {
  skill: SkillDef;
  weight: number;
  required: number;
  level: number;
  /** 0..1, how much of the requirement is met */
  met: number;
  /** weight * (1 - met): what this skill still costs the score */
  loss: number;
}
export interface Readiness {
  /** 0..100 */
  percent: number;
  items: ReadinessItem[];
}

/** Weighted share of the requirements met. A module with no lessons yet still counts: a missing skill is a gap. */
export function roleReadiness(role: RoleDef, skills: SkillDef[], levels: Record<string, number>): Readiness {
  const items: ReadinessItem[] = [];
  for (const skill of skills) {
    const weight = skillWeight(role, skill);
    if (weight <= 0) continue;
    const required = requiredLevel(weight);
    const level = levels[skill.id] ?? 0;
    const met = required === 0 ? 1 : Math.min(1, level / required);
    items.push({ skill, weight, required, level, met, loss: weight * (1 - met) });
  }
  const total = items.reduce((s, i) => s + i.weight, 0);
  const got = items.reduce((s, i) => s + i.weight * i.met, 0);
  return { percent: total === 0 ? 0 : Math.round((got / total) * 100), items };
}

export interface MissingStep {
  skill: SkillDef;
  from: number;
  to: number;
  /** percentage points this step adds */
  gain: number;
}

/**
 * "What is missing to reach 80%": walks the skills by how much they cost the score, lifting each to the level the role
 * wants, until the target is reached. `reachable` is false when even all skills at the wanted level stay under it.
 */
export function missingToTarget(role: RoleDef, readiness: Readiness, target = role.target ?? 80): { steps: MissingStep[]; reachable: boolean; percentAfter: number } {
  const total = readiness.items.reduce((s, i) => s + i.weight, 0);
  const ranked = [...readiness.items].filter((i) => i.met < 1).sort((a, b) => b.loss - a.loss || a.skill.id.localeCompare(b.skill.id));
  const steps: MissingStep[] = [];
  let percent = readiness.percent;
  let exact = total === 0 ? 0 : readiness.items.reduce((s, i) => s + i.weight * i.met, 0) / total;
  for (const it of ranked) {
    if (Math.round(exact * 100) >= target) break;
    const gain = total === 0 ? 0 : (it.weight * (1 - it.met)) / total;
    exact += gain;
    percent = Math.round(exact * 100);
    steps.push({ skill: it.skill, from: it.level, to: it.required, gain: Math.round(gain * 100) });
  }
  return { steps, reachable: Math.round(exact * 100) >= target, percentAfter: Math.min(100, percent) };
}

/** Role-weighted mean of the levels of the skills that matter, 0..4: a single "mastery" number for the home page. */
export function averageLevel(levels: Record<string, number>, skills: SkillDef[]): number {
  const xs = skills.map((s) => levels[s.id] ?? 0);
  return xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length;
}

/** Skill id for a module, or null when roles.yaml has none. */
export function skillOfModule(skills: SkillDef[], moduleId: string): string | null {
  return skills.find((s) => s.module === moduleId)?.id ?? skills.find((s) => s.modules?.includes(moduleId))?.id ?? null;
}
