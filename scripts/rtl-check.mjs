#!/usr/bin/env node
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { checkProject } from './lib/check.mjs';

const EXIT_CLEAN = 0;
const EXIT_ERRORS_FOUND = 1;
const EXIT_CANNOT_RUN = 2;

const USAGE = `Usage: node rtl-check.mjs [app folder] [--json]

Finds Arabic and right-to-left bugs in a React Native or Expo app.
Reads files only: changes nothing and sends nothing.

Exit codes: 0 no errors, 1 errors found, 2 could not run.
Silence a finding with a comment on its line or the line above: // rtl-ok: reason`;

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

function formatReport({ findings, filesScanned }) {
  if (findings.length === 0) return `No RTL problems found in ${plural(filesScanned, 'file')}.`;
  const blocks = findings.map(
    ({ severity, rule, file, line, message, fix }) =>
      `${severity.toUpperCase()} ${file}:${line} (${rule})\n  ${message}\n  Fix: ${fix}`,
  );
  const errors = findings.filter(({ severity }) => severity === 'error').length;
  const summary = `${plural(errors, 'error')}, ${plural(findings.length - errors, 'warning')} in ${plural(filesScanned, 'file')}.`;
  return [...blocks, summary].join('\n\n');
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
  });
  if (values.help) {
    console.log(USAGE);
    return EXIT_CLEAN;
  }
  const result = checkProject(resolve(positionals[0] ?? '.'));
  for (const { path, reason } of result.skipped) console.error(`Skipped ${path}: ${reason}`);
  console.log(values.json ? JSON.stringify(result, null, 2) : formatReport(result));
  return result.findings.some(({ severity }) => severity === 'error') ? EXIT_ERRORS_FOUND : EXIT_CLEAN;
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(`rtl-check: ${error.message}`);
  process.exitCode = EXIT_CANNOT_RUN;
}
