import { lineAt } from './files.mjs';

const FORCE_RTL = /\bforceRTL\s*\(/g;
const RELOAD = /\breloadAsync\b|\breloadAppAsync\b|\bDevSettings\.reload\b|react-native-restart|\bRNRestart\b/;
const RTL_DISABLED = /["']?supportsRTL["']?\s*:\s*false/g;

function noReload({ sources, isMirroredInJs }) {
  if (isMirroredInJs || sources.some(({ code }) => RELOAD.test(code))) return [];
  return sources.flatMap((source) =>
    [...source.code.matchAll(FORCE_RTL)].map((match) => ({
      rule: 'no-reload',
      severity: 'error',
      file: source.path,
      line: lineAt(source, match.index),
      message: 'forceRTL only takes effect after the app reloads, and nothing in this project reloads it.',
      fix: 'Call Updates.reloadAsync() in release builds and DevSettings.reload() in development.',
    })),
  );
}

function rtlDisabled({ configs }) {
  return configs.flatMap((config) =>
    [...config.code.matchAll(RTL_DISABLED)].map((match) => ({
      rule: 'rtl-disabled',
      severity: 'error',
      file: config.path,
      line: lineAt(config, match.index),
      message: 'supportsRTL is false, so the app cannot switch to right-to-left.',
      fix: 'Set supportsRTL to true in the expo-localization plugin, then make a new native build.',
    })),
  );
}

export function checkSetup(project) {
  return [...noReload(project), ...rtlDisabled(project)];
}
