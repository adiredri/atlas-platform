import { describe, expect, it } from 'vitest';
import { indexOrg } from './data';
import type { Meeting, OrgItem } from './types';

describe('indexOrg', () => {
  it('fills the optional fields of a meeting that does not declare documents or a repo example', () => {
    const bare = { id: 'meeting:retro', kind: 'meeting', slug: 'retro', en: 'Retro', he: 'רטרו', purpose: 'p', participants: 'x', minutes: '60', bring: [], how_to_run: [], phrases: [], pitfalls: [], data_angle: 'd' };
    const org = indexOrg([bare as unknown as OrgItem]);
    const m: Meeting = org.meetings[0]!;
    expect(m.documents).toEqual([]);
    expect(m.repo).toBeNull();
  });
});
