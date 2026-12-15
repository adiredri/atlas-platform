import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

const script = new URL('./vercel-ignore.sh', import.meta.url).pathname;
const TAG = '[' + 'deploy' + ']'; // built here so this file itself never carries the tag
const run = (ref, message) =>
  spawnSync('bash', [script], { env: { PATH: process.env.PATH, VERCEL_GIT_COMMIT_REF: ref, VERCEL_GIT_COMMIT_MESSAGE: message } }).status;

test('builds only a main commit that carries the deploy tag', () => {
  assert.equal(run('main', `Site: new lesson page ${TAG}`), 1);
  assert.equal(run('main', `${TAG} Site: new lesson page\n\nbody`), 1);
});
test('skips main without the tag', () => assert.equal(run('main', 'Site: new lesson page'), 0));
test('skips every other branch, tag or not', () => {
  assert.equal(run('claude/project-thread-x', `wip ${TAG}`), 0);
  assert.equal(run('feature', 'wip'), 0);
});
test('skips when Vercel gives no git information', () => assert.equal(spawnSync('bash', [script], { env: { PATH: process.env.PATH } }).status, 0));
