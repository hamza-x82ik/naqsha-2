/* 2D canvas renderer: on-screen plan, PNG export and click hit-testing. */

import { ROOM_TYPES } from '../model/types';
import {
  WALL_THICKNESS, FURNITURE_NOTE, OPEN_TYPES, ROOM_COLORS, TYPE_LABELS, DISCLAIMER, FONT
} from '../config';
import { round2, clamp } from '../util';
import { state } from '../state';
import { doorSegment, frontOpenings, gateRange } from '../geometry/openings';
import { buildWallSegments } from '../geometry/walls';
import { dom } from '../ui/dom';
import { getFurniture } from '../app/design';
import { drawFloorHint, drawFurnitureSymbol } from './symbols';
import { selectRoom } from '../render3d/view';

let planCtx = null;
let planTransform = null; // last screen transform, used for click hit-testing

export function drawPlan() {
  const canvas = dom.planCanvas;
  const rect = canvas.parentElement.getBoundingClientRect();
  if (rect.width < 10 || rect.height < 10) return; // tab hidden
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  if (!planCtx) planCtx = canvas.getContext('2d');
  planCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawFloorPlan(planCtx, rect.width, rect.height, {});
}

function lighten(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c) => Math.round(c + (255 - c) * amount);
  return `rgb(${mix(n >> 16)}, ${mix((n >> 8) & 255)}, ${mix(n & 255)})`;
}

function drawLegend(ctx, layout, flagged, x, y, maxWidth) {
  const types = ROOM_TYPES.filter((t) => layout.rooms.some((r) => r.type === t));
  const items = types.map((t) => ({ label: TYPE_LABELS[t], color: lighten(ROOM_COLORS[t], 0.25) }));
  if (flagged.size) items.push({ label: 'Overlap (needs revision)', color: '#e5484d' });
  ctx.font = `12px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  let cx = x, cy = y + 8;
  items.forEach((item) => {
    const w = 18 + ctx.measureText(item.label).width + 14;
    if (cx + w > x + maxWidth && cx > x) { cx = x; cy += 20; }
    ctx.fillStyle = item.color;
    ctx.fillRect(cx, cy - 6, 12, 12);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx + 0.5, cy - 5.5, 11, 11);
    ctx.fillStyle = '#333';
    ctx.fillText(item.label, cx + 17, cy);
    cx += w;
  });
  return cy + 10;
}

// Splits text into at most `maxLines` lines that fit `maxWidth`. Returns null if impossible.
function wrapText(ctx, text, maxWidth, maxLines) {
  const words = text.split(' ');
  const lines = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) current = test;
    else {
      if (!current) return null;
      lines.push(current);
      current = word;
      if (ctx.measureText(current).width > maxWidth) return null;
    }
  }
  if (current) lines.push(current);
  return lines.length <= maxLines ? lines : null;
}

/**
 * drawFloorPlan(ctx, width, height, opts)
 * Draws the current layout to any 2D context (screen canvas or export canvas).
 * Uniform scale keeps proportions; the street is drawn at the bottom.
 */
export function drawFloorPlan(ctx, cw, ch, opts) {
  const layout = state.layout;
  ctx.save();
  ctx.fillStyle = '#fbfaf6';
  ctx.fillRect(0, 0, cw, ch);

  if (!layout) {
    ctx.fillStyle = '#6b6b6b';
    ctx.font = `15px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('No layout yet — load the sample or generate a design.', cw / 2, ch / 2);
    ctx.restore();
    return;
  }

  const W = layout.plot.width_ft, L = layout.plot.length_ft;
  const flagged = state.validation ? state.validation.flagged : new Set();
  const showFurniture = state.view.furniture;
  let top = opts.forExport ? 12 : 44; // on screen, leave room for the source badge

  if (opts.forExport) {
    ctx.fillStyle = '#173F35';
    ctx.font = `bold 26px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('Naqsha | نقشہ — Concept floor plan', 20, 38);
    ctx.font = `15px ${FONT}`;
    ctx.fillStyle = '#5d5d5a';
    const src = state.source === 'sample' ? 'Sample layout — not AI-generated' : `${state.source === 'ai-edit' ? 'AI-edited' : 'AI-generated'} (${state.modelUsed})`;
    ctx.fillText(`${src} · Plot ${W} × ${L} ft · ${state.validation.needsRevision ? 'NEEDS REVISION (see warnings)' : 'basic geometry checks passed'}`, 20, 62);
    top = 78;
  }

  top = drawLegend(ctx, layout, flagged, 16, top, cw - 32) + 6;

  const leftReserve = 58, rightReserve = 26, topDim = 30;
  const bottomReserve = opts.forExport ? 112 : 66;
  const availW = cw - leftReserve - rightReserve;
  const availH = ch - top - topDim - bottomReserve;
  const s = Math.max(0.5, Math.min(availW / W, availH / L));
  const pw = W * s, ph = L * s;
  const ox = leftReserve + (availW - pw) / 2;
  const oy = top + topDim;
  const P = (x, y) => [ox + x * s, oy + (L - y) * s]; // plot feet -> canvas pixels (street at bottom)
  if (!opts.forExport) planTransform = { ox, oy, s, W, L };

  // Plot ground.
  ctx.fillStyle = '#efece2';
  ctx.fillRect(ox, oy, pw, ph);

  // Room fills (pale architectural tints) and flooring hints.
  layout.rooms.forEach((r, i) => {
    const [x, y] = P(r.x_ft, r.y_ft + r.length_ft);
    const w = r.width_ft * s, h = r.length_ft * s;
    ctx.fillStyle = lighten(ROOM_COLORS[r.type], 0.45);
    ctx.fillRect(x, y, w, h);
    drawFloorHint(ctx, r.type, x, y, w, h, s);
    if (flagged.has(i)) {
      ctx.save();
      ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      ctx.strokeStyle = 'rgba(229,72,77,0.45)';
      ctx.lineWidth = 2;
      for (let dd = -h; dd < w; dd += 10) { ctx.beginPath(); ctx.moveTo(x + dd, y + h); ctx.lineTo(x + dd + h, y); ctx.stroke(); }
      ctx.restore();
    }
  });

  // Illustrative furniture symbols (same placements as the 3D model).
  if (showFurniture) getFurniture().forEach((item) => drawFurnitureSymbol(ctx, item, P, s));

  // Open spaces: dashed outline (no walls).
  ctx.setLineDash([6, 4]);
  ctx.strokeStyle = '#6f6a60';
  ctx.lineWidth = 1.5;
  layout.rooms.forEach((r) => {
    if (!OPEN_TYPES.has(r.type)) return;
    const [x, y] = P(r.x_ft, r.y_ft + r.length_ft);
    ctx.strokeRect(x, y, r.width_ft * s, r.length_ft * s);
  });
  ctx.setLineDash([]);

  // Walls: filled with true conceptual thickness from the shared-wall builder.
  const t = WALL_THICKNESS;
  const { solids } = buildWallSegments(layout);
  ctx.fillStyle = '#2c302e';
  solids.forEach((seg) => {
    let a = seg.start, b = seg.end;
    if (seg.capStart) a -= t / 2;
    if (seg.capEnd) b += t / 2;
    if (seg.orientation === 'h') {
      const [x0, y0] = P(a, seg.line + t / 2);
      ctx.fillRect(x0, y0, (b - a) * s, Math.max(2, t * s));
    } else {
      const [x0, y0] = P(seg.line - t / 2, b);
      ctx.fillRect(x0, y0, Math.max(2, t * s), (b - a) * s);
    }
  });

  // Overlap outlines on top of walls.
  layout.rooms.forEach((r, i) => {
    if (!flagged.has(i)) return;
    const [x, y] = P(r.x_ft, r.y_ft + r.length_ft);
    ctx.strokeStyle = '#c62828';
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, r.width_ft * s, r.length_ft * s);
  });

  // Door swings (quarter arcs) for enclosed rooms.
  layout.rooms.forEach((r) => {
    if (OPEN_TYPES.has(r.type)) return;
    const seg = doorSegment(r);
    if (!seg) return;
    ctx.strokeStyle = '#5b5b5b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12) * Math.PI / 2;
      const px = seg.hinge.x + (seg.along.x * Math.cos(a) + seg.inward.x * Math.sin(a)) * seg.width;
      const py = seg.hinge.y + (seg.along.y * Math.cos(a) + seg.inward.y * Math.sin(a)) * seg.width;
      const [cx, cy] = P(px, py);
      if (k === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
    }
    ctx.stroke();
    const hinge = P(seg.hinge.x, seg.hinge.y);
    const leaf = P(seg.hinge.x + seg.inward.x * seg.width, seg.hinge.y + seg.inward.y * seg.width);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#8a6a4a';
    ctx.beginPath(); ctx.moveTo(hinge[0], hinge[1]); ctx.lineTo(leaf[0], leaf[1]); ctx.stroke();
  });

  // Selected room highlight.
  if (state.selectedRoom >= 0 && layout.rooms[state.selectedRoom]) {
    const r = layout.rooms[state.selectedRoom];
    const [x, y] = P(r.x_ft, r.y_ft + r.length_ft);
    ctx.fillStyle = 'rgba(47,133,90,0.12)';
    ctx.fillRect(x, y, r.width_ft * s, r.length_ft * s);
    ctx.strokeStyle = '#2f855a';
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 1.5, y + 1.5, r.width_ft * s - 3, r.length_ft * s - 3);
  }

  // Plot boundary, with a gap at the gate and at every street-facing door.
  const gate = gateRange(layout);
  const gaps = frontOpenings(layout);
  ctx.strokeStyle = '#173F35';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  const frontY = oy + ph;
  ctx.moveTo(P(gaps[0][0], 0)[0], frontY);
  ctx.lineTo(ox, oy + ph); ctx.lineTo(ox, oy); ctx.lineTo(ox + pw, oy); ctx.lineTo(ox + pw, oy + ph); ctx.lineTo(P(gaps[gaps.length - 1][1], 0)[0], frontY);
  gaps.slice(1).forEach(([start], i) => { ctx.moveTo(P(gaps[i][1], 0)[0], frontY); ctx.lineTo(P(start, 0)[0], frontY); });
  ctx.stroke();

  // Room labels: name + size (+ area when there is room), or a numbered tag.
  layout.rooms.forEach((r, i) => {
    const [x, y] = P(r.x_ft, r.y_ft + r.length_ft);
    const w = r.width_ft * s, h = r.length_ft * s;
    const cx = x + w / 2, cy = y + h / 2;
    const prefix = flagged.has(i) ? '⚠ ' : '';
    const dims = `${round2(r.width_ft)} × ${round2(r.length_ft)} ft`;
    const base = clamp(s * 0.85, 10, 14);
    let drawn = false;
    for (const fs of [base, base - 2, 9]) {
      ctx.font = `700 ${fs}px ${FONT}`;
      const lines = wrapText(ctx, `${prefix}${r.name.toUpperCase()}`, w - 8, 2);
      if (!lines) continue;
      const lineH = fs * 1.2;
      const smallFs = Math.max(8.5, fs - 2);
      const total = lines.length * lineH + smallFs * 1.25;
      ctx.font = `${smallFs}px ${FONT}`;
      if (total > h - 6 || ctx.measureText(dims).width > w - 8) continue;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(251,250,246,0.9)'; // halo keeps text readable over furniture
      let ly = cy - total / 2 + lineH / 2;
      ctx.font = `700 ${fs}px ${FONT}`;
      lines.forEach((line) => {
        ctx.strokeText(line, cx, ly);
        ctx.fillStyle = flagged.has(i) ? '#8f1d1d' : '#252A28';
        ctx.fillText(line, cx, ly);
        ly += lineH;
      });
      ctx.font = `${smallFs}px ${FONT}`;
      const dy = ly - lineH / 2 + smallFs * 0.7;
      ctx.strokeText(dims, cx, dy);
      ctx.fillStyle = '#4a4a46';
      ctx.fillText(dims, cx, dy);
      drawn = true;
      break;
    }
    if (!drawn) {
      const radius = clamp(Math.min(w, h) / 2 - 1, 6, 10);
      ctx.fillStyle = flagged.has(i) ? '#c62828' : '#173F35';
      ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `bold ${radius > 8 ? 11 : 9}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), cx, cy + 0.5);
    }
  });

  // Overall dimension lines: width on top, length on the left.
  ctx.strokeStyle = '#555';
  ctx.fillStyle = '#333';
  ctx.lineWidth = 1;
  ctx.font = `600 12px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const tick = (x, y) => { ctx.moveTo(x - 4, y + 4); ctx.lineTo(x + 4, y - 4); }; // architectural slash ticks
  const dimY = oy - 15;
  ctx.beginPath();
  ctx.moveTo(ox - 6, dimY); ctx.lineTo(ox + pw + 6, dimY);
  ctx.moveTo(ox, dimY - 6); ctx.lineTo(ox, oy - 3); ctx.moveTo(ox + pw, dimY - 6); ctx.lineTo(ox + pw, oy - 3);
  tick(ox, dimY); tick(ox + pw, dimY);
  ctx.stroke();
  const wLabel = `${W} ft`;
  const wlw = ctx.measureText(wLabel).width + 10;
  ctx.fillStyle = '#fbfaf6'; ctx.fillRect(ox + pw / 2 - wlw / 2, dimY - 8, wlw, 16);
  ctx.fillStyle = '#333'; ctx.fillText(wLabel, ox + pw / 2, dimY);

  const dimX = ox - 20;
  ctx.beginPath();
  ctx.moveTo(dimX, oy - 6); ctx.lineTo(dimX, oy + ph + 6);
  ctx.moveTo(dimX - 6, oy); ctx.lineTo(ox - 3, oy); ctx.moveTo(dimX - 6, oy + ph); ctx.lineTo(ox - 3, oy + ph);
  tick(dimX, oy); tick(dimX, oy + ph);
  ctx.stroke();
  ctx.save();
  ctx.translate(dimX, oy + ph / 2);
  ctx.rotate(-Math.PI / 2);
  const lLabel = `${L} ft`;
  const llw = ctx.measureText(lLabel).width + 10;
  ctx.fillStyle = '#fbfaf6'; ctx.fillRect(-llw / 2, -8, llw, 16);
  ctx.fillStyle = '#333'; ctx.fillText(lLabel, 0, 0);
  ctx.restore();

  // Street at the front, with an entry arrow at the gate.
  const streetY = oy + ph + 10;
  ctx.fillStyle = '#6b6f72';
  ctx.fillRect(ox - 10, streetY, pw + 20, 24);
  ctx.strokeStyle = '#f4f1e6';
  ctx.setLineDash([10, 8]);
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(ox - 6, streetY + 12); ctx.lineTo(ox + pw + 6, streetY + 12); ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = `bold 11px ${FONT}`;
  const streetLabel = 'STREET — FRONT';
  const slw = ctx.measureText(streetLabel).width + 12;
  ctx.fillStyle = '#6b6f72'; ctx.fillRect(ox + pw / 2 - slw / 2, streetY + 4, slw, 16);
  ctx.fillStyle = '#fff'; ctx.fillText(streetLabel, ox + pw / 2, streetY + 12);
  const gmx = (P(gate.start, 0)[0] + P(gate.end, 0)[0]) / 2;
  ctx.fillStyle = '#173F35';
  ctx.beginPath(); ctx.moveTo(gmx, oy + ph - 2); ctx.lineTo(gmx - 6, oy + ph + 8); ctx.lineTo(gmx + 6, oy + ph + 8); ctx.closePath(); ctx.fill();
  ctx.font = `700 10px ${FONT}`;
  ctx.fillText('ENTRY', gmx, streetY + 34);

  // Scale bar (10 ft) at bottom-right.
  const barFt = W >= 40 ? 20 : 10;
  const barX = ox + pw - barFt * s, barY = streetY + 36;
  ctx.fillStyle = '#252A28';
  ctx.fillRect(barX, barY, (barFt / 2) * s, 4);
  ctx.strokeStyle = '#252A28';
  ctx.strokeRect(barX, barY, barFt * s, 4);
  ctx.font = `10px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('0', barX - 2, barY + 13);
  ctx.textAlign = 'right';
  ctx.fillText(`${barFt} ft`, barX + barFt * s + 2, barY + 13);

  if (opts.forExport) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#9a4a07';
    ctx.font = `bold 15px ${FONT}`;
    ctx.fillText(DISCLAIMER, 20, ch - 50);
    ctx.fillStyle = '#5d5d5a';
    ctx.font = `13px ${FONT}`;
    ctx.fillText(`Measurements are conceptual and require professional verification before construction. ${showFurniture ? FURNITURE_NOTE : ''}`, 20, ch - 28);
  }
  ctx.restore();
}

// Keyboard access: arrow keys step through the rooms, Escape clears the selection.
export function onPlanKey(event) {
  if (!state.layout) return;
  const count = state.layout.rooms.length;
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  if (step) selectRoom(state.selectedRoom < 0 ? (step > 0 ? 0 : count - 1) : (state.selectedRoom + step + count) % count);
  else if (event.key === 'Escape' && state.selectedRoom >= 0) selectRoom(-1);
  else return;
  event.preventDefault();
}

// Converts a click on the 2D canvas into a room selection.
export function onPlanClick(event) {
  if (!state.layout || !planTransform) return;
  const rect = dom.planCanvas.getBoundingClientRect();
  const { ox, oy, s, L } = planTransform;
  const x = (event.clientX - rect.left - ox) / s;
  const y = L - (event.clientY - rect.top - oy) / s;
  const index = state.layout.rooms.findIndex((r) => x >= r.x_ft && x <= r.x_ft + r.width_ft && y >= r.y_ft && y <= r.y_ft + r.length_ft);
  selectRoom(index);
}
