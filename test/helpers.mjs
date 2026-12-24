import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const NATIVE_APP = { dependencies: { 'react-native': '0.88.2', i18next: '25.0.0' } };
export const WEB_APP = { dependencies: { ...NATIVE_APP.dependencies, 'react-native-web': '0.21.4' } };

/** Writes a throwaway project to disk and deletes it when the test ends. */
export function makeProject(t, files, packageJson = NATIVE_APP) {
  const root = mkdtempSync(join(tmpdir(), 'rtl-check-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const all = { 'package.json': JSON.stringify(packageJson), ...files };
  for (const [name, content] of Object.entries(all)) {
    const path = join(root, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }
  return root;
}
