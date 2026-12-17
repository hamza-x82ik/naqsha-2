#!/usr/bin/env node
/*
 * Facts about one Naqsha layout, computed with the app's OWN code (src/), never a copy.
 * Read-only: it prints JSON and writes nothing.
 *
 * Usage, from the project root:
 *   node .claude/skills/naqsha-architect/scripts/analyze-layout.mjs <layout.json> [<before.json>]
 *   node .claude/skills/naqsha-architect/scripts/analyze-layout.mjs --sample
 *
 * A file may be a Naqsha JSON export ({ layout, metadata }) or a bare layout ({ plot, rooms, notes }).
 * With <before.json>, the output also lists every change from that earlier layout (AI edit review).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';

const args = process.argv.slice(2);
if (!args.length) {
  console.error('Usage: analyze-layout.mjs <layout.json> [<before.json>] | --sample');
  process.exit(2);
}

const vite = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
const load = (path) => vite.ssrLoadModule(path);
try {
  const { validateLayout } = await load('/src/rules/validate-layout.ts');
  const { compareLayouts } = await load('/src/rules/compare-layouts.ts');
  const { calculateAreas } = await load('/src/geometry/areas.ts');
  const { doorSegment, gateRange, frontOpenings, mainEntrance } = await load('/src/geometry/openings.ts');
  const { buildWallSegments } = await load('/src/geometry/walls.ts');
  const { computeFurnitureLayout, furnitureNotices, NON_COLLIDING } = await load('/src/furniture/placement.ts');
  const { SAMPLE_LAYOUT } = await load('/src/model/sample-layout.ts');
  const { OPEN_TYPES, WALL_THICKNESS, BOUNDARY_WALL_THICKNESS, PLAYER_RADIUS } = await load('/src/config.ts');

  const read = (file) => {
    const data = JSON.parse(readFileSync(resolve(file), 'utf8'));
    return { layout: data.layout ?? data, metadata: data.metadata ?? null };
  };
  const input = args[0] === '--sample' ? { layout: structuredClone(SAMPLE_LAYOUT), metadata: { source: 'built-in sample' } } : read(args[0]);
  const plot = input.layout?.plot ?? {};
  const v = validateLayout(structuredClone(input.layout), { width: Number(plot.width_ft), length: Number(plot.length_ft) });
  if (!v.renderable) {
    console.log(JSON.stringify({ renderable: false, errors: v.errors, warnings: v.warnings }, null, 2));
    process.exit(0);
  }
  const L = v.layout;
  const round = (n) => Math.round(n * 100) / 100;
  const inside = (r, x, y) => x > r.x_ft && x < r.x_ft + r.width_ft && y > r.y_ft && y < r.y_ft + r.length_ft;

  // Where every door leads: half a foot outside its opening.
  const doors = L.rooms.map((r, i) => {
    const seg = doorSegment(r);
    if (!seg) return { room: r.name, door: null };
    const mx = seg.hinge.x + seg.along.x * seg.width / 2, my = seg.hinge.y + seg.along.y * seg.width / 2;
    const px = mx - seg.inward.x / 2, py = my - seg.inward.y / 2;
    const to = py < 0 ? 'street' : (L.rooms.find((o, j) => j !== i && inside(o, px, py))?.name ?? (px < 0 || px > L.plot.width_ft || py > L.plot.length_ft ? 'plot boundary wall' : 'unallocated space'));
    return { room: r.name, wall: seg.wall, opening: `${round(seg.start)}–${round(seg.end)} ft`, opensInto: to };
  });

  // Rooms a visitor can reach on foot from the street, with walls, boundary and solid furniture.
  const furniture = computeFurnitureLayout(L, v.flagged);
  const solid = furniture.filter((f) => !NON_COLLIDING.has(f.kind)).map((f) => f.rect);
  const wall = (o, line, a, b, t) => solid.push(o === 'h' ? { x0: a, x1: b, y0: line - t / 2, y1: line + t / 2 } : { x0: line - t / 2, x1: line + t / 2, y0: a, y1: b });
  buildWallSegments(L).solids.forEach((s) => wall(s.orientation, s.line, s.start, s.end, WALL_THICKNESS));
  const W = L.plot.width_ft, D = L.plot.length_ft;
  let from = 0;
  [...frontOpenings(L), [W, W]].forEach(([s, e]) => { if (s > from) wall('h', 0, from, s, BOUNDARY_WALL_THICKNESS); from = e; });
  const step = 0.25, street = 4, cols = Math.floor(W / step) + 1, rows = Math.floor((D + street) / step) + 1;
  const free = (i, j) => { const x = i * step, y = j * step - street; return !solid.some((q) => x + PLAYER_RADIUS > q.x0 + 1e-6 && x - PLAYER_RADIUS < q.x1 - 1e-6 && y + PLAYER_RADIUS > q.y0 + 1e-6 && y - PLAYER_RADIUS < q.y1 - 1e-6); };
  const seen = new Uint8Array(cols * rows), queue = [];
  const visit = (i, j) => { if (i >= 0 && j >= 0 && i < cols && j < rows && !seen[j * cols + i] && free(i, j)) { seen[j * cols + i] = 1; queue.push([i, j]); } };
  for (let i = 0; i < cols; i++) visit(i, 0);
  while (queue.length) { const [i, j] = queue.pop(); visit(i + 1, j); visit(i - 1, j); visit(i, j + 1); visit(i, j - 1); }
  const reached = L.rooms.filter((r) => {
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) if (seen[j * cols + i] && inside({ x_ft: r.x_ft + 1, y_ft: r.y_ft + 1, width_ft: r.width_ft - 2, length_ft: r.length_ft - 2 }, i * step, j * step - street)) return true;
    return false;
  }).map((r) => r.name);

  // Which rooms touch the plot edge or an open space (a rough proxy for possible windows; windows are not modelled).
  const touchesOutside = (r) => {
    const edges = [r.x_ft, r.y_ft, r.x_ft + r.width_ft, r.y_ft + r.length_ft];
    if (edges[0] <= 0.01 || edges[1] <= 0.01 || edges[2] >= W - 0.01 || edges[3] >= D - 0.01) return true;
    return L.rooms.some((o) => OPEN_TYPES.has(o.type) && o !== r &&
      ((Math.abs(o.x_ft + o.width_ft - r.x_ft) < 0.01 || Math.abs(r.x_ft + r.width_ft - o.x_ft) < 0.01) && Math.min(o.y_ft + o.length_ft, edges[3]) - Math.max(o.y_ft, r.y_ft) > 1 ||
       (Math.abs(o.y_ft + o.length_ft - r.y_ft) < 0.01 || Math.abs(r.y_ft + r.length_ft - o.y_ft) < 0.01) && Math.min(o.x_ft + o.width_ft, edges[2]) - Math.max(o.x_ft, r.x_ft) > 1));
  };

  const report = {
    source: input.metadata?.source ?? 'unknown', model: input.metadata?.model ?? null,
    plot: L.plot, renderable: true, errors: v.errors, warnings: v.warnings,
    areas: calculateAreas(L, v.overlaps),
    rooms: L.rooms.map((r) => ({
      name: r.name, type: r.type, x_ft: r.x_ft, y_ft: r.y_ft, size: `${r.width_ft} × ${r.length_ft} ft`, area_sqft: round(r.width_ft * r.length_ft),
      aspect: round(Math.max(r.width_ft, r.length_ft) / Math.min(r.width_ft, r.length_ft)), atFront: r.y_ft <= 0.01, outsideEdge: touchesOutside(r)
    })),
    doors,
    gate: gateRange(L), mainEntrance: mainEntrance(L),
    reachableOnFoot: reached, notReachableOnFoot: L.rooms.map((r) => r.name).filter((n) => !reached.includes(n)),
    furniture: Object.entries(furniture.reduce((c, f) => ({ ...c, [f.kind]: (c[f.kind] ?? 0) + 1 }), {})).map(([kind, count]) => `${kind} × ${count}`),
    furnitureNotices: furnitureNotices(L, v.flagged, furniture),
    notes: L.notes
  };
  if (args[1]) {
    const before = read(args[1]).layout;
    const bp = before.plot;
    const bv = validateLayout(structuredClone(before), { width: Number(bp.width_ft), length: Number(bp.length_ft) });
    if (bv.renderable) {
      const c = compareLayouts(bv.layout, L);
      report.changesFromBefore = {
        added: c.added.map((r) => r.name), removed: c.removed.map((r) => r.name),
        changed: c.changed.map((x) => ({ room: x.after.name, details: x.details })), unchanged: c.unchanged
      };
    }
  }
  console.log(JSON.stringify(report, null, 2));
} finally {
  await vite.close();
}
