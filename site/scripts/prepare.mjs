#!/usr/bin/env node
/*
  Prepares the generated inputs of the site build. Runs before `vite build` (npm "prebuild") and,
  with --fixtures, before the Playwright suite.

    node scripts/prepare.mjs             course content JSON -> public/content, engine assets -> public/engines
    node scripts/prepare.mjs --fixtures  the golden examples (course/examples) -> .cache/content-examples

  Both outputs are git-ignored. The content comes from the Python pipeline in tools/course_ci, which
  needs python3 and the packages in requirements-course.txt and requirements-course-python.txt (pandas, for the Python problem checker); when they are missing a virtualenv is made
  in .cache/venv. Escape hatches: SKIP_CONTENT=1, SKIP_ENGINES=1 (a faster local build without them).
*/
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(site, '..');
const fixtures = process.argv.includes('--fixtures');

function run(cmd, args, cwd, quiet = false) {
  const r = spawnSync(cmd, args, { cwd, stdio: quiet ? 'ignore' : 'inherit' });
  return r.status === 0;
}

function findPython() {
  const venvPy = join(site, '.cache', 'venv', 'bin', 'python');
  const probe = 'import yaml, jsonschema, referencing, duckdb, markdown_it, mdit_py_plugins, nh3, pandas';
  for (const py of [venvPy, process.env.PYTHON, 'python3', 'python'].filter(Boolean)) {
    if (run(py, ['-c', probe], repo, true)) return py;
  }
  const base = ['python3', 'python'].find((p) => run(p, ['--version'], repo, true));
  if (!base) throw new Error('python3 is needed to build the course content (tools/course_ci) and was not found.');
  console.log('[prepare] installing requirements-course.txt and requirements-course-python.txt into .cache/venv');
  mkdirSync(join(site, '.cache'), { recursive: true });
  if (!run(base, ['-m', 'venv', join(site, '.cache', 'venv')], repo)) throw new Error('could not create a virtualenv');
  if (!run(venvPy, ['-m', 'pip', 'install', '--disable-pip-version-check', '-q', '-r', 'requirements-course.txt', '-r', 'requirements-course-python.txt'], repo))
    throw new Error('pip install -r requirements-course.txt -r requirements-course-python.txt failed');
  return venvPy;
}

function content(args, label) {
  console.log(`[prepare] ${label}`);
  const py = findPython();
  if (!run(py, ['-m', 'tools.course_ci', 'build', ...args], repo)) throw new Error('the content build failed (see the validator messages above)');
}

if (fixtures) {
  content(['--root', 'course/examples', '--out', join(site, '.cache', 'content-examples')], 'golden examples -> .cache/content-examples');
} else {
  if (process.env.SKIP_CONTENT) console.log('[prepare] SKIP_CONTENT set, not building the course content');
  else content(['--out', join(site, 'public', 'content')], 'course content -> public/content');

  if (process.env.SKIP_ENGINES) console.log('[prepare] SKIP_ENGINES set, not building the engine assets');
  else {
    console.log('[prepare] engine assets -> public/engines');
    const engines = join(site, 'src', 'engines');
    if (!existsSync(join(engines, 'node_modules')) && !run('npm', ['ci', '--no-audit', '--no-fund'], engines))
      throw new Error('npm ci in src/engines failed');
    if (!run('node', ['scripts/prepare-assets.mjs'], engines)) throw new Error('prepare-assets failed');
  }
}
