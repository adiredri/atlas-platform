import type { FriendshipRow, Person } from '../types';

export interface FriendLists {
  /** ids of accepted friends */
  friends: string[];
  /** requests waiting for me to answer */
  incoming: FriendshipRow[];
  /** requests I sent that are not answered yet */
  outgoing: FriendshipRow[];
}

export const otherSide = (row: Pick<FriendshipRow, 'requester' | 'addressee'>, me: string): string => (row.requester === me ? row.addressee : row.requester);

export function splitFriendships(rows: readonly FriendshipRow[], me: string): FriendLists {
  const out: FriendLists = { friends: [], incoming: [], outgoing: [] };
  for (const r of rows) {
    if (r.requester !== me && r.addressee !== me) continue;
    if (r.status === 'accepted') out.friends.push(otherSide(r, me));
    else if (r.addressee === me) out.incoming.push(r);
    else out.outgoing.push(r);
  }
  return out;
}

/** A search box accepts any case and a leading @; usernames are lowercase `a-z 0-9 _`, 3 to 20 characters. */
export function normalizeUsername(input: string): string {
  return input.trim().replace(/^@+/, '').toLowerCase();
}
export const isUsernameQuery = (q: string): boolean => /^[a-z0-9_]{1,20}$/.test(q);

/** How a search result relates to me, so the button says the right thing. */
export type Relation = 'self' | 'friend' | 'sent' | 'received' | 'none';
export function relationOf(person: Pick<Person, 'id'>, me: string, lists: FriendLists): Relation {
  if (person.id === me) return 'self';
  if (lists.friends.includes(person.id)) return 'friend';
  if (lists.outgoing.some((r) => r.addressee === person.id)) return 'sent';
  if (lists.incoming.some((r) => r.requester === person.id)) return 'received';
  return 'none';
}

export const displayName = (p: Pick<Person, 'display_name' | 'username'> | undefined | null): string => p?.display_name?.trim() || p?.username || 'חבר';
