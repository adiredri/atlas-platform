export interface WeekRow {
  user_id: string;
  minutes: number;
  lessons: number;
  problems: number;
  points: number;
}
export interface BoardEntry extends WeekRow {
  rank: number;
  me: boolean;
}

/**
 * The weekly board among friends: points first (the spec's formula is computed on the server), then minutes, then a stable order.
 * Equal scores share a rank, so a late joiner can tie for first. People with no row yet this week still appear, with zeros,
 * as long as the caller says who is on the board: `ids` are me and my friends who let me see them.
 */
export function buildBoard(rows: readonly WeekRow[], ids: readonly string[], me: string): BoardEntry[] {
  const byId = new Map(rows.map((r) => [r.user_id, r]));
  const all: WeekRow[] = ids.map((id) => byId.get(id) ?? { user_id: id, minutes: 0, lessons: 0, problems: 0, points: 0 });
  all.sort((a, b) => b.points - a.points || b.minutes - a.minutes || a.user_id.localeCompare(b.user_id));
  const out: BoardEntry[] = [];
  all.forEach((r, i) => {
    const prev = out[i - 1];
    const tied = prev && prev.points === r.points && prev.minutes === r.minutes;
    out.push({ ...r, rank: tied ? prev.rank : i + 1, me: r.user_id === me });
  });
  return out;
}
