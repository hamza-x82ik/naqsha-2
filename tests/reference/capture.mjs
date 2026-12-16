// Records what the ORIGINAL hackathon app computes, straight from Git commit 7f080dd.
// The regression tests compare the current code with this file.
// Run only if the fixtures must be recreated:  node tests/reference/capture.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { VARIED_LAYOUTS } from './layouts.mjs';

const BASELINE = '7f080dd';
const root = path.resolve(import.meta.dirname, '../..');
const source = execFileSync('git', ['show', `${BASELINE}:app.js`], { cwd: root, encoding: 'utf8', maxBuffer: 1e8 });

const between = (from, to) => {
  const a = source.indexOf(from), b = source.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error(`Marker not found: ${from} … ${to}`);
  return source.slice(a, b);
};

// Only the pure calculation code is taken: no page, no Three.js, no network.
const pure = [
  between('const PRIMARY_MODEL', '/* =====================================================================\n   2. APPLICATION STATE'),
  between('const SAMPLE_LAYOUT', '/* END SAMPLE_LAYOUT */'),
  between('const round2', 'function showMessage'),
  between('function wallLength', '/* =====================================================================\n   10. AREA'),
  between('function rectUnionArea', 'function renderStats'),
  between('const SIDE_FACING', '// Cached per layout so 2D and 3D'),
  between('function mergeIntervals', '// Places a unit box spanning a wall segment'),
  'export { SAMPLE_LAYOUT, validateLayout, calculateAreas, computeFurnitureLayout, gateRange, buildWallSegments };'
].join('\n');

const dir = mkdtempSync(path.join(tmpdir(), 'naqsha-reference-'));
try {
  const file = path.join(dir, 'original.mjs');
  writeFileSync(file, pure);
  const app = await import(pathToFileURL(file).href);
  const cases = {};
  for (const [name, input] of Object.entries({ sample: app.SAMPLE_LAYOUT, ...VARIED_LAYOUTS })) {
    const v = app.validateLayout(structuredClone(input), { width: input.plot.width_ft, length: input.plot.length_ft });
    cases[name] = {
      input,
      validation: { ...v, flagged: [...v.flagged] },
      areas: app.calculateAreas(v.layout, v.overlaps),
      gate: app.gateRange(v.layout),
      walls: app.buildWallSegments(v.layout),
      furniture: app.computeFurnitureLayout(v.layout, v.flagged)
    };
  }
  const out = path.join(import.meta.dirname, 'original-output.json');
  writeFileSync(out, JSON.stringify({ baseline: BASELINE, cases }) + '\n');
  for (const [name, c] of Object.entries(cases)) {
    console.log(name.padEnd(24), `rooms ${c.validation.layout.rooms.length}`, `walls ${c.walls.solids.length}`, `furniture ${c.furniture.length}`, `errors ${c.validation.errors.length}`, `warnings ${c.validation.warnings.length}`);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
