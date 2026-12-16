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

const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

describe('matches the original app', () => {
  it('keeps the built-in sample unchanged', () => {
    expect(plain(SAMPLE_LAYOUT)).toEqual(reference.cases.sample.input);
  });

  it.each(Object.entries(reference.cases))('%s', (_name, expected) => {
    const { plot } = expected.input;
    const v = validateLayout(structuredClone(expected.input), { width: plot.width_ft, length: plot.length_ft });
    if (!v.renderable) throw new Error('layout must be renderable');
    expect(plain({ ...v, flagged: [...v.flagged] })).toEqual(expected.validation);
    expect(plain(calculateAreas(v.layout, v.overlaps))).toEqual(expected.areas);
    expect(plain(gateRange(v.layout))).toEqual(expected.gate);
    expect(plain(buildWallSegments(v.layout))).toEqual(expected.walls);
    expect(plain(computeFurnitureLayout(v.layout, v.flagged))).toEqual(expected.furniture);
  });
});
