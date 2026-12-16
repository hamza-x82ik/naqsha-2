/* Floor hints and furniture symbols for the 2D plan. */

import { SIDE_FACING } from '../furniture/placement';

// Subtle flooring hints inside a room rectangle (canvas pixels).
export function drawFloorHint(ctx, type, x, y, w, h, s) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.strokeStyle = 'rgba(60,50,40,0.08)';
  ctx.lineWidth = 1;
  const lines = (stepX, stepY) => {
    ctx.beginPath();
    if (stepX) for (let px = x + stepX; px < x + w; px += stepX) { ctx.moveTo(px, y); ctx.lineTo(px, y + h); }
    if (stepY) for (let py = y + stepY; py < y + h; py += stepY) { ctx.moveTo(x, py); ctx.lineTo(x + w, py); }
    ctx.stroke();
  };
  if (type === 'bedroom' || type === 'lounge') lines(0, Math.max(6, 0.75 * s));       // planks
  else if (type === 'bathroom') lines(Math.max(5, s), Math.max(5, s));                  // 1 ft tiles
  else if (type === 'carporch') lines(Math.max(8, 2 * s), Math.max(6, s));               // pavers
  else if (type === 'lawn') {
    ctx.fillStyle = 'rgba(60,110,50,0.18)';
    for (let i = 0; i < (w * h) / 90; i++) ctx.fillRect(x + ((i * 37) % w), y + ((i * 53) % h), 1.5, 1.5);
  } else lines(Math.max(8, 2 * s), Math.max(8, 2 * s));                                  // 2 ft tiles
  ctx.restore();
}

// Top-down symbol for one furniture item, drawn in the item's local frame.
// Local frame: x across the item's width, +y = its front (towards the room), back at -d/2.
export function drawFurnitureSymbol(ctx, item, P, s) {
  const [cx, cy] = P(item.cx, item.cy);
  const f = SIDE_FACING[item.side];
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.atan2(-f.x, -f.y)); // plan facing (fx, fy) -> canvas (fx, -fy)
  const w = item.w * s, d = item.d * s;
  const L = -w / 2, T = -d / 2;
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#7a6a58';
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  const box = (x, y, bw, bh, fill = true) => { if (fill) ctx.fillRect(x, y, bw, bh); ctx.strokeRect(x, y, bw, bh); };
  const circle = (x, y, r, fill = true) => { ctx.beginPath(); ctx.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2); if (fill) ctx.fill(); ctx.stroke(); };
  const ellipse = (x, y, rx, ry) => { ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); };
  switch (item.kind) {
    case 'bed': {
      box(L, T, w, d);
      ctx.fillStyle = 'rgba(140,110,80,0.35)'; box(L, T, w, 0.25 * s);
      ctx.fillStyle = '#fff';
      const pillows = item.variant === 'double' ? 2 : 1;
      const pw = (w - 0.6 * s) / pillows;
      for (let i = 0; i < pillows; i++) box(L + 0.3 * s + i * pw + 0.05 * s, T + 0.4 * s, pw - 0.1 * s, 0.9 * s);
      ctx.beginPath(); ctx.moveTo(L, T + d * 0.4); ctx.lineTo(L + w, T + d * 0.4); ctx.stroke();
      break;
    }
    case 'bedside': box(L, T, w, d); circle(0, 0, 0.35 * s, false); break;
    case 'wardrobe': box(L, T, w, d); ctx.beginPath(); ctx.moveTo(0, T); ctx.lineTo(0, T + d); ctx.moveTo(L, T + d - 0.2 * s); ctx.lineTo(L + w, T + d - 0.2 * s); ctx.stroke(); break;
    case 'sofa':
    case 'armchair': {
      box(L, T, w, d);
      ctx.beginPath();
      ctx.moveTo(L, T + 0.6 * s); ctx.lineTo(L + w, T + 0.6 * s);
      ctx.moveTo(L + 0.4 * s, T + 0.6 * s); ctx.lineTo(L + 0.4 * s, T + d);
      ctx.moveTo(L + w - 0.4 * s, T + 0.6 * s); ctx.lineTo(L + w - 0.4 * s, T + d);
      const seats = item.kind === 'armchair' ? 1 : (item.seats || 2);
      const inner = w - 0.8 * s;
      for (let i = 1; i < seats; i++) { const px = L + 0.4 * s + (inner / seats) * i; ctx.moveTo(px, T + 0.6 * s); ctx.lineTo(px, T + d); }
      ctx.stroke();
      break;
    }
    case 'coffeeTable':
    case 'sideTable': ctx.fillStyle = 'rgba(190,160,120,0.35)'; box(L, T, w, d); break;
    case 'tv': box(L, T, w, d); ctx.fillStyle = '#333'; ctx.fillRect(L + w * 0.12, T + 0.15 * s, w * 0.76, Math.max(1.5, 0.15 * s)); break;
    case 'rug': ctx.setLineDash([3, 3]); ctx.fillStyle = 'rgba(185,141,106,0.12)'; box(L, T, w, d); ctx.setLineDash([]); break;
    case 'cabinet': {
      ctx.fillStyle = 'rgba(235,230,220,0.9)'; box(L, T, w, d);
      ctx.beginPath(); ctx.moveTo(L, T + d - 0.15 * s); ctx.lineTo(L + w, T + d - 0.15 * s); ctx.stroke();
      ctx.fillStyle = '#fff';
      if (item.variant === 'sink') { box(L + w * 0.2, T + d * 0.25, w * 0.6, d * 0.45); circle(0, T + d * 0.47, 0.08 * s, false); }
      if (item.variant === 'stove') [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => circle(a * w * 0.22, b * d * 0.2, 0.22 * s, false));
      break;
    }
    case 'fridge': box(L, T, w, d); ctx.beginPath(); ctx.moveTo(L, T); ctx.lineTo(L + w, T + d); ctx.stroke(); break;
    case 'toilet': box(L + w * 0.1, T, w * 0.8, d * 0.28); ellipse(0, T + d * 0.6, w * 0.36, d * 0.3); break;
    case 'vanity': box(L, T, w, d); ellipse(0, T + d * 0.5, w * 0.25, d * 0.28); break;
    case 'shower': box(L, T, w, d); ctx.beginPath(); ctx.moveTo(L, T); ctx.lineTo(L + w, T + d); ctx.moveTo(L + w, T); ctx.lineTo(L, T + d); ctx.stroke(); circle(0, 0, 0.15 * s, false); break;
    case 'shelf': box(L, T, w, d); ctx.beginPath(); ctx.moveTo(L, 0); ctx.lineTo(L + w, 0); ctx.stroke(); break;
    case 'car': {
      ctx.fillStyle = 'rgba(210,214,218,0.95)';
      ctx.beginPath();
      const r = Math.min(w, d) * 0.18;
      ctx.moveTo(L + r, T); ctx.lineTo(L + w - r, T); ctx.quadraticCurveTo(L + w, T, L + w, T + r);
      ctx.lineTo(L + w, T + d - r); ctx.quadraticCurveTo(L + w, T + d, L + w - r, T + d);
      ctx.lineTo(L + r, T + d); ctx.quadraticCurveTo(L, T + d, L, T + d - r); ctx.lineTo(L, T + r); ctx.quadraticCurveTo(L, T, L + r, T);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(80,95,105,0.5)';
      box(L + w * 0.12, T + d * 0.55, w * 0.76, d * 0.13); // windscreen (front of car is +y)
      box(L + w * 0.12, T + d * 0.2, w * 0.76, d * 0.1);   // rear window
      break;
    }
    case 'tree': ctx.fillStyle = 'rgba(95,138,82,0.45)'; ctx.strokeStyle = '#5f8a52'; circle(0, 0, 2.4 * s); circle(0, 0, 0.4 * s); break;
    case 'shrub': ctx.fillStyle = 'rgba(95,138,82,0.55)'; ctx.strokeStyle = '#5f8a52'; circle(0, 0, w / 2); break;
    case 'plant': ctx.fillStyle = 'rgba(95,138,82,0.5)'; ctx.strokeStyle = '#5f8a52'; circle(0, 0, w * 0.4); break;
    case 'stone': ctx.fillStyle = 'rgba(200,195,182,0.9)'; ctx.strokeStyle = '#a9a294'; ellipse(0, 0, w / 2, d / 2); break;
    default: box(L, T, w, d);
  }
  ctx.restore();
}
