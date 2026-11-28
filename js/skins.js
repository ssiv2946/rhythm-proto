'use strict';
/* ===== 스킨: 기어(레인판 틀) · 노트 · 롱노트 · 히트 이펙트 — 전부 코드로 직접 그린 오리지널 디자인 ===== */

/* ---------------- 기어 스킨 ----------------
   plate 레인판색 / pil 기둥 그라데이션 / stripe·stripe2 포인트색 / trim 금속 테두리색 / pad 패드 눌림색 / base 패드 바닥색
   shape 패드 모양 round|arch|hex|spike|square / deco 기둥 장식 / emblem 패드영역 중앙 문양 / part 떠다니는 입자 */
const GEAR_SKINS = [
  { id: 'default', name: 'THEME',   p: { plate: '#02030a', pil: ['rgba(18,20,34,.92)', 'rgba(8,9,18,.96)'], stripe: null, shape: 'round', deco: 'none', emblem: 'none', part: 'none' } },
  { id: 'royal',   name: 'ROYAL',   p: { plate: '#07050a', pil: ['#2a1a22', '#120a10'], stripe: '#ff4f6d', stripe2: '#c8334f', trim: '#c9ced8', pad: '#ff4f6d', base: '#3a1520', shape: 'arch', deco: 'ribbon', emblem: 'diamond', part: 'sparkle' } },
  { id: 'circuit', name: 'CIRCUIT', p: { plate: '#02050c', pil: ['#0c1830', '#050a18'], stripe: '#00e5ff', stripe2: '#ff2fb4', trim: '#2a6a9a', pad: '#00e5ff', base: '#0a2038', shape: 'hex', deco: 'circuit', emblem: 'hex', part: 'data' } },
  { id: 'sakura',  name: 'SAKURA',  p: { plate: '#0a0509', pil: ['#3a1a2e', '#180a14'], stripe: '#ff9ac8', stripe2: '#ffd6e8', trim: '#f0b8d0', pad: '#ff7ab8', base: '#3a1830', shape: 'round', deco: 'branch', emblem: 'flower', part: 'petal' } },
  { id: 'flame',   name: 'FLAME',   p: { plate: '#0a0300', pil: ['#3a1408', '#160600'], stripe: '#ff7a1a', stripe2: '#ffd23d', trim: '#8a3a10', pad: '#ff7a1a', base: '#3a1608', shape: 'spike', deco: 'flame', emblem: 'flame', part: 'ember' } },
  { id: 'frost',   name: 'FROST',   p: { plate: '#020812', pil: ['#16304e', '#08121f'], stripe: '#9be0ff', stripe2: '#ffffff', trim: '#b8dcf5', pad: '#7ad0ff', base: '#12284a', shape: 'hex', deco: 'frost', emblem: 'snow', part: 'snow' } },
  { id: 'arcane',  name: 'ARCANE',  p: { plate: '#05020c', pil: ['#241442', '#0c0618'], stripe: '#b98cff', stripe2: '#ffe066', trim: '#7a5cc0', pad: '#b98cff', base: '#1e1038', shape: 'arch', deco: 'rune', emblem: 'rune', part: 'sparkle' } },
  { id: 'baroque', name: 'BAROQUE', p: { plate: '#080600', pil: ['#3a2c0e', '#150f03'], stripe: '#ffc247', stripe2: '#fff0b8', trim: '#e0a52a', pad: '#ffc247', base: '#342608', shape: 'arch', deco: 'scroll', emblem: 'diamond', part: 'sparkle' } },
  { id: 'mono',    name: 'MONO',    p: { plate: '#000000', pil: ['rgba(30,30,32,.95)', 'rgba(8,8,9,.98)'], stripe: '#e8ecff', shape: 'square', deco: 'none', emblem: 'none', part: 'none' } }
];

/* ---------------- 노트 스킨 ----------------
   white/blue = [본색, 포인트색, 보석색]  style 모양 · hb 롱노트 몸통 · fx 히트 이펙트 */
const NOTE_SKINS = [
  { id: 'default', name: 'BASIC',   style: 'bar',     hb: 'plain',  fx: 'burst', white: ['#f4f6ff', '#8f9bff', '#8f9bff'], blue: ['#46d9ff', '#1b86c8', '#1b86c8'] },
  { id: 'royal',   name: 'ROYAL',   style: 'royal',   hb: 'stripe', fx: 'burst', white: ['#f6f4f8', '#b9b4c4', '#e0304f'], blue: ['#dfe9f7', '#9db4d4', '#2f7bff'] },
  { id: 'crystal', name: 'CRYSTAL', style: 'crystal', hb: 'glint',  fx: 'burst', white: ['#e8f6ff', '#7ac4ee', '#ffffff'], blue: ['#7af0ff', '#1ba0d8', '#ffffff'] },
  { id: 'sakura',  name: 'SAKURA',  style: 'sakura',  hb: 'wave',   fx: 'petal', white: ['#ffe4f0', '#ff9ac8', '#ff5fa2'], blue: ['#ffd0e6', '#ff7ab8', '#e0407f'] },
  { id: 'flame',   name: 'FLAME',   style: 'flame',   hb: 'wave',   fx: 'ember', white: ['#ffe9a0', '#ff9a1a', '#fff6d0'], blue: ['#ffb060', '#e0401a', '#ffe9a0'] },
  { id: 'circuit', name: 'CIRCUIT', style: 'circuit', hb: 'flow',   fx: 'burst', white: ['#ff4fd8', '#ffd0f4', '#ffffff'], blue: ['#00e5ff', '#c8faff', '#ffffff'] },
  { id: 'arcane',  name: 'ARCANE',  style: 'arcane',  hb: 'stripe', fx: 'burst', white: ['#c8a8ff', '#6a44c0', '#ffe066'], blue: ['#9fb8ff', '#4a5ed0', '#ffe066'] },
  { id: 'baroque', name: 'BAROQUE', style: 'baroque', hb: 'stripe', fx: 'burst', white: ['#fff0b8', '#e0a52a', '#e0304f'], blue: ['#ffd36a', '#b8791a', '#2f9bff'] },
  { id: 'neon',    name: 'NEON',    style: 'neon',    hb: 'plain',  fx: 'burst', white: ['#ff4fd8', '#ffd0f4', '#ffffff'], blue: ['#00e5ff', '#c8faff', '#ffffff'] }
];

const getGear = () => GEAR_SKINS.find(x => x.id === S.gearSkin) || GEAR_SKINS[0];
const getNoteSkin = () => NOTE_SKINS.find(x => x.id === S.noteSkin) || NOTE_SKINS[0];

/* ---------------- 작은 도형 도우미 ---------------- */
function star4(c, cx, cy, r, k) { // 4갈래 별
  k = k || 0.28; c.beginPath();
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 - Math.PI / 2, rr_ = i % 2 ? r * k : r; c[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rr_, cy + Math.sin(a) * rr_); }
  c.closePath();
}
function diamond(c, cx, cy, rx, ry) { c.beginPath(); c.moveTo(cx, cy - ry); c.lineTo(cx + rx, cy); c.lineTo(cx, cy + ry); c.lineTo(cx - rx, cy); c.closePath(); }
function hexP(c, cx, cy, r) { c.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + Math.PI / 6; c[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r); } c.closePath(); }
function flower(c, cx, cy, r, col, core) {
  c.fillStyle = col; for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5 - Math.PI / 2; c.beginPath(); c.arc(cx + Math.cos(a) * r * 0.62, cy + Math.sin(a) * r * 0.62, r * 0.46, 0, 6.3); c.fill(); }
  c.fillStyle = core; c.beginPath(); c.arc(cx, cy, r * 0.3, 0, 6.3); c.fill();
}
function vgrad(c, y0, y1, a, b) { const g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, a); g.addColorStop(1, b); return g; }

/* ---------------- 노트 ---------------- */
function drawNoteShape(c, style, x, y, w, h, col, now, seed) {
  const top = y - h, cx = x + w / 2, cy = y - h / 2, t = (now || 0) / 1000, ph = (seed || 0) * 1.7;
  switch (style) {
    case 'royal': { // 은빛 받침 + 가운데 보석
      c.fillStyle = vgrad(c, top, y, col[0], col[1]); rr(c, x, top, w, h, h * 0.32); c.fill();
      c.strokeStyle = 'rgba(40,36,56,.55)'; c.lineWidth = 1.2; rr(c, x + 0.6, top + 0.6, w - 1.2, h - 1.2, h * 0.32); c.stroke();
      c.fillStyle = 'rgba(255,255,255,.7)'; c.fillRect(x + h * 0.4, top + h * 0.12, w - h * 0.8, h * 0.1);
      const gr = h * 0.72; diamond(c, cx, cy, gr * 0.9, gr * 0.62); c.fillStyle = col[2]; c.fill();
      c.fillStyle = 'rgba(255,255,255,.55)'; diamond(c, cx - gr * 0.12, cy - gr * 0.12, gr * 0.32, gr * 0.2); c.fill();
      c.fillStyle = col[2]; for (const sx of [x + h * 0.55, x + w - h * 0.55]) { diamond(c, sx, cy, h * 0.16, h * 0.16); c.fill(); } break; }
    case 'crystal': { // 면이 나뉜 보석
      const k = h * 0.4; c.beginPath(); c.moveTo(x + k, top); c.lineTo(x + w - k, top); c.lineTo(x + w, cy); c.lineTo(x + w - k, y); c.lineTo(x + k, y); c.lineTo(x, cy); c.closePath();
      c.fillStyle = vgrad(c, top, y, col[0], col[1]); c.fill();
      c.strokeStyle = 'rgba(255,255,255,.65)'; c.lineWidth = 1; c.stroke();
      c.beginPath(); c.moveTo(x + k, top); c.lineTo(cx - w * 0.12, cy); c.lineTo(x + k, y); c.moveTo(x + w - k, top); c.lineTo(cx + w * 0.12, cy); c.lineTo(x + w - k, y); c.moveTo(cx - w * 0.12, cy); c.lineTo(cx + w * 0.12, cy); c.stroke();
      c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.moveTo(x + k, top + 1); c.lineTo(x + w - k, top + 1); c.lineTo(x + w - k - h * 0.2, top + h * 0.3); c.lineTo(x + k + h * 0.2, top + h * 0.3); c.closePath(); c.fill();
      const tw = 0.5 + 0.5 * Math.sin(t * 5 + ph); c.fillStyle = col[2]; c.globalAlpha *= 0.35 + 0.65 * tw; star4(c, x + w * (0.3 + 0.4 * ((seed || 0) % 3) / 2), cy, h * (0.28 + 0.2 * tw)); c.fill(); c.globalAlpha /= 0.35 + 0.65 * tw; break; }
    case 'sakura': { // 꽃 장식 알약
      c.fillStyle = vgrad(c, top, y, col[0], col[1]); rr(c, x, top, w, h, h / 2); c.fill();
      c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 1.2; rr(c, x + 0.6, top + 0.6, w - 1.2, h - 1.2, h / 2); c.stroke();
      flower(c, cx, cy, h * 0.46, col[2], '#fff3a0');
      for (const sx of [x + h * 0.62, x + w - h * 0.62]) { c.fillStyle = col[2]; c.globalAlpha *= 0.6; c.beginPath(); c.arc(sx, cy, h * 0.12, 0, 6.3); c.fill(); c.globalAlpha /= 0.6; } break; }
    case 'flame': { // 위로 일렁이는 불꽃
      c.fillStyle = vgrad(c, top, y, col[0], col[1]); rr(c, x, top + h * 0.12, w, h * 0.88, h * 0.3); c.fill();
      const n = Math.max(3, Math.round(w / (h * 0.7))), fw = w / n;
      for (let i = 0; i < n; i++) { const fl = 0.55 + 0.45 * Math.sin(t * 9 + i * 1.9 + ph), fx0 = x + i * fw;
        c.fillStyle = col[1]; c.beginPath(); c.moveTo(fx0 + fw * 0.08, top + h * 0.3); c.quadraticCurveTo(fx0 + fw * 0.2, top - h * 0.1 * fl, fx0 + fw * 0.5, top - h * 0.55 * fl); c.quadraticCurveTo(fx0 + fw * 0.8, top - h * 0.1 * fl, fx0 + fw * 0.92, top + h * 0.3); c.closePath(); c.fill();
        c.fillStyle = col[2]; c.beginPath(); c.moveTo(fx0 + fw * 0.3, top + h * 0.32); c.quadraticCurveTo(fx0 + fw * 0.5, top - h * 0.1 * fl, fx0 + fw * 0.5, top - h * 0.3 * fl); c.quadraticCurveTo(fx0 + fw * 0.55, top, fx0 + fw * 0.7, top + h * 0.32); c.closePath(); c.fill(); }
      c.fillStyle = col[2]; c.globalAlpha *= 0.8; rr(c, x + h * 0.3, y - h * 0.36, w - h * 0.6, h * 0.14, h * 0.07); c.fill(); c.globalAlpha /= 0.8; break; }
    case 'circuit': { // 회로 기판 + 스캔 라인
      c.fillStyle = '#080d1c'; rr(c, x, top, w, h, h * 0.25); c.fill();
      c.strokeStyle = col[0]; c.lineWidth = Math.max(1.5, h * 0.1); rr(c, x + 1, top + 1, w - 2, h - 2, h * 0.25); c.stroke();
      c.strokeStyle = col[0]; c.globalAlpha *= 0.6; c.lineWidth = 1.2; c.beginPath();
      c.moveTo(x + h * 0.3, cy); c.lineTo(cx - h * 0.9, cy); c.lineTo(cx - h * 0.7, top + h * 0.28); c.lineTo(cx - h * 0.35, top + h * 0.28);
      c.moveTo(x + w - h * 0.3, cy); c.lineTo(cx + h * 0.9, cy); c.lineTo(cx + h * 0.7, y - h * 0.28); c.lineTo(cx + h * 0.35, y - h * 0.28); c.stroke(); c.globalAlpha /= 0.6;
      const sc = (((t * 0.9 + ph) % 1) + 1) % 1; c.fillStyle = col[1]; c.globalAlpha *= 0.5; c.fillRect(x + sc * (w - h * 0.4), top + 2, h * 0.4, h - 4); c.globalAlpha /= 0.5;
      const pu = 0.6 + 0.4 * Math.sin(t * 6 + ph); c.fillStyle = col[2]; hexP(c, cx, cy, h * 0.28 * (0.8 + 0.3 * pu)); c.fill(); break; }
    case 'arcane': { // 보라빛 룬 별
      c.fillStyle = vgrad(c, top, y, col[0], col[1]); rr(c, x, top, w, h, h * 0.3); c.fill();
      c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 1.2; rr(c, x + 0.6, top + 0.6, w - 1.2, h - 1.2, h * 0.3); c.stroke();
      const tw = 0.75 + 0.25 * Math.sin(t * 4 + ph); c.fillStyle = col[2]; star4(c, cx, cy, h * 0.78 * tw, 0.22); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(cx, cy, h * 0.1, 0, 6.3); c.fill();
      c.fillStyle = col[2]; for (const sx of [x + h * 0.5, x + w - h * 0.5]) { c.beginPath(); c.arc(sx, cy, h * 0.1, 0, 6.3); c.fill(); } break; }
    case 'baroque': { // 금빛 소용돌이 끝장식
      c.fillStyle = vgrad(c, top, y, col[0], col[1]); rr(c, x + h * 0.3, top + h * 0.1, w - h * 0.6, h * 0.8, h * 0.2); c.fill();
      for (const [sx, d] of [[x + h * 0.42, -1], [x + w - h * 0.42, 1]]) {
        c.fillStyle = vgrad(c, top, y, col[0], col[1]); c.beginPath(); c.arc(sx, cy, h * 0.5, 0, 6.3); c.fill();
        c.strokeStyle = 'rgba(90,50,0,.55)'; c.lineWidth = 1.2; c.beginPath(); c.arc(sx, cy, h * 0.5, 0, 6.3); c.stroke();
        c.beginPath(); c.arc(sx + d * h * 0.05, cy, h * 0.26, d > 0 ? 0.6 : 3.7, d > 0 ? 5.2 : 8.3); c.stroke(); }
      c.strokeStyle = 'rgba(90,50,0,.5)'; c.lineWidth = 1.2; rr(c, x + h * 0.3, top + h * 0.1, w - h * 0.6, h * 0.8, h * 0.2); c.stroke();
      c.fillStyle = col[2]; diamond(c, cx, cy, h * 0.55, h * 0.4); c.fill(); c.fillStyle = 'rgba(255,255,255,.55)'; diamond(c, cx - h * 0.1, cy - h * 0.08, h * 0.2, h * 0.13); c.fill(); break; }
    case 'neon':
      c.fillStyle = '#080b18'; rr(c, x, top, w, h, h * 0.3); c.fill();
      c.strokeStyle = col[0]; c.lineWidth = Math.max(2, h * 0.13); rr(c, x + 1, top + 1, w - 2, h - 2, h * 0.3); c.stroke();
      c.fillStyle = col[1]; c.fillRect(x + w * 0.18, top + h / 2 - 1, w * 0.64, 2); break;
    default: // bar
      c.fillStyle = col[0]; rr(c, x, top, w, h, h * 0.35); c.fill();
      c.fillStyle = col[1]; rr(c, x, y - h * 0.28, w, h * 0.28, h * 0.2); c.fill();
  }
}

/* ---------------- 롱노트 몸통 (스킨 따라 모양·움직임이 달라짐) ---------------- */
function drawHoldBody(c, sk, x0, laneW, top, bot, col, now, holding) {
  const bw = laneW * 0.6, x = x0 + laneW * 0.2, h = bot - top, t = now / 1000; if (h <= 1) return;
  const ga = c.globalAlpha;
  c.save(); rr(c, x, top, bw, h, Math.min(8, bw * 0.3)); c.clip();
  const g = c.createLinearGradient(x, 0, x + bw, 0);
  g.addColorStop(0, col[1]); g.addColorStop(0.5, col[0]); g.addColorStop(1, col[1]);
  c.globalAlpha = ga * (holding ? 0.92 : 0.6); c.fillStyle = g; c.fillRect(x, top, bw, h);
  c.globalAlpha = ga * (holding ? 0.8 : 0.5);
  switch (sk.hb) {
    case 'stripe': { // 대각선 줄무늬가 위로 흐름
      c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = Math.max(3, bw * 0.12); const sp = bw * 0.9, off = (t * 60) % sp; c.beginPath();
      for (let yy = top - bw + (off - sp); yy < bot + bw; yy += sp) { c.moveTo(x - 2, yy + bw); c.lineTo(x + bw + 2, yy); } c.stroke(); break; }
    case 'wave': { // 일렁이는 물결선
      c.strokeStyle = 'rgba(255,255,255,.65)'; c.lineWidth = Math.max(2, bw * 0.08);
      for (const k of [0.3, 0.7]) { c.beginPath(); for (let yy = top; yy <= bot; yy += 6) { const xx = x + bw * (k + 0.1 * Math.sin(yy * 0.05 - t * 6 + k * 5)); yy === top ? c.moveTo(xx, yy) : c.lineTo(xx, yy); } c.stroke(); } break; }
    case 'flow': { // 점선이 빠르게 위로 흐름
      c.strokeStyle = col[2]; c.lineWidth = 2; c.setLineDash([8, 10]); c.lineDashOffset = (t * 90) % 18; c.beginPath(); c.moveTo(x + bw * 0.5, bot); c.lineTo(x + bw * 0.5, top); c.stroke(); c.setLineDash([]);
      c.strokeStyle = col[0]; c.beginPath(); c.moveTo(x + 1, top); c.lineTo(x + 1, bot); c.moveTo(x + bw - 1, top); c.lineTo(x + bw - 1, bot); c.stroke(); break; }
    case 'glint': { // 반짝이는 빛 줄기
      const gy = top + ((t * 0.6) % 1) * h; c.fillStyle = 'rgba(255,255,255,.55)'; c.fillRect(x, gy - 10, bw, 20); c.fillStyle = 'rgba(255,255,255,.25)'; c.fillRect(x + bw * 0.4, top, bw * 0.2, h); break; }
    default: c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(x + bw * 0.4, top, bw * 0.2, h);
  }
  c.restore(); c.globalAlpha = ga;
  c.strokeStyle = col[0]; c.lineWidth = 1.5; c.globalAlpha = ga * 0.8; rr(c, x, top, bw, h, Math.min(8, bw * 0.3)); c.stroke(); c.globalAlpha = ga;
}

/* ---------------- 히트 이펙트 ---------------- */
function drawHitFx(c, fx, x0, laneW, judgeY, col, now, kind) {
  const age = now - fx.t, D = 340; if (age >= D) return; const p = age / D, e = 1 - p, cx = x0 + laneW / 2;
  c.save(); c.globalAlpha = e;
  if (kind === 'petal') {
    c.fillStyle = col[2]; for (let i = 0; i < 6; i++) { const a = i * 1.047 + fx.t * 0.01, r = laneW * (0.2 + 0.7 * p); c.beginPath(); c.ellipse(cx + Math.cos(a) * r, judgeY + Math.sin(a) * r * 0.6 - p * laneW * 0.3, laneW * 0.1 * e + 1, laneW * 0.06 * e + 1, a, 0, 6.3); c.fill(); }
  } else if (kind === 'ember') {
    c.fillStyle = col[2]; for (let i = 0; i < 7; i++) { const sx = cx + (((i * 53 + fx.t) % 100) / 100 - 0.5) * laneW * 0.9, up = laneW * (0.3 + ((i * 37) % 60) / 100) * p * 1.6; c.beginPath(); c.arc(sx, judgeY - up, 2.2 * e + 0.5, 0, 6.3); c.fill(); }
    c.fillStyle = col[0]; c.globalAlpha = e * 0.6; c.fillRect(x0 + laneW * 0.1, judgeY - laneW * 0.9 * p, laneW * 0.8, laneW * 0.9 * p * 0.5);
  } else {
    c.strokeStyle = col[0]; c.lineWidth = 3 * e + 0.5; c.beginPath(); c.arc(cx, judgeY, laneW * (0.25 + 0.6 * p), 0, 6.3); c.stroke();
    c.fillStyle = col[2] === '#ffffff' ? '#fff' : col[2]; star4(c, cx, judgeY, laneW * 0.55 * (1 - 0.5 * p), 0.2); c.fill();
  }
  c.restore();
}

/* ---------------- 기어(틀) ---------------- */
function gearPadPath(c, shape, x, y, w, h) {
  if (shape === 'square') { c.beginPath(); c.rect(x, y, w, h); }
  else if (shape === 'arch') { const k = w / 2; c.beginPath(); c.moveTo(x, y + h); c.lineTo(x, y + k * 0.9); c.quadraticCurveTo(x, y, x + k, y - h * 0.04); c.quadraticCurveTo(x + w, y, x + w, y + k * 0.9); c.lineTo(x + w, y + h); c.closePath(); }
  else if (shape === 'hex') { const k = Math.min(w, h) * 0.3; c.beginPath(); c.moveTo(x + k, y); c.lineTo(x + w - k, y); c.lineTo(x + w, y + k); c.lineTo(x + w, y + h - k); c.lineTo(x + w - k, y + h); c.lineTo(x + k, y + h); c.lineTo(x, y + h - k); c.lineTo(x, y + k); c.closePath(); }
  else if (shape === 'spike') { c.beginPath(); c.moveTo(x, y + h); c.lineTo(x, y + h * 0.22); c.lineTo(x + w * 0.25, y + h * 0.1); c.lineTo(x + w / 2, y - h * 0.04); c.lineTo(x + w * 0.75, y + h * 0.1); c.lineTo(x + w, y + h * 0.22); c.lineTo(x + w, y + h); c.closePath(); }
  else rr(c, x, y, w, h, Math.min(10, w * 0.2));
}

/* 기둥 한 개의 장식 (정적 — 캐시에 그려짐) */
function gearPillarDeco(c, p, ac, sx, pil, H, judgeY, side) {
  const tr = p.trim || ac, s2 = p.stripe2 || ac, top = 0, bot = judgeY;
  c.save(); c.beginPath(); c.rect(sx, 0, pil, H); c.clip();
  switch (p.deco) {
    case 'ribbon': { // 엇갈린 리본
      const seg = pil * 2.6; c.fillStyle = p.stripe2; 
      for (let y0 = -seg * 0.3; y0 < bot; y0 += seg) for (const d of [1, -1]) {
        c.globalAlpha = 0.85; c.beginPath(); const a = d > 0 ? sx : sx + pil, b = d > 0 ? sx + pil : sx, w = pil * 0.42;
        c.moveTo(a, y0); c.lineTo(a + d * w, y0); c.lineTo(b + d * w * 0.0, y0 + seg * 0.9); c.lineTo(b - d * w, y0 + seg * 0.9); c.closePath(); c.fill();
        c.globalAlpha = 0.35; c.fillStyle = '#000'; c.beginPath(); c.moveTo(a + d * w * 0.5, y0); c.lineTo(a + d * w, y0); c.lineTo(b, y0 + seg * 0.9); c.lineTo(b - d * w * 0.4, y0 + seg * 0.9); c.closePath(); c.fill(); c.fillStyle = p.stripe2; }
      c.globalAlpha = 1; c.fillStyle = tr; c.fillRect(side < 0 ? sx : sx + pil - 2, 0, 2, H); c.fillRect(side < 0 ? sx + pil - 2 : sx, 0, 2, H); c.globalAlpha = 1;
      c.fillStyle = tr; star4(c, sx + pil / 2, Math.max(14, pil * 0.7), pil * 0.34); c.fill(); break; }
    case 'circuit': { // 기판 선
      c.strokeStyle = ac; c.lineWidth = 1.2; c.globalAlpha = 0.45;
      for (let k = 0; k < 3; k++) { const bx = sx + pil * (0.2 + 0.3 * k); c.beginPath(); let yy = k * 17; c.moveTo(bx, 0);
        while (yy < bot) { c.lineTo(bx, yy + 40); c.lineTo(bx + pil * 0.14 * (k % 2 ? 1 : -1), yy + 54); c.lineTo(bx + pil * 0.14 * (k % 2 ? 1 : -1), yy + 90); c.lineTo(bx, yy + 104); yy += 104; } c.stroke();
        c.fillStyle = s2; for (let yy = 40 + k * 17; yy < bot; yy += 104) { c.fillRect(bx - 2, yy - 2, 4, 4); } }
      c.globalAlpha = 1; break; }
    case 'branch': { // 벚나무 가지
      c.strokeStyle = tr; c.lineWidth = 2; c.globalAlpha = 0.6; c.beginPath(); const bx = side < 0 ? sx + pil * 0.8 : sx + pil * 0.2; c.moveTo(bx, 0);
      for (let yy = 0; yy < bot; yy += 60) c.quadraticCurveTo(bx + (side < 0 ? -1 : 1) * pil * 0.5, yy + 30, bx, yy + 60); c.stroke(); c.globalAlpha = 1;
      for (let yy = 40; yy < bot; yy += 90) flower(c, sx + pil * (side < 0 ? 0.35 : 0.65), yy, pil * 0.22, p.stripe2, '#ffe066'); break; }
    case 'flame': { // 아래에서 타오르는 열기
      const g = c.createLinearGradient(0, H, 0, H * 0.35); g.addColorStop(0, 'rgba(255,122,26,.55)'); g.addColorStop(1, 'rgba(255,122,26,0)'); c.fillStyle = g; c.fillRect(sx, H * 0.35, pil, H * 0.65);
      c.fillStyle = tr; for (let yy = 0; yy < bot; yy += 34) { c.beginPath(); const e = side < 0 ? sx + pil : sx, d = side < 0 ? -1 : 1; c.moveTo(e, yy); c.lineTo(e + d * pil * 0.45, yy + 12); c.lineTo(e, yy + 26); c.closePath(); c.fill(); } break; }
    case 'frost': { // 얼음 결정
      c.strokeStyle = tr; c.globalAlpha = 0.5; c.lineWidth = 1.2;
      for (let yy = 30; yy < bot; yy += 80) { const cx = sx + pil / 2; c.beginPath(); for (let k = 0; k < 3; k++) { const a = k * 1.047; c.moveTo(cx - Math.cos(a) * pil * 0.34, yy - Math.sin(a) * pil * 0.34); c.lineTo(cx + Math.cos(a) * pil * 0.34, yy + Math.sin(a) * pil * 0.34); } c.stroke(); }
      c.globalAlpha = 0.25; c.beginPath(); for (let yy = 0; yy < bot; yy += 26) { c.moveTo(sx, yy); c.lineTo(sx + pil, yy + 14); } c.stroke(); c.globalAlpha = 1; break; }
    case 'rune': { // 룬 문자
      c.strokeStyle = s2; c.globalAlpha = 0.55; c.lineWidth = 1.4;
      for (let yy = 26; yy < bot; yy += 54) { const cx = sx + pil / 2, r = pil * 0.22, k = (yy / 54 | 0) % 3; c.beginPath();
        if (k === 0) { c.arc(cx, yy, r, 0, 6.3); c.moveTo(cx, yy - r * 1.5); c.lineTo(cx, yy + r * 1.5); } else if (k === 1) { c.moveTo(cx - r, yy + r); c.lineTo(cx, yy - r * 1.3); c.lineTo(cx + r, yy + r); c.moveTo(cx - r * 0.6, yy + r * 0.2); c.lineTo(cx + r * 0.6, yy + r * 0.2); } else { diamond(c, cx, yy, r, r * 1.3); c.moveTo(cx - r * 1.6, yy); c.lineTo(cx + r * 1.6, yy); } c.stroke(); }
      c.globalAlpha = 1; break; }
    case 'scroll': { // 금빛 소용돌이
      c.strokeStyle = tr; c.lineWidth = 2; c.globalAlpha = 0.8;
      for (let yy = 0; yy < bot; yy += 64) { c.beginPath(); const cx = sx + pil / 2; c.moveTo(cx, yy); c.bezierCurveTo(cx + pil * 0.5, yy + 10, cx + pil * 0.5, yy + 46, cx, yy + 32); c.bezierCurveTo(cx - pil * 0.5, yy + 18, cx - pil * 0.4, yy + 54, cx, yy + 64); c.stroke();
        c.fillStyle = p.stripe2; c.beginPath(); c.arc(cx, yy + 32, 2.4, 0, 6.3); c.fill(); }
      c.globalAlpha = 1; c.fillStyle = tr; c.fillRect(side < 0 ? sx : sx + pil - 2, 0, 2, H); c.fillRect(side < 0 ? sx + pil - 2 : sx, 0, 2, H); break; }
  }
  c.restore();
}

/* 패드 영역 중앙 문양 */
function gearEmblem(c, p, ac, cx, cy, r) {
  const tr = p.trim || ac; c.save(); c.globalAlpha = 0.9; c.lineWidth = Math.max(1.5, r * 0.07); c.strokeStyle = tr;
  switch (p.emblem) {
    case 'diamond': diamond(c, cx, cy, r, r * 1.12); c.stroke(); diamond(c, cx, cy, r * 0.66, r * 0.75); c.stroke(); c.fillStyle = ac; c.globalAlpha = 0.9; star4(c, cx, cy, r * 0.5); c.fill(); break;
    case 'hex': hexP(c, cx, cy, r); c.stroke(); hexP(c, cx, cy, r * 0.62); c.stroke(); c.fillStyle = ac; hexP(c, cx, cy, r * 0.28); c.fill(); break;
    case 'flower': flower(c, cx, cy, r * 0.95, p.stripe2, '#ffe066'); c.strokeStyle = tr; c.beginPath(); c.arc(cx, cy, r * 1.15, 0, 6.3); c.stroke(); break;
    case 'flame': c.fillStyle = ac; c.beginPath(); c.moveTo(cx, cy - r * 1.1); c.quadraticCurveTo(cx + r * 0.9, cy - r * 0.1, cx + r * 0.4, cy + r * 0.8); c.quadraticCurveTo(cx, cy + r * 1.1, cx - r * 0.4, cy + r * 0.8); c.quadraticCurveTo(cx - r * 0.9, cy - r * 0.1, cx, cy - r * 1.1); c.fill(); c.fillStyle = p.stripe2; c.beginPath(); c.arc(cx, cy + r * 0.3, r * 0.3, 0, 6.3); c.fill(); break;
    case 'snow': for (let k = 0; k < 3; k++) { const a = k * 1.047; c.beginPath(); c.moveTo(cx - Math.cos(a) * r, cy - Math.sin(a) * r); c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); c.stroke(); } c.fillStyle = ac; c.beginPath(); c.arc(cx, cy, r * 0.2, 0, 6.3); c.fill(); break;
    case 'rune': c.beginPath(); c.arc(cx, cy, r, 0, 6.3); c.stroke(); c.beginPath(); c.arc(cx, cy, r * 0.68, 0, 6.3); c.stroke(); c.strokeStyle = p.stripe2; star4(c, cx, cy, r * 0.62, 0.45); c.stroke(); break;
  }
  c.restore();
}

/* 정적 기어 그리기 — 큰 화면에서는 한 번만 그려서 캐시 */
function gearStatic(c, p, ac, L0, W, H) {
  const { laneW, pw, left, judgeY } = L0, pil = Math.max(10, laneW * 0.42);
  c.globalAlpha = 1;
  for (const [sx, side] of [[left - pil, -1], [left + pw, 1]]) {
    const gr = c.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, p.pil[0]); gr.addColorStop(1, p.pil[1]); c.fillStyle = gr; c.fillRect(sx, 0, pil, H);
    gearPillarDeco(c, p, ac, sx, pil, H, judgeY, side);
  }
  const top = judgeY + 6, h = H - top;
  if (h > 12) {
    const gr = c.createLinearGradient(0, top, 0, H); gr.addColorStop(0, 'rgba(12,14,26,.96)'); gr.addColorStop(1, 'rgba(4,5,12,.98)');
    c.fillStyle = gr; c.fillRect(left - pil, top, pw + pil * 2, h);
    if (p.base) { c.globalAlpha = 0.5; c.fillStyle = p.base; c.fillRect(left - pil, top, pw + pil * 2, h); c.globalAlpha = 1; }
    if (p.emblem && p.emblem !== 'none') gearEmblem(c, p, ac, left + pw / 2, top + h * 0.55, Math.min(h * 0.34, pw * 0.2));
    c.fillStyle = p.trim || ac; c.globalAlpha = 0.9; c.fillRect(left - pil, top, pw + pil * 2, 3); c.globalAlpha = 1;
  }
}

/* 움직이는 부분 — 네온 줄 맥동, 떠다니는 입자 */
function gearAnim(c, p, ac, L0, H, now) {
  const { laneW, pw, left, judgeY } = L0, pil = Math.max(10, laneW * 0.42), t = now / 1000;
  const pulse = 0.55 + 0.35 * Math.sin(t * 2.4);
  for (const sx of [left - pil, left + pw]) {
    const left_ = sx < left; c.fillStyle = ac; c.globalAlpha = pulse; c.fillRect(sx + (left_ ? pil * 0.62 : pil * 0.3), H * 0.05, Math.max(2, pil * 0.08), judgeY - H * 0.1);
    if (p.part && p.part !== 'none') {
      const N = 7; for (let i = 0; i < N; i++) {
        const sp = p.part === 'snow' || p.part === 'petal' ? 38 : p.part === 'ember' ? -60 : p.part === 'data' ? -120 : -22, ph = (i * 0.137 + (left_ ? 0 : 0.5)) % 1;
        let yy = (((t * sp + ph * judgeY) % judgeY) + judgeY) % judgeY, xx = sx + pil * (0.15 + 0.7 * ((i * 0.381) % 1)) + Math.sin(t * 1.4 + i * 2) * pil * 0.12;
        const al = Math.sin(yy / judgeY * Math.PI) * 0.8; c.globalAlpha = al;
        if (p.part === 'petal') { c.fillStyle = p.stripe2; c.beginPath(); c.ellipse(xx, yy, 3.2, 1.8, t + i, 0, 6.3); c.fill(); }
        else if (p.part === 'snow') { c.fillStyle = '#fff'; c.beginPath(); c.arc(xx, yy, 1.8, 0, 6.3); c.fill(); }
        else if (p.part === 'ember') { c.fillStyle = i % 2 ? p.stripe2 : ac; c.fillRect(xx, yy, 2, 2); }
        else if (p.part === 'data') { c.fillStyle = i % 2 ? p.stripe2 : ac; c.fillRect(xx, yy, 2, 8); }
        else { c.fillStyle = p.stripe2 || '#fff'; star4(c, xx, yy, 3 + 2 * Math.sin(t * 5 + i), 0.25); c.fill(); }
      }
    }
  }
  c.globalAlpha = 1;
}

/* ---------------- 스킨 선택 칸 미리보기 ---------------- */
function skinThumb(kind, sk, size) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size; const c = cv.getContext('2d');
  c.fillStyle = '#0b0e1a'; c.fillRect(0, 0, size, size);
  if (kind === 'note') {
    const w = size * 0.34, h = size * 0.2;
    drawNoteShape(c, sk.style, size * 0.12, size * 0.42, w, h, sk.white, 700, 1); drawNoteShape(c, sk.style, size * 0.54, size * 0.78, w, h, sk.blue, 700, 2);
    c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(size * 0.5 - 0.5, 0, 1, size);
  } else {
    const p = sk.p, ac = p.stripe || (typeof TH !== 'undefined' && TH.ac) || '#46d9ff', pw = size * 0.44, l = (size - pw) / 2;
    const L0 = { laneW: pw / 4 * 1.45, pw, left: l, judgeY: size * 0.66 };
    c.fillStyle = p.plate; c.fillRect(l, 0, pw, size);
    // 썸네일은 기둥이 얇으니 장식 크기를 맞춰서 직접 그림
    const lw = L0.laneW; L0.laneW = pw / 4; gearStatic(c, p, ac, L0, size, size); L0.laneW = lw;
    c.fillStyle = ac; c.fillRect(l, size * 0.66 - 1, pw, 2);
    const pil = Math.max(10, (pw / 4) * 0.42);
    for (let i = 0; i < 4; i++) { const px = l + i * pw / 4 + 2; gearPadPath(c, p.shape, px, size * 0.74, pw / 4 - 4, size * 0.2); c.fillStyle = i === 1 ? (p.pad || ac) : 'rgba(255,255,255,.12)'; c.fill(); }
    c.globalAlpha = .9; c.fillStyle = ac; c.fillRect(l - pil + pil * 0.62, size * 0.05, 1.5, size * 0.55); c.fillRect(l + pw + pil * 0.3, size * 0.05, 1.5, size * 0.55); c.globalAlpha = 1;
  }
  return cv;
}
