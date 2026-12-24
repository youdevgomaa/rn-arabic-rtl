import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { makeProject } from './helpers.mjs';

const CLI = fileURLToPath(new URL('../scripts/rtl-check.mjs', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });

test('exits 0 and says so when clean', (t) => {
  const result = run(makeProject(t, { 'a.tsx': 'const a = 1;' }));
  assert.equal(result.status, 0);
  assert.match(result.stdout, /No RTL problems found/);
});

test('exits 1 on errors and prints file:line and the fix', (t) => {
  const result = run(makeProject(t, { 'src/a.ts': 'I18nManager.forceRTL(true);' }));
  assert.equal(result.status, 1);
  assert.match(result.stdout, /src\/a\.ts:1/);
  assert.match(result.stdout, /Fix:/);
  assert.match(result.stdout, /1 error, 0 warnings/);
});

test('exits 0 when there are only warnings', (t) => {
  assert.equal(run(makeProject(t, { 'a.tsx': "isRtl ? 'row-reverse' : 'row'" })).status, 0);
});

test('--json prints machine-readable output', (t) => {
  const result = run(makeProject(t, { 'a.ts': 'I18nManager.forceRTL(true);' }), '--json');
  assert.equal(JSON.parse(result.stdout).findings[0].rule, 'no-reload');
});

test('exits 2 for a bad path, a non React Native folder and an unknown flag', (t) => {
  assert.equal(run('/definitely/not/here').status, 2);
  const web = run(makeProject(t, {}, { dependencies: { next: '16' } }));
  assert.equal(web.status, 2);
  assert.match(web.stderr, /react-native/);
  assert.equal(run('--nope').status, 2);
});

test('--help prints usage', () => {
  const result = run('--help');
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Usage/);
});
