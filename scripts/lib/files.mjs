import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';

const SKIPPED_ANYWHERE = new Set(['node_modules', '__tests__', '__mocks__']);
/** Native and generated folders. Only skipped at the root, because apps may have src/build. */
const SKIPPED_AT_ROOT = new Set(['ios', 'android', 'dist', 'build', 'coverage', 'web-build']);
const SOURCE_FILE = /\.(tsx?|jsx?|mjs|cjs)$/;
const NON_APP_FILE = /\.(test|spec|stories|d)\.[a-z]+$/;
const APP_CONFIG = /^app\.(json|config\.(js|ts|mjs|cjs))$/;
/** Matches ar, ar-EG, ar_SA: as a folder name or a JSON file name. */
const ARABIC_SEGMENT = /^ar([-_][A-Za-z]+)?(\.json)?$/;
const FORCE_RTL_ARGUMENT = /\bforceRTL\(\s*([^)\s]*)/g;
const BYTE_ORDER_MARK = /^\uFEFF/;
/** Hand-written files are far smaller. Bigger ones are bundles or data. */
const MAX_FILE_BYTES = 1_000_000;
// Strings are matched first so that "//" inside a URL is not taken for a comment.
// The lookbehinds do the same for JSX text such as https://x.com and image/*.
const STRING_OR_COMMENT =
  /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|(?<!:)\/\/[^\n]*|(?<!\w)\/\*[\s\S]*?\*\//g;

/** Blanks out comments but keeps every character position, so line numbers stay right. */
export function stripComments(text) {
  return text.replace(STRING_OR_COMMENT, (match, string) => string ?? match.replace(/[^\n]/g, ' '));
}

/** Line number (from 1) of a character position, by binary search over the line starts. */
export function lineAt({ lineStarts }, index) {
  let low = 0;
  let high = lineStarts.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (lineStarts[middle] <= index) low = middle + 1;
    else high = middle;
  }
  return low;
}

const readText = (path) => readFileSync(path, 'utf8').replace(BYTE_ORDER_MARK, '');

const toRelative = (root, path) => relative(root, path).split(sep).join('/');

function isSkippedDir(name, isRoot) {
  return name.startsWith('.') || SKIPPED_ANYWHERE.has(name) || (isRoot && SKIPPED_AT_ROOT.has(name));
}

/**
 * Lists every file under root, following links but visiting each real folder once.
 * Anything that cannot be read is returned in `skipped` rather than stopping the scan.
 */
function listFiles(root) {
  const visited = new Set();
  const files = [];
  const skipped = [];

  const attempt = (path, action) => {
    try {
      action();
    } catch (error) {
      skipped.push({ path: toRelative(root, path), reason: error.code ?? error.message });
    }
  };
  const visitFile = (path, { size }) => {
    if (!SOURCE_FILE.test(path) && !path.endsWith('.json')) return;
    if (size > MAX_FILE_BYTES) skipped.push({ path: toRelative(root, path), reason: 'over 1 MB' });
    else files.push(path);
  };
  const visitDir = (dir) => {
    const realPath = realpathSync(dir);
    if (visited.has(realPath)) return;
    visited.add(realPath);
    for (const { name } of readdirSync(dir, { withFileTypes: true })) {
      if (isSkippedDir(name, dir === root)) continue;
      const path = join(dir, name);
      attempt(path, () => {
        const stats = statSync(path);
        if (stats.isDirectory()) visitDir(path);
        else if (stats.isFile()) visitFile(path, stats);
      });
    }
  };

  visitDir(root);
  return { files, skipped };
}

function toSource(root, path) {
  const raw = readText(path);
  const lineStarts = [0, ...[...raw.matchAll(/\n/g)].map(({ index }) => index + 1)];
  return { path: toRelative(root, path), raw, code: stripComments(raw), lineStarts };
}

/** True when the app keeps native layout left-to-right and flips styles by hand, which makes manual flips correct. */
function mirrorsInJs(sources) {
  const values = sources.flatMap(({ code }) => [...code.matchAll(FORCE_RTL_ARGUMENT)].map(([, value]) => value));
  return values.length > 0 && values.every((value) => value === 'false');
}

/** Reads package.json. Throws a readable error when the folder is not a React Native app. */
export function readDependencies(root) {
  let manifest;
  try {
    manifest = JSON.parse(readText(join(root, 'package.json')));
  } catch (error) {
    throw new Error(`Cannot read package.json in ${root}: ${error.message}`);
  }
  const dependencies = { ...manifest.devDependencies, ...manifest.dependencies };
  if (!dependencies['react-native']) {
    throw new Error(`${root} does not list react-native in package.json. Run this from the app folder.`);
  }
  return dependencies;
}

export function readProject(root) {
  const dependencies = readDependencies(root);
  const { files, skipped } = listFiles(root);
  const isConfig = (path) => APP_CONFIG.test(basename(path));
  const isSource = (path) => SOURCE_FILE.test(path) && !NON_APP_FILE.test(path) && !isConfig(path);
  const isArabic = (path) =>
    path.endsWith('.json') && toRelative(root, path).split('/').some((part) => ARABIC_SEGMENT.test(part));
  const readAll = (matches) => files.filter(matches).map((path) => toSource(root, path));
  const sources = readAll(isSource);
  return {
    dependencies,
    sources,
    configs: readAll(isConfig),
    arabicFiles: readAll(isArabic),
    isMirroredInJs: mirrorsInJs(sources),
    skipped,
  };
}
