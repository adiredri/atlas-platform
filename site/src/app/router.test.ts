import { describe, expect, it } from 'vitest';
import { isInternalPath } from '@/ui';
import { matchRoute, normalizePath, type RouteDef } from './router';

const c = {} as RouteDef['component'];
const def = (path: string): RouteDef => ({ path, area: null, title: 't', component: c });

describe('path routing', () => {
  const defs = [def('/'), def('/ui'), def('/lesson/:id'), def('/lesson/new'), def('/u/:username')];

  it('matches static paths and passes params', () => {
    expect(matchRoute('/ui', defs)?.def.path).toBe('/ui');
    expect(matchRoute('/lesson/m05-l3', defs)?.params).toEqual({ id: 'm05-l3' });
    expect(matchRoute('/u/adir', defs)?.params).toEqual({ username: 'adir' });
  });

  it('prefers a static route over a parameterised one', () => {
    expect(matchRoute('/lesson/new', defs)?.def.path).toBe('/lesson/new');
  });

  it('ignores a trailing slash', () => {
    expect(normalizePath('/ui/')).toBe('/ui');
    expect(normalizePath('/')).toBe('/');
    expect(matchRoute('/ui/', defs)?.def.path).toBe('/ui');
  });

  it('returns null for unknown paths', () => {
    expect(matchRoute('/nope', defs)).toBeNull();
    expect(matchRoute('/lesson', defs)).toBeNull();
  });

  it('only treats real site paths as internal links', () => {
    expect(isInternalPath('/lesson/m05-l3')).toBe(true);
    expect(isInternalPath('/')).toBe(true);
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', 'lesson/x', '', '/a b']) {
      expect(isInternalPath(bad), bad).toBe(false);
    }
  });
});
