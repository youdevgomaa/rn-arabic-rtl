import { lineAt } from './files.mjs';

const PLURAL_KEY = /^(.+)_(zero|one|two|few|many|other)$/;
/** i18next also reads _zero, but it is optional: 0 falls back to _other. */
const REQUIRED_FORMS = ['one', 'two', 'few', 'many', 'other'];
const REPORTED_ORDER = ['zero', ...REQUIRED_FORMS];
const PLURAL_POLYFILL = /intl-pluralrules/;
const USD_FORMAT = /\bcurrency:\s*['"]USD['"]/g;
const MONEY_FORMATTER = /NumberFormat|toLocaleString|style:\s*['"]currency['"]/;
/** How far from `currency: 'USD'` to look for the call that formats it. */
const FORMATTER_WINDOW = 200;
const USD_SYMBOL_FIX = /US\\?\$/;

/** Collects plural forms per key: { "cart.items": Set(one, other) }. */
function collectPlurals(node, prefix = '') {
  if (node === null || typeof node !== 'object') return [];
  const byKey = Map.groupBy(
    Object.keys(node).map((key) => PLURAL_KEY.exec(key)).filter((match) => match && !match[1].endsWith('_ordinal')),
    ([, key]) => key,
  );
  const groups = [...byKey].map(([key, matches]) => ({
    name: `${prefix}${key}`,
    key,
    forms: new Set(matches.map(([, , form]) => form)),
  }));
  const nested = Object.entries(node).flatMap(([key, value]) => collectPlurals(value, `${prefix}${key}.`));
  // A lone "_one" is probably just a name such as "step_one".
  return [...groups.filter(({ forms: found }) => found.has('other') || found.size > 1), ...nested];
}

function parseArabic(file) {
  try {
    return { file, plurals: collectPlurals(JSON.parse(file.raw)), error: null };
  } catch (error) {
    return { file, plurals: [], error };
  }
}

function lineOfPlural(file, { key, forms }) {
  const [firstForm] = forms;
  return lineAt(file, Math.max(0, file.raw.indexOf(`"${key}_${firstForm}"`)));
}

function invalidJson({ file, error }) {
  if (!error) return [];
  return [{
    rule: 'invalid-json',
    severity: 'error',
    file: file.path,
    line: 1,
    message: `Cannot read this Arabic file: ${error.message}`,
    fix: 'Fix the JSON, then run the check again.',
  }];
}

function missingForms({ file, plurals }) {
  return plurals
    .filter(({ forms }) => REQUIRED_FORMS.some((form) => !forms.has(form)))
    .map((plural) => ({
      rule: 'arabic-plurals',
      severity: 'warning',
      file: file.path,
      line: lineOfPlural(file, plural),
      message: `${plural.name} has no ${REPORTED_ORDER.filter((form) => !plural.forms.has(form)).join(', ')} form.`,
      fix: 'Arabic has six plural forms. Missing ones fall back to "other", which reads as a grammar mistake.',
    }));
}

function pluralPolyfill(parsed, { dependencies, sources }) {
  const first = parsed.find(({ plurals }) => plurals.length > 0);
  if (!first || !dependencies.i18next) return [];
  if (sources.some(({ code }) => PLURAL_POLYFILL.test(code))) return [];
  return [{
    rule: 'plural-polyfill',
    severity: 'error',
    file: first.file.path,
    line: lineOfPlural(first.file, first.plurals[0]),
    message: 'Hermes on iOS has no Intl.PluralRules, so i18next only uses "one" and "other" there.',
    fix: 'Import @formatjs/intl-pluralrules/polyfill.js and its en and ar locale data before i18next starts.',
  }];
}

function isFormatted({ code }, { index }) {
  return MONEY_FORMATTER.test(code.slice(Math.max(0, index - FORMATTER_WINDOW), index + FORMATTER_WINDOW));
}

function currencySymbol({ sources, arabicFiles }) {
  if (arabicFiles.length === 0 || sources.some(({ code }) => USD_SYMBOL_FIX.test(code))) return [];
  return sources.flatMap((source) =>
    [...source.code.matchAll(USD_FORMAT)].filter((match) => isFormatted(source, match)).map((match) => ({
      rule: 'currency-symbol',
      severity: 'warning',
      file: source.path,
      line: lineAt(source, match.index),
      message: 'Arabic locales format USD as "US$", which shows up as "$US" inside right-to-left text.',
      fix: "Add .replace(/US\\$/g, '$') to the formatted price.",
    })),
  );
}

export function checkArabic(project) {
  const parsed = project.arabicFiles.map(parseArabic);
  return [
    ...parsed.flatMap(invalidJson),
    ...parsed.flatMap(missingForms),
    ...pluralPolyfill(parsed, project),
    ...currencySymbol(project),
  ];
}
