import type { BubbleKind } from './endless';

export type SpecialBubbleKind = Exclude<BubbleKind, 'normal'>;
type Palette = {light: string; base: string; edge: string; ink: string; name: string};

/** Separate silhouettes, patterns and names still identify the balls without colour. */
export const SPECIAL_BUBBLE_ART: Record<SpecialBubbleKind, Palette> = {
  freeze: {light: '#d4faff', base: '#51c5ed', edge: '#147caa', ink: '#125979', name: '冰凍'},
  shrink: {light: '#d4ffe6', base: '#62d49c', edge: '#22855c', ink: '#195d42', name: '縮小'},
  bomb: {light: '#ffd7d0', base: '#fa8980', edge: '#ad3d4c', ink: '#8d293d', name: '炸彈'},
  gold: {light: '#fff3af', base: '#f7cc45', edge: '#b27c12', ink: '#805817', name: '黃金'},
  grow: {light: '#ffe1b1', base: '#f6a354', edge: '#b65a1c', ink: '#8b481c', name: '膨脹'},
  fast: {light: '#ffd5e8', base: '#ee7eb4', edge: '#ac3575', ink: '#842653', name: '高速'},
  split: {light: '#d5e4ff', base: '#8da8f3', edge: '#495eae', ink: '#3c4789', name: '分裂'},
  boss: {light: '#ecd8ff', base: '#b287e3', edge: '#7144a4', ink: '#5a337c', name: '魔王'},
};

type Context = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

function line(ctx: Context, x1: number, y1: number, x2: number, y2: number) {
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
}

function polygon(ctx: Context, points: [number, number][], fill = true) {
  ctx.beginPath(); points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath(); if (fill) ctx.fill(); ctx.stroke();
}

function star(ctx: Context, x: number, y: number, radius: number) {
  const points: [number, number][] = Array.from({length: 10}, (_, i) => {
    const angle = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? radius * .46 : radius;
    return [x + Math.cos(angle) * r, y + Math.sin(angle) * r];
  });
  polygon(ctx, points);
}

function arrow(ctx: Context, fromX: number, fromY: number, toX: number, toY: number, head = 11) {
  const angle = Math.atan2(toY - fromY, toX - fromX);
  line(ctx, fromX, fromY, toX, toY);
  ctx.beginPath();
  ctx.moveTo(toX - Math.cos(angle - .65) * head, toY - Math.sin(angle - .65) * head);
  ctx.lineTo(toX, toY);
  ctx.lineTo(toX - Math.cos(angle + .65) * head, toY - Math.sin(angle + .65) * head);
  ctx.stroke();
}

function drawPattern(ctx: Context, kind: SpecialBubbleKind, palette: Palette) {
  ctx.save();
  ctx.strokeStyle = palette.edge; ctx.fillStyle = palette.edge; ctx.lineWidth = 4;
  ctx.globalAlpha = .35;
  for (let i = 0; i < 12; i++) {
    const angle = i * TAU / 12, x = 130 + Math.cos(angle) * 103, y = 130 + Math.sin(angle) * 103;
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
    if (kind === 'freeze') {
      polygon(ctx, [[-10, 0], [0, -7], [10, 0], [0, 7]], false);
    } else if (kind === 'shrink') {
      arrow(ctx, 7, 0, -8, 0, 8);
    } else if (kind === 'bomb') {
      ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.fill();
    } else if (kind === 'gold') {
      ctx.lineWidth = 2; star(ctx, 0, 0, 8);
    } else if (kind === 'grow') {
      arrow(ctx, -9, 0, 7, 0, 8);
    } else if (kind === 'fast') {
      ctx.lineWidth = 6; line(ctx, -8, -8, 7, 5); line(ctx, -8, 1, 7, 14);
    } else if (kind === 'split') {
      ctx.beginPath(); ctx.arc(0, -5, 4, 0, TAU); ctx.arc(0, 5, 4, 0, TAU); ctx.stroke();
    } else {
      polygon(ctx, [[-7, 0], [0, -8], [7, 0], [0, 8]]);
    }
    ctx.restore();
  }
  ctx.restore();
}

/** Icons are paths, not Unicode glyphs, so Android font coverage is irrelevant. */
function drawIcon(ctx: Context, kind: SpecialBubbleKind, palette: Palette) {
  ctx.save(); ctx.translate(130, 55);
  ctx.strokeStyle = palette.ink; ctx.fillStyle = palette.ink;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 6;
  if (kind === 'freeze') {
    for (let i = 0; i < 6; i++) {
      ctx.save(); ctx.rotate(i * TAU / 6);
      line(ctx, 0, 0, 0, -28);
      line(ctx, 0, -17, -8, -23); line(ctx, 0, -17, 8, -23);
      ctx.restore();
    }
    ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.fill();
  } else if (kind === 'shrink' || kind === 'grow') {
    for (let i = 0; i < 4; i++) {
      ctx.save(); ctx.rotate(Math.PI / 4 + i * Math.PI / 2);
      if (kind === 'shrink') arrow(ctx, 0, -29, 0, -9, 10);
      else arrow(ctx, 0, -9, 0, -29, 10);
      ctx.restore();
    }
    if (kind === 'shrink') {ctx.beginPath(); ctx.arc(0, 0, 4, 0, TAU); ctx.fill();}
    else {ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.stroke();}
  } else if (kind === 'bomb') {
    ctx.beginPath(); ctx.arc(-3, 7, 21, 0, TAU); ctx.fill();
    ctx.save(); ctx.translate(10, -12); ctx.rotate(.4); ctx.fillRect(-6, -5, 12, 12); ctx.restore();
    ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(12, -16); ctx.quadraticCurveTo(12, -28, 23, -24); ctx.stroke();
    ctx.lineWidth = 3; line(ctx, 25, -28, 29, -32); line(ctx, 28, -23, 33, -23);
    ctx.fillStyle = '#fffdf7'; ctx.beginPath(); ctx.ellipse(-10, -1, 7, 4, -.6, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(-8, 10, 2, 0, TAU); ctx.arc(4, 10, 2, 0, TAU); ctx.fill();
  } else if (kind === 'gold') {
    ctx.fillStyle = '#f2bc28'; ctx.lineWidth = 5; star(ctx, 0, 0, 30);
    ctx.fillStyle = palette.ink;
    ctx.beginPath(); ctx.arc(-7, 0, 2.4, 0, TAU); ctx.arc(7, 0, 2.4, 0, TAU); ctx.fill();
    ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 6, 5, 0, Math.PI); ctx.stroke();
  } else if (kind === 'fast') {
    ctx.lineWidth = 4;
    polygon(ctx, [[5, -30], [-19, 4], [-3, 4], [-9, 30], [23, -8], [6, -8]]);
    ctx.lineWidth = 4; line(ctx, -30, -12, -18, -12); line(ctx, 20, 17, 30, 17);
  } else if (kind === 'split') {
    ctx.lineWidth = 4;
    ctx.fillStyle = palette.base; ctx.beginPath(); ctx.arc(-13, 4, 17, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fffdf7'; ctx.beginPath(); ctx.arc(13, 4, 17, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = palette.ink;
    for (const x of [-13, 13]) {ctx.beginPath(); ctx.arc(x - 4, 3, 1.8, 0, TAU); ctx.arc(x + 4, 3, 1.8, 0, TAU); ctx.fill();}
    ctx.lineWidth = 3; arrow(ctx, -5, -20, -20, -27, 7); arrow(ctx, 5, -20, 20, -27, 7);
  } else {
    ctx.lineWidth = 4.5; ctx.fillStyle = '#ffe29a';
    polygon(ctx, [[-27, -18], [-14, -3], [0, -25], [14, -3], [27, -18], [22, 22], [-22, 22]]);
    ctx.fillStyle = '#fff8df';
    for (const [x, y] of [[-27, -18], [0, -25], [27, -18]]) {ctx.beginPath(); ctx.arc(x, y, 4, 0, TAU); ctx.fill(); ctx.stroke();}
    ctx.fillStyle = palette.base; polygon(ctx, [[0, 0], [6, 8], [0, 16], [-6, 8]]);
    ctx.lineWidth = 3; line(ctx, -20, 22, 20, 22);
  }
  ctx.restore();
}

/** Generated once per kind; all artwork is clipped to the collision circle. */
export function createSpecialBubbleCanvas(kind: SpecialBubbleKind): HTMLCanvasElement {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 260;
  const ctx = canvas.getContext('2d')!, palette = SPECIAL_BUBBLE_ART[kind];
  ctx.save(); ctx.beginPath(); ctx.arc(130, 130, 124, 0, TAU); ctx.clip();
  const gradient = ctx.createLinearGradient(30, 15, 230, 250);
  gradient.addColorStop(0, palette.light); gradient.addColorStop(.6, palette.base); gradient.addColorStop(1, palette.edge);
  ctx.beginPath(); ctx.arc(130, 130, 120, 0, TAU); ctx.fillStyle = gradient; ctx.fill();
  ctx.strokeStyle = palette.edge; ctx.lineWidth = 8; ctx.stroke();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; drawPattern(ctx, kind, palette);
  // The icon, equation and name each get a separate high-contrast space.
  ctx.beginPath(); ctx.arc(130, 55, 38, 0, TAU); ctx.fillStyle = '#fffdf5'; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = palette.edge; ctx.stroke();
  drawIcon(ctx, kind, palette);
  ctx.beginPath(); ctx.roundRect(20, 94, 220, 93, 22); ctx.fillStyle = '#fffdfa'; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = palette.edge; ctx.stroke();
  ctx.beginPath(); ctx.roundRect(62, 193, 136, 40, 19); ctx.fillStyle = '#fffdf5'; ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = palette.edge; ctx.stroke();
  ctx.restore();
  return canvas;
}
