import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { checkProject } from '../scripts/lib/check.mjs';
import { makeProject, WEB_APP } from './helpers.mjs';

const FLIP = "const d = isRTL ? 'row-reverse' : 'row';";
const VECTOR = "import { MaterialIcons } from '@expo/vector-icons';\n";
const rules = (t, files, pkg) => checkProject(makeProject(t, files, pkg)).findings.map(({ rule }) => rule);

test('a language toggle that calls forceRTL(true) and forceRTL(false) is native mirroring', (t) => {
  const toggle = 'if (ar) { I18nManager.forceRTL(true); } else { I18nManager.allowRTL(false); I18nManager.forceRTL(false); }';
  assert.deepEqual(rules(t, { 'a.ts': toggle, 'b.tsx': FLIP }).toSorted(), ['double-flip', 'no-reload', 'no-reload']);
});

test('reads a root lib folder', (t) => {
  const files = { 'a.ts': 'I18nManager.forceRTL(true);', 'lib/i18n.ts': 'Updates.reloadAsync();' };
  assert.deepEqual(rules(t, files), []);
});

test('a ternary hides an icon only when it depends on direction or language', (t) => {
  assert.deepEqual(rules(t, { 'a.tsx': `${VECTOR}<I name={open ? 'chevron-down' : 'chevron-forward'} />` }), ['unmirrored-icon']);
  assert.deepEqual(rules(t, { 'a.tsx': `${VECTOR}<I name={lang === 'ar' ? 'arrow-back' : 'arrow-forward'} />` }), []);
});

test('JSX text that looks like a comment does not hide code', (t) => {
  assert.deepEqual(rules(t, { 'a.tsx': `<Text>accept image/*</Text>\n${FLIP}\n/* end */` }), ['double-flip']);
  const url = '<Text>https://x.com</Text><View style={{ transform: [{ translateX: 20 }] }} />';
  assert.deepEqual(rules(t, { 'a.tsx': url }), ['fixed-translate-x']);
});

test('currency in plain data is not a formatting bug', (t) => {
  assert.deepEqual(rules(t, { 'locales/ar.json': '{"a":"b"}', 'a.ts': "api.pay({ amount: 5, currency: 'USD' })" }), []);
});

test('ordinal keys and a byte order mark are fine', (t) => {
  assert.deepEqual(rules(t, { 'locales/ar.json': '\ufeff{"place_ordinal_other":"x"}' }), []);
});

test('recognises Material names and Lucide Icon suffixes, but not two-way arrows', (t) => {
  for (const name of ['arrow-back-ios', 'keyboard-arrow-right', 'navigate-next']) {
    assert.deepEqual(rules(t, { 'a.tsx': `${VECTOR}<I name="${name}" />` }), ['unmirrored-icon'], name);
  }
  assert.deepEqual(rules(t, { 'a.tsx': `${VECTOR}<I name="arrow-left-right" />` }), []);
  const lucide = "import { ChevronRightIcon } from 'lucide-react-native';\n<ChevronRightIcon />";
  assert.deepEqual(rules(t, { 'a.tsx': lucide }), ['unmirrored-icon']);
});

test('skips an unreadable folder and says so', { skip: process.getuid?.() === 0 }, (t) => {
  const root = makeProject(t, { 'a.tsx': FLIP, 'secret/b.tsx': FLIP });
  chmodSync(join(root, 'secret'), 0o000);
  const { findings, skipped } = checkProject(root);
  chmodSync(join(root, 'secret'), 0o755);
  assert.equal(findings.length, 1);
  assert.deepEqual(skipped.map(({ path }) => path), ['secret']);
});

test('skips a file over 1 MB and says so', (t) => {
  const { skipped } = checkProject(makeProject(t, { 'big.js': `const s = \`${'x'.repeat(1_100_000)}\`;` }));
  assert.deepEqual(skipped.map(({ path }) => path), ['big.js']);
});

test('follows linked folders once, even in a loop', (t) => {
  const root = makeProject(t, { '.shared/a.tsx': FLIP });
  symlinkSync(join(root, '.shared'), join(root, 'src'));
  symlinkSync(root, join(root, '.shared', 'loop'));
  assert.equal(checkProject(root).findings.length, 1);
});

test('reports a broken link instead of crashing', (t) => {
  const root = makeProject(t, {});
  symlinkSync(join(root, 'gone'), join(root, 'src'));
  assert.equal(checkProject(root).skipped.length, 1);
});

test('stays fast with thousands of findings and keys', (t) => {
  const plurals = Object.fromEntries(Array.from({ length: 8000 }, (_, i) => [`key${i}_other`, 'x']));
  const root = makeProject(t, { 'a.tsx': `${FLIP}\n`.repeat(8000) });
  mkdirSync(join(root, 'locales'));
  writeFileSync(join(root, 'locales/ar.json'), JSON.stringify(plurals, null, 1));
  const start = performance.now();
  checkProject(root);
  assert.ok(performance.now() - start < 1500);
});

test('negated direction is not reported, a conditional style is', (t) => {
  assert.deepEqual(rules(t, { 'a.tsx': "const d = !I18nManager.isRTL ? 'row-reverse' : 'row';" }), []);
  assert.deepEqual(rules(t, { 'a.tsx': "const s = [a, isRTL && { flexDirection: 'row-reverse' }];" }), ['double-flip']);
});

test('web apps: types are ignored and the textAlign advice does not trigger another rule', (t) => {
  assert.deepEqual(rules(t, { 'a.ts': 'type P = { left: number; };' }, WEB_APP), []);
  const root = makeProject(t, { 'a.tsx': "const title = { textAlign: isRTL ? 'right' : 'left' };" }, WEB_APP);
  assert.match(checkProject(root).findings[0].fix, /'start'/);
});
