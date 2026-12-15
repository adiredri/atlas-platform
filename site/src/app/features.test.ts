import { describe, expect, it } from 'vitest';
import { buildRegistry, type FeatureManifest } from './features';
import type { RouteDef } from './router';

const comp = {} as RouteDef['component'];
const route = (path: string): RouteDef => ({ path, area: null, title: 't', component: comp });
const Slot = () => null;

describe('feature registry', () => {
  it('merges routes, search providers and slots from every manifest', () => {
    const a: FeatureManifest = { id: 'a', routes: [route('/a')], search: [{ id: 's1', group: 'g', search: () => [] }], slots: { accountMenu: Slot } };
    const b: FeatureManifest = { id: 'b', routes: [route('/b/:id')], slots: { notifications: Slot } };
    const r = buildRegistry([a, b]);
    expect(r.routes).toHaveLength(2);
    expect(r.providers).toHaveLength(1);
    expect(Object.keys(r.slots).sort()).toEqual(['accountMenu', 'notifications']);
  });

  it('collects search-miss handlers and overlays from any number of features', () => {
    const miss = () => {};
    const a: FeatureManifest = { id: 'a', routes: [], onSearchMiss: miss, overlay: Slot };
    const b: FeatureManifest = { id: 'b', routes: [], overlay: Slot };
    const r = buildRegistry([a, b]);
    expect(r.searchMissHandlers).toEqual([miss]);
    expect(r.overlays).toHaveLength(2);
  });

  it('fails when two features claim the same route', () => {
    const a: FeatureManifest = { id: 'a', routes: [route('/x')] };
    const b: FeatureManifest = { id: 'b', routes: [route('/x')] };
    expect(() => buildRegistry([a, b])).toThrow(/claimed by both/);
  });

  it('fails when two features claim the same slot', () => {
    const a: FeatureManifest = { id: 'a', routes: [], slots: { accountMenu: Slot } };
    const b: FeatureManifest = { id: 'b', routes: [], slots: { accountMenu: Slot } };
    expect(() => buildRegistry([a, b])).toThrow(/Slot "accountMenu"/);
  });

  it('rejects a route that is not a path', () => {
    expect(() => buildRegistry([{ id: 'c', routes: [route('lesson')] }])).toThrow(/does not start with/);
  });
});
