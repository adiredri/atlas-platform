// Row shapes of the social tables (backend/SCHEMA.md). Only the columns this feature reads.

export interface Person {
  id: string;
  username: string;
  display_name: string;
  avatar: string;
}

export interface FriendshipRow {
  id: string;
  requester: string;
  addressee: string;
  status: 'pending' | 'accepted';
  created_at: string;
}

export type FeedKind = 'lesson_completed' | 'module_completed' | 'problem_solved' | 'streak_milestone';
export interface FeedRow {
  id: number;
  user_id: string;
  kind: FeedKind;
  ref_id: string | null;
  meta: Record<string, unknown>;
  created_at: string;
}

export interface KudosRow {
  feed_id: number;
  from_user: string;
  to_user: string;
}

export type ChallengeKind = 'send' | 'race' | 'weekly';
export interface ChallengeRow {
  id: string;
  kind: ChallengeKind;
  problem_id: string;
  created_by: string | null;
  title: string | null;
  status: 'open' | 'finished' | 'cancelled';
  week_start: string | null;
  time_limit_s: number | null;
  created_at: string;
  finished_at: string | null;
}

export type EntryStatus = 'invited' | 'accepted' | 'declined' | 'finished';
export interface EntryRow {
  challenge_id: string;
  user_id: string;
  status: EntryStatus;
  attempts: number;
  passed: boolean;
  solve_ms: number | null;
  started_at: string | null;
  finished_at: string | null;
}

export interface SolutionRow {
  challenge_id: string;
  user_id: string;
  code: string;
  lang: 'sql' | 'python' | null;
}

export interface ThreadRow {
  id: string;
  kind: 'content' | 'direct';
  ref_kind: 'lesson' | 'problem' | null;
  ref_id: string | null;
  direct_key: string | null;
}

/** What a message carries besides its text. Always rendered as text. */
export interface MessageMeta {
  spoiler?: boolean;
  quote?: { text: string };
  card?: { kind: 'lesson' | 'problem'; id: string };
}
export interface MessageRow {
  id: number;
  thread_id: string;
  sender_id: string;
  parent_id: number | null;
  body: string;
  meta: MessageMeta;
  created_at: string;
}

export interface GoalRow {
  id: string;
  created_by: string;
  partner_id: string;
  title: string;
  target_kind: 'module' | 'lesson' | 'problem' | 'custom';
  target_ref: string | null;
  due_on: string | null;
  status: 'pending' | 'active' | 'done';
  created_at: string;
}
