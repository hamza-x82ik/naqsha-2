// The current code must reproduce the ORIGINAL app's results (Git commit 7f080dd)
// for the sample and ten varied homes. See tests/reference/.
import { describe, expect, it } from 'vitest';
import reference from '../reference/original-output.json';
import { computeFurnitureLayout } from '../../src/furniture/placement';
import { calculateAreas } from '../../src/geometry/areas';
import { gateRange } from '../../src/geometry/openings';
import { buildWallSegments } from '../../src/geometry/walls';
import { SAMPLE_LAYOUT } from '../../src/model/sample-layout';
import { validateLayout } from '../../src/rules/validate-layout';
import { round2 } from '../../src/util';

/**
 * Intended differences from the original app. The saved results are never edited.
 * - square-plot: its 16 × 14 ft porch had the car parked across the gate, leaving about 2 ft to
 *   squeeze past. The car now faces the street. Requested by the owner after manual testing.
 */
const MOVED_CARS: Record<string, unknown> = {
  'square-plot': { side: 'N', rect: { x0: 9.7, y0: 0.4, x1: 15.3, y1: 12.9 } }
};

const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

describe('matches the original app', () => {
  it('keeps the built-in sample unchanged', () => {
    expect(plain(SAMPLE_LAYOUT)).toEqual(reference.cases.sample.input);
  });

  it.each(Object.entries(reference.cases))('%s', (name, expected) => {
    const { plot } = expected.input;
    const v = validateLayout(structuredClone(expected.input), { width: plot.width_ft, length: plot.length_ft });
    if (!v.renderable) throw new Error('layout must be renderable');
    expect(plain({ ...v, flagged: [...v.flagged] })).toEqual(expected.validation);
    expect(plain(calculateAreas(v.layout, v.overlaps))).toEqual(expected.areas);
    expect(plain(gateRange(v.layout))).toEqual(expected.gate);
    expect(plain(buildWallSegments(v.layout))).toEqual(expected.walls);
    const furniture = computeFurnitureLayout(v.layout, v.flagged);
    if (!(name in MOVED_CARS)) { expect(plain(furniture)).toEqual(expected.furniture); return; }
    expect(plain(furniture.filter((i) => i.kind !== 'car'))).toEqual(expected.furniture.filter((i) => i.kind !== 'car'));
    const car = furniture.find((i) => i.kind === 'car')!;
    const rounded = Object.fromEntries(Object.entries(car.rect).map(([k, n]) => [k, round2(n)]));
    expect({ side: car.side, rect: rounded }).toEqual(MOVED_CARS[name]);
  });
});
