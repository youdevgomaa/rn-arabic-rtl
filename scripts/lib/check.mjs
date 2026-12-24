import { checkArabic } from './arabic-rules.mjs';
import { readProject } from './files.mjs';
import { checkSetup } from './setup-rules.mjs';
import { checkSources } from './source-rules.mjs';

const IGNORE_MARK = 'rtl-ok';
const SEVERITY_ORDER = { error: 0, warning: 1 };

/** True when "rtl-ok" is on the reported line or the line above it. */
function isIgnored(finding, linesByPath) {
  const lines = linesByPath.get(finding.file) ?? [];
  return [finding.line - 1, finding.line - 2].some((index) => lines[index]?.includes(IGNORE_MARK));
}

const compare = (a, b) =>
  SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || a.file.localeCompare(b.file) || a.line - b.line;

export function checkProject(root) {
  const project = readProject(root);
  const allFiles = [...project.sources, ...project.configs, ...project.arabicFiles];
  const linesByPath = new Map(allFiles.map(({ path, raw }) => [path, raw.split('\n')]));
  const findings = [...checkSetup(project), ...checkSources(project), ...checkArabic(project)]
    .filter((finding) => !isIgnored(finding, linesByPath))
    .toSorted(compare);
  return { filesScanned: allFiles.length, findings, skipped: project.skipped };
}
