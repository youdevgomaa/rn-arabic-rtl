import { lineAt } from './files.mjs';

const KNOWS_DIRECTION = /\b(isRtl|isRTL|I18nManager|MirrorInRtl|useRtl|mirror\w*)\b|scaleX/;
const ICON_LIBRARY = /from\s+['"](@expo\/vector-icons|react-native-vector-icons|@react-native-vector-icons|lucide-react-native)/;
const ICON_NAME = 
  /['"]((?:(?:ios|md|keyboard)-)?(?:arrow|chevron|caret)-(?:left|right|back|forward)(?!-(?:left|right))(?:-[a-z]+)*|navigate-(?:next|before))['"]/g;
const LUCIDE_TAG = /<((?:Arrow|Chevron)(?:Left|Right)(?:Icon)?)\b/g;
const DOUBLE_FLIP = 
  /(?<!!\s*(?:[\w.]+\.)?)\bisRTL\s*(?:\?\s*['"]row-reverse['"]\s*:\s*['"]row['"]|&&\s*\{\s*flexDirection:\s*['"]row-reverse['"])/gi;
const DOUBLE_TEXT_ALIGN = /\btextAlign:\s*(?:[\w.]+\.)?isRTL\s*\?\s*['"]right['"]\s*:\s*['"]left['"]/gi;
/** An icon pair chosen by a condition, such as `isArabic ? 'arrow-back' : 'arrow-forward'`. */
const ICON_CHOICE = /([^?;\n]{1,80})\?\s*['"][\w-]+['"]\s*:\s*['"][\w-]+['"]/g;
const DIRECTION_WORD = /rtl|arabic|locale|lang|direction|\bar\b|\bdir\b/i;
const TYPE_ANNOTATION = /^(number|string|boolean|DimensionValue)\b/;
const TRANSLATE_X = /\btranslateX:\s*(-?\d+(?:\.\d+)?)/g;
const PHYSICAL_TEXT_ALIGN = /\btextAlign:\s*['"](left|right)['"]/g;
const PHYSICAL_KEY =
  /(?<![\w.])((?:margin|padding)(?:Left|Right)|border(?:Left|Right)(?:Width|Color|Style)|border(?:Top|Bottom)(?:Left|Right)Radius|left|right)\s*:\s*([^,;}\n]+)/g;
/** How far back to look for the style name or JSX tag a property belongs to. */
const CONTEXT_WINDOW = 800;
/** How far apart a left/right pair may be and still count as one style object. */
const PAIR_WINDOW = 160;

const swapSide = (name) =>
  name.replace(/left|right/i, (side) => ({ left: 'right', right: 'left', Left: 'Right', Right: 'Left' })[side]);

const LOGICAL_NAMES = { left: 'start', right: 'end', Left: 'Start', Right: 'End' };
const toLogical = (name) => name.replace(/left|right/i, (side) => LOGICAL_NAMES[side]);

/** `left: 0, right: 0` looks the same in both directions, so it is not worth reporting. */
function hasMatchingPair(code, match) {
  const [, name, value] = match;
  const nearby = code.slice(Math.max(0, match.index - PAIR_WINDOW), match.index + PAIR_WINDOW);
  const pairs = nearby.matchAll(new RegExp(`(?<![\\w.])${swapSide(name)}\\s*:\\s*([^,;}\\n]+)`, 'g'));
  return [...pairs].some((pair) => pair[1].trim() === value.trim());
}

const toFindings = (source, matches, describe) =>
  matches.map((match) => ({ file: source.path, line: lineAt(source, match.index), ...describe(match) }));

/** TextInput does not swap left and right on Android, so choosing the side by hand is correct there. */
function isInputStyle(code, index) {
  const before = code.slice(Math.max(0, index - CONTEXT_WINDOW), index);
  const styleName = /(\w+)\s*[:=]\s*\{[^{}]*$/.exec(before)?.[1] ?? '';
  const nearestTag = [...before.matchAll(/<([A-Z]\w*)/g)].at(-1)?.[1] ?? '';
  return /input/i.test(styleName) || /input/i.test(nearestTag);
}

function doubleFlip(source, { isMirroredInJs, dependencies }) {
  if (isMirroredInJs) return [];
  const side = dependencies['react-native-web'] ? 'start' : 'left';
  const textAligns = [...source.code.matchAll(DOUBLE_TEXT_ALIGN)].filter(
    ({ index }) => !isInputStyle(source.code, index),
  );
  return [
    ...toFindings(source, [...source.code.matchAll(DOUBLE_FLIP)], () => ({
      rule: 'double-flip',
      severity: 'warning',
      message: "'row' already mirrors in RTL, so 'row-reverse' turns it back to left-to-right.",
      fix: "Use flexDirection: 'row'. If it must stay left-to-right (OTP boxes, keypad), add // rtl-ok: reason.",
    })),
    ...toFindings(source, textAligns, () => ({
      rule: 'double-flip',
      severity: 'warning',
      message: "On <Text>, textAlign 'left' already means right in RTL, so this puts Arabic on the left.",
      fix: `Use textAlign: '${side}' for both. If the style is for a TextInput, it is correct: add // rtl-ok: input.`,
    })),
  ];
}

function physicalStyles(source, { dependencies }) {
  if (!dependencies['react-native-web']) return [];
  const keys = [...source.code.matchAll(PHYSICAL_KEY)].filter(
    (match) => !TYPE_ANNOTATION.test(match[2]) && !hasMatchingPair(source.code, match),
  );
  const describe = (from, to) => ({
    rule: 'physical-style',
    severity: 'warning',
    message: `${from} mirrors on iOS and Android but not on web.`,
    fix: `Use ${to}.`,
  });
  return [
    ...toFindings(source, keys, ([, name]) => describe(name, toLogical(name))),
    ...toFindings(source, [...source.code.matchAll(PHYSICAL_TEXT_ALIGN)], ([, side]) =>
      describe(`textAlign: '${side}'`, `textAlign: '${LOGICAL_NAMES[side]}' (React Native 0.88+), or leave it out`),
    ),
  ];
}

function unmirroredIcons(source) {
  if (!ICON_LIBRARY.test(source.code) || KNOWS_DIRECTION.test(source.code)) return [];
  const choices = [...source.code.matchAll(ICON_CHOICE)].filter(([, condition]) => DIRECTION_WORD.test(condition));
  const isChosen = ({ index }) =>
    choices.some((choice) => index >= choice.index && index < choice.index + choice[0].length);
  const names = [...source.code.matchAll(ICON_NAME)].filter((match) => !isChosen(match));
  const matches = [...names, ...source.code.matchAll(LUCIDE_TAG)];
  return toFindings(source, matches, ([, name]) => ({
    rule: 'unmirrored-icon',
    severity: 'error',
    message: `${name} points the same way in both directions, so it is wrong in one of them.`,
    fix: 'Use the left-to-right icon and add transform: [{ scaleX: -1 }] in RTL, best done once in a shared Icon component.',
  }));
}

function fixedTranslateX(source) {
  if (KNOWS_DIRECTION.test(source.code)) return [];
  const matches = [...source.code.matchAll(TRANSLATE_X)].filter(([, value]) => Number(value) !== 0);
  return toFindings(source, matches, () => ({
    rule: 'fixed-translate-x',
    severity: 'warning',
    message: 'Transforms do not mirror, so this moves the same way in both directions.',
    fix: 'Negate the value in RTL: translateX: isRtl ? -x : x.',
  }));
}

const SOURCE_RULES = [doubleFlip, physicalStyles, unmirroredIcons, fixedTranslateX];

export function checkSources(project) {
  return project.sources.flatMap((source) => SOURCE_RULES.flatMap((rule) => rule(source, project)));
}
