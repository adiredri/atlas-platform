/** Achievements are computed from numbers the server already keeps; nothing is stored. */
export interface AchievementInput {
  lessons: number;
  problems: number;
  minutes: number;
  streakBest: number;
  modulesDone: number;
  box5Cards: number;
  reviews: number;
  weakClosed: number;
  maxSkillLevel: number;
  roleReady: boolean;
  mockDone: number;
}
export interface AchievementDef {
  id: string;
  title: string;
  hint: string;
  /** current value and the goal, for the progress bar */
  progress: (i: AchievementInput) => [number, number];
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first-lesson', title: 'צעד ראשון', hint: 'השלימו שיעור אחד', progress: (i) => [i.lessons, 1] },
  { id: 'ten-lessons', title: 'עשרה שיעורים', hint: 'השלימו 10 שיעורים', progress: (i) => [i.lessons, 10] },
  { id: 'module', title: 'מודול שלם', hint: 'סיימו את כל השיעורים של מודול', progress: (i) => [i.modulesDone, 1] },
  { id: 'streak-7', title: 'שבוע ברצף', hint: 'למדו 7 ימים ברצף', progress: (i) => [i.streakBest, 7] },
  { id: 'streak-30', title: 'חודש ברצף', hint: 'למדו 30 ימים ברצף', progress: (i) => [i.streakBest, 30] },
  { id: 'problems-10', title: 'עשר בעיות', hint: 'פתרו 10 בעיות בזירה', progress: (i) => [i.problems, 10] },
  { id: 'hours-10', title: 'עשר שעות לימוד', hint: '600 דקות של לימוד', progress: (i) => [i.minutes, 600] },
  { id: 'box-5', title: 'זיכרון ארוך', hint: 'קלף אחד שהגיע לקופסה 5', progress: (i) => [i.box5Cards, 1] },
  { id: 'reviews-50', title: 'חזרות קבועות', hint: '50 חזרות מרווחות', progress: (i) => [i.reviews, 50] },
  { id: 'weak-closed', title: 'חולשה שנסגרה', hint: 'סגרו נקודת חולשה אחת', progress: (i) => [i.weakClosed, 1] },
  { id: 'master', title: 'שליטה', hint: 'מיומנות אחת ברמה שולט', progress: (i) => [i.maxSkillLevel, 3] },
  { id: 'mock', title: 'ראיון מדומה', hint: 'סיימו ראיון מדומה', progress: (i) => [i.mockDone, 1] },
  { id: 'ready', title: 'מוכן לראיון', hint: 'מוכנות של 80% לתפקיד היעד', progress: (i) => [i.roleReady ? 1 : 0, 1] },
];

export interface AchievementState {
  def: AchievementDef;
  value: number;
  goal: number;
  done: boolean;
}
export function evaluateAchievements(input: AchievementInput): AchievementState[] {
  return ACHIEVEMENTS.map((def) => {
    const [value, goal] = def.progress(input);
    return { def, value: Math.min(value, goal), goal, done: value >= goal };
  });
}
