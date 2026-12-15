// Row shapes for the tables the platform layer reads. The complete generated types live in database.types.ts
// (run backend/scripts/gen-types.sh); these hand-written ones keep the platform code independent of a regeneration.

export type Privacy = 'all' | 'summary' | 'none';

export interface Profile {
  id: string;
  username: string;
  display_name: string;
  avatar: string;
}

export interface ProfileDetails {
  user_id: string;
  bio: string;
  role_current: string | null;
  role_target: string | null;
  weekly_goal_minutes: number;
  weekly_goal_lessons: number;
  privacy: Privacy;
  study_day: number | null;
  study_time: string | null;
  timezone: string;
}

export interface ProgressSummary {
  user_id: string;
  lessons_completed: number;
  problems_solved: number;
  minutes_total: number;
  points_total: number;
  streak_current: number;
  streak_best: number;
  last_active_date: string | null;
}

export interface NotificationRow {
  id: number;
  kind: 'friend_request' | 'friend_accepted' | 'challenge' | 'challenge_result' | 'reply' | 'kudos' | 'goal' | 'gap_added' | 'gap_update';
  actor_id: string | null;
  ref: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
}

/** The six event kinds of the progress log. Payload shapes are documented in backend/SCHEMA.md. */
export type ProgressKind = 'lesson_completed' | 'quiz_answer' | 'hint_opened' | 'problem_attempt' | 'srs_review' | 'minutes';

export interface SessionTokens {
  access_token: string;
  refresh_token: string;
}
