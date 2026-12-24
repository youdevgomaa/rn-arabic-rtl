import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checkProject } from '../scripts/lib/check.mjs';
import { makeProject, WEB_APP } from './helpers.mjs';

const POLYFILL = { 'src/polyfill.ts': "import '@formatjs/intl-pluralrules/polyfill.js';" };
const ALL_FORMS = { n_zero: '0', n_one: '1', n_two: '2', n_few: '3', n_many: '11', n_other: '100' };

const rulesFor = (root) => checkProject(root).findings.map((finding) => finding.rule);
const findingsFor = (t, files, pkg) => checkProject(makeProject(t, files, pkg)).findings;

test('reports nothing for a clean project', (t) => {
  const root = makeProject(t, { 'src/a.tsx': "const s = { flexDirection: 'row', marginStart: 8 };" });
  const result = checkProject(root);
  assert.deepEqual(result.findings, []);
  assert.equal(result.filesScanned, 1);
});

test('reports file, line and severity', (t) => {
  const [finding] = findingsFor(t, { 'src/a.tsx': "\n\nconst d = isRTL ? 'row-reverse' : 'row';" });
  assert.equal(finding.rule, 'double-flip');
  assert.equal(finding.file, 'src/a.tsx');
  assert.equal(finding.line, 3);
  assert.equal(finding.severity, 'warning');
});

test('double-flip: catches I18nManager.isRTL and a ternary split over lines', (t) => {
  const code = "const d = I18nManager.isRTL\n  ? 'row-reverse'\n  : 'row';";
  assert.deepEqual(rulesFor(makeProject(t, { 'a.tsx': code })), ['double-flip']);
});

test('double-flip: catches textAlign swapped by hand', (t) => {
  const code = "const s = { textAlign: isRTL ? 'right' : 'left' };";
  const [finding] = findingsFor(t, { 'a.tsx': code });
  assert.equal(finding.rule, 'double-flip');
  assert.match(finding.message, /textAlign/);
});

test('double-flip: textAlign on an input style is correct, because TextInput does not swap sides', (t) => {
  const code = "const s = {\n  inputText: {\n    fontSize: 16,\n    textAlign: isRTL ? 'right' : 'left',\n  },\n};";
  assert.deepEqual(rulesFor(makeProject(t, { 'a.tsx': code })), []);
});

test('double-flip: silent for an inline textAlign on a TextInput, not on a Text', (t) => {
  const style = "style={[styles.a, { textAlign: isRtl ? 'right' : 'left' }]}";
  const code = `<TextInput\n  value={v}\n  onChangeText={(x) => set(x)}\n  ${style}\n/>\n<Text ${style}>x</Text>`;
  assert.deepEqual(findingsFor(t, { 'a.tsx': code }).map(({ line }) => line), [6]);
});

test('double-flip and no-reload: silent when the app locks native layout to left-to-right', (t) => {
  const root = makeProject(t, {
    'index.js': 'I18nManager.allowRTL(false);\nI18nManager.forceRTL(false);',
    'a.tsx': "const s = { flexDirection: isRTL ? 'row-reverse' : 'row', textAlign: isRTL ? 'right' : 'left' };",
  });
  assert.deepEqual(rulesFor(root), []);
});

test('unmirrored-icon: silent for an icon picked by language, but not for its neighbour', (t) => {
  const code = [
    "import { Ionicons } from '@expo/vector-icons';",
    '<Ionicons name={i18n.locale === "ar" ? "arrow-back-outline" : "arrow-forward-outline"} />',
    '<Ionicons name="chevron-forward" />',
  ].join('\n');
  assert.deepEqual(findingsFor(t, { 'a.tsx': code }).map(({ line }) => line), [3]);
});

test('rtl-ok silences a finding on the same line or the line above', (t) => {
  const line = "const d = isRtl ? 'row-reverse' : 'row';";
  const root = makeProject(t, { 'a.tsx': `${line} // rtl-ok: OTP boxes`, 'b.tsx': `// rtl-ok: keypad\n${line}` });
  assert.deepEqual(rulesFor(root), []);
});

test('ignores code in comments, node_modules and test files', (t) => {
  const line = "const d = isRtl ? 'row-reverse' : 'row';";
  const root = makeProject(t, {
    'a.tsx': `// ${line}\n/* ${line} */`,
    'node_modules/x/a.tsx': line,
    'src/__tests__/a.tsx': line,
    'src/a.test.tsx': line,
  });
  assert.deepEqual(rulesFor(root), []);
});

test('scans src/build but not generated folders at the project root', (t) => {
  const line = "const d = isRtl ? 'row-reverse' : 'row';";
  const root = makeProject(t, { 'src/build/a.tsx': line, 'build/a.tsx': line, 'android/a.js': line, 'dist/a.js': line });
  assert.deepEqual(checkProject(root).findings.map(({ file }) => file), ['src/build/a.tsx']);
});

test('physical-style: flagged when the project targets web', (t) => {
  const code = "const s = {\n  marginLeft: 8,\n  borderTopRightRadius: 4,\n  textAlign: 'left',\n  left: 12,\n};";
  assert.equal(findingsFor(t, { 'a.tsx': code }, WEB_APP).filter((f) => f.rule === 'physical-style').length, 4);
});

test('physical-style: silent on native-only projects, where React Native mirrors it', (t) => {
  assert.deepEqual(rulesFor(makeProject(t, { 'a.tsx': 'const s = { marginLeft: 8 };' })), []);
});

test('physical-style: silent when left and right match', (t) => {
  const code = 'const s = { position: "absolute", left: 0, right: 0 };\nconst p = {\n  paddingLeft: 8,\n  paddingRight: 8,\n};';
  assert.deepEqual(rulesFor(makeProject(t, { 'a.tsx': code }, WEB_APP)), []);
});

test('unmirrored-icon: arrow drawn from an icon library with no mirroring in the file', (t) => {
  const code = "import { Feather } from '@expo/vector-icons';\n<Feather name=\"chevron-right\" size={20} />";
  const [finding] = findingsFor(t, { 'a.tsx': code });
  assert.equal(finding.rule, 'unmirrored-icon');
  assert.equal(finding.severity, 'error');
  assert.match(finding.message, /same way in both directions/);
  assert.equal(finding.line, 2);
});

test('unmirrored-icon: catches Lucide components', (t) => {
  const code = "import { ArrowLeft } from 'lucide-react-native';\nexport const B = () => <ArrowLeft size={20} />;";
  assert.deepEqual(rulesFor(makeProject(t, { 'a.tsx': code })), ['unmirrored-icon']);
});

test('unmirrored-icon: silent when the file mirrors icons or uses a wrapper', (t) => {
  const root = makeProject(t, {
    'icon.tsx': "import Feather from '@expo/vector-icons/Feather';\nconst D = ['arrow-left'];\nconst s = { transform: [{ scaleX: -1 }] };",
    'b.tsx': "import { Icon } from '@/ui/icon';\n<Icon name=\"arrow-left\" />",
  });
  assert.deepEqual(rulesFor(root), []);
});

test('fixed-translate-x: flagged unless the file knows the direction', (t) => {
  const root = makeProject(t, {
    'a.tsx': 'const s = { transform: [{ translateX: 20 }] };',
    'b.tsx': 'const s = { transform: [{ translateX: isRtl ? -20 : 20 }] };',
    'c.tsx': 'const s = { transform: [{ translateX: 0 }] };',
  });
  const { findings } = checkProject(root);
  assert.deepEqual(findings.map((f) => [f.rule, f.file]), [['fixed-translate-x', 'a.tsx']]);
});

test('no-reload: forceRTL with no reload anywhere in the project', (t) => {
  const code = 'I18nManager.forceRTL(true);';
  assert.deepEqual(rulesFor(makeProject(t, { 'a.ts': code })), ['no-reload']);
  assert.deepEqual(rulesFor(makeProject(t, { 'a.ts': code, 'b.ts': 'Updates.reloadAsync();' })), []);
});

test('rtl-disabled: supportsRTL false in app.json', (t) => {
  const app = JSON.stringify({ expo: { plugins: [['expo-localization', { supportsRTL: false }]] } }, null, 2);
  const [finding] = findingsFor(t, { 'app.json': app });
  assert.equal(finding.rule, 'rtl-disabled');
  assert.equal(finding.severity, 'error');
  assert.ok(finding.line > 1);
});

test('arabic-plurals: lists the missing forms', (t) => {
  const root = makeProject(t, { ...POLYFILL, 'src/locales/ar/shop.json': '{\n  "cart": {\n    "n_one": "1",\n    "n_other": "2"\n  }\n}' });
  const { findings } = checkProject(root);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].rule, 'arabic-plurals');
  assert.equal(findings[0].line, 3);
  assert.match(findings[0].message, /cart\.n.*zero, two, few, many/);
});

test('arabic-plurals: silent for complete Arabic and for English', (t) => {
  const root = makeProject(t, {
    ...POLYFILL,
    'locales/ar.json': JSON.stringify(ALL_FORMS),
    'locales/en.json': JSON.stringify({ n_one: '1', n_other: '2' }),
  });
  assert.deepEqual(rulesFor(root), []);
});

test('arabic-plurals: zero is optional and a lone _one key is not a plural', (t) => {
  const { n_zero: _unused, ...withoutZero } = ALL_FORMS;
  const root = makeProject(t, { ...POLYFILL, 'locales/ar-EG.json': JSON.stringify({ ...withoutZero, step_one: 'x' }) });
  assert.deepEqual(rulesFor(root), []);
});

test('plural-polyfill: Arabic plurals with i18next and no Intl.PluralRules polyfill', (t) => {
  assert.deepEqual(rulesFor(makeProject(t, { 'locales/ar.json': JSON.stringify(ALL_FORMS) })), ['plural-polyfill']);
});

test('currency-symbol: USD formatting without a US$ fix, only when the app has Arabic', (t) => {
  const code = "new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' }).format(1)";
  const arabic = { 'locales/ar.json': '{"a":"b"}' };
  assert.deepEqual(rulesFor(makeProject(t, { ...arabic, 'a.ts': code })), ['currency-symbol']);
  assert.deepEqual(rulesFor(makeProject(t, { ...arabic, 'a.ts': `${code}.replace(/US\\$/g, '$')` })), []);
  assert.deepEqual(rulesFor(makeProject(t, { 'a.ts': code })), []);
});

test('invalid-json: reports a broken Arabic file instead of crashing', (t) => {
  assert.deepEqual(rulesFor(makeProject(t, { 'locales/ar.json': '{ "a": ' })), ['invalid-json']);
});

test('errors come before warnings', (t) => {
  const root = makeProject(t, { 'a.tsx': "const d = isRtl ? 'row-reverse' : 'row';", 'z.ts': 'I18nManager.forceRTL(true);' });
  assert.deepEqual(rulesFor(root), ['no-reload', 'double-flip']);
});
