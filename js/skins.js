'use strict';
/* ===== 스킨: 기어(레인판 틀) · 노트 — 전부 직접 그린 단순한 모양 ===== */

/* 기어 스킨 파라미터
   plate: 레인판 배경색 / pil: 기둥 위·아래 색 / stripe: 네온 줄 색(null=테마색) / stripe2: 보조 줄 색 /
   pad: 키 패드 눌림 색(null=stripe) / line: 판정선 색(null=stripe) / shape: 패드 모양 round|square|cut */
const GEAR_SKINS = [
  { id: 'default', name: 'THEME',    p: { plate: '#02030a', pil: ['rgba(18,20,34,.92)', 'rgba(8,9,18,.96)'], stripe: null, shape: 'round' } },
  { id: 'blue',    name: 'NEON BLUE', p: { plate: '#02040e', pil: ['rgba(14,24,48,.94)', 'rgba(6,10,26,.97)'], stripe: '#3aa0ff', stripe2: '#9be0ff', shape: 'round' } },
  { id: 'crimson', name: 'CRIMSON',  p: { plate: '#0a0204', pil: ['rgba(40,12,18,.94)', 'rgba(16,5,8,.97)'], stripe: '#ff3b5c', shape: 'square' } },
  { id: 'gold',    name: 'GOLD',     p: { plate: '#080600', pil: ['rgba(40,32,10,.94)', 'rgba(16,12,3,.97)'], stripe: '#ffc247', stripe2: '#fff0b8', shape: 'cut' } },
  { id: 'emerald', name: 'EMERALD',  p: { plate: '#010a07', pil: ['rgba(8,36,28,.94)', 'rgba(3,14,11,.97)'], stripe: '#35e0a1', shape: 'round' } },
  { id: 'violet',  name: 'VIOLET',   p: { plate: '#05020c', pil: ['rgba(28,16,52,.94)', 'rgba(10,6,22,.97)'], stripe: '#a574ff', stripe2: '#e0c8ff', shape: 'round' } },
  { id: 'mono',    name: 'MONO',     p: { plate: '#000000', pil: ['rgba(30,30,32,.95)', 'rgba(8,8,9,.98)'], stripe: '#e8ecf5', shape: 'square' } },
  { id: 'cyber',   name: 'CYBER',    p: { plate: '#03020c', pil: ['rgba(14,16,40,.94)', 'rgba(6,6,20,.97)'], stripe: '#00e5ff', stripe2: '#ff2fb4', pad: '#ff2fb4', shape: 'cut' } },
  { id: 'sunset',  name: 'SUNSET',   p: { plate: '#0a0306', pil: ['rgba(44,16,24,.94)', 'rgba(18,6,10,.97)'], stripe: '#ff8a3d', stripe2: '#ff3d8b', shape: 'round' } },
  { id: 'glass',   name: 'GLASS',    p: { plate: '#0c1626', pil: ['rgba(120,150,190,.45)', 'rgba(60,80,110,.55)'], stripe: '#cfe6ff', shape: 'round' } }
];

/* 노트 스킨: style = 모양, white/blue = [본색, 포인트색] */
const NOTE_SKINS = [
  { id: 'default', name: 'BASIC',   style: 'bar',     white: ['#f4f6ff', '#8f9bff'], blue: ['#46d9ff', '#1b86c8'] },
  { id: 'flat',    name: 'FLAT',    style: 'flat',    white: ['#f4f6ff', '#9aa4c8'], blue: ['#46d9ff', '#2a9bd0'] },
  { id: 'pill',    name: 'PILL',    style: 'pill',    white: ['#ffffff', '#b8c0ff'], blue: ['#5ee0ff', '#2fa6e0'] },
  { id: 'outline', name: 'OUTLINE', style: 'outline', white: ['#e8ecff', '#8f9bff'], blue: ['#46d9ff', '#1b86c8'] },
  { id: 'chevron', name: 'CHEVRON', style: 'chevron', white: ['#f4f6ff', '#8f9bff'], blue: ['#46d9ff', '#1b86c8'] },
  { id: 'split',   name: 'SPLIT',   style: 'split',   white: ['#ffffff', '#7d89ff'], blue: ['#7ae8ff', '#1b86c8'] },
  { id: 'neon',    name: 'NEON',    style: 'neon',    white: ['#ff4fd8', '#ffd0f4'], blue: ['#00e5ff', '#c8faff'] },
  { id: 'candy',   name: 'CANDY',   style: 'pill',    white: ['#ffe066', '#ffb020'], blue: ['#ff7ab8', '#e0407f'] },
  { id: 'mint',    name: 'MINT',    style: 'flat',    white: ['#c9ffe9', '#5fd3a6'], blue: ['#4de8c0', '#14a487'] },
  { id: 'gold',    name: 'GOLD',    style: 'bar',     white: ['#fff0b8', '#e0a52a'], blue: ['#ffc247', '#b8791a'] }
];

const getGear = () => GEAR_SKINS.find(x => x.id === S.gearSkin) || GEAR_SKINS[0];
const getNoteSkin = () => NOTE_SKINS.find(x => x.id === S.noteSkin) || NOTE_SKINS[0];

/* 노트 한 개 그리기 (x,w: 레인 안쪽 폭 / y: 노트 아래쪽 / h: 높이) */
function drawNoteShape(c, style, x, y, w, h, col) {
  const top = y - h;
  switch (style) {
    case 'flat':
      c.fillStyle = col[0]; rr(c, x, top, w, h, 3); c.fill();
      c.fillStyle = col[1]; c.fillRect(x, y - h * 0.2, w, h * 0.2); break;
    case 'pill':
      c.fillStyle = col[0]; rr(c, x, top, w, h, h / 2); c.fill();
      c.fillStyle = col[1]; rr(c, x + h * 0.4, y - h * 0.34, w - h * 0.8, h * 0.2, h * 0.1); c.fill(); break;
    case 'outline':
      c.fillStyle = col[1]; c.globalAlpha *= 0.28; rr(c, x, top, w, h, h * 0.3); c.fill(); c.globalAlpha /= 0.28;
      c.strokeStyle = col[0]; c.lineWidth = Math.max(2, h * 0.14); rr(c, x + 1, top + 1, w - 2, h - 2, h * 0.3); c.stroke(); break;
    case 'chevron':
      c.fillStyle = col[0]; c.beginPath(); c.moveTo(x, top); c.lineTo(x + w, top); c.lineTo(x + w, y - h * 0.38); c.lineTo(x + w / 2, y); c.lineTo(x, y - h * 0.38); c.closePath(); c.fill();
      c.fillStyle = col[1]; c.beginPath(); c.moveTo(x + w * 0.2, y - h * 0.5); c.lineTo(x + w * 0.8, y - h * 0.5); c.lineTo(x + w / 2, y - h * 0.18); c.closePath(); c.fill(); break;
    case 'split':
      c.fillStyle = col[0]; rr(c, x, top, w, h, h * 0.3); c.fill();
      c.fillStyle = col[1]; c.fillRect(x + w / 2, top + 1, w / 2 - h * 0.15, h - 2); c.fillStyle = col[0]; c.fillRect(x + w / 2 - 1, top, 2, h); break;
    case 'neon':
      c.fillStyle = '#080b18'; rr(c, x, top, w, h, h * 0.3); c.fill();
      c.strokeStyle = col[0]; c.lineWidth = Math.max(2, h * 0.13); rr(c, x + 1, top + 1, w - 2, h - 2, h * 0.3); c.stroke();
      c.fillStyle = col[1]; c.fillRect(x + w * 0.18, top + h / 2 - 1, w * 0.64, 2); break;
    default: // bar
      c.fillStyle = col[0]; rr(c, x, top, w, h, h * 0.35); c.fill();
      c.fillStyle = col[1]; rr(c, x, y - h * 0.28, w, h * 0.28, h * 0.2); c.fill();
  }
}

/* 기어 패드 한 개 (모양별) */
function gearPadPath(c, shape, x, y, w, h) {
  if (shape === 'square') { c.beginPath(); c.rect(x, y, w, h); }
  else if (shape === 'cut') { const k = Math.min(w, h) * 0.28; c.beginPath(); c.moveTo(x + k, y); c.lineTo(x + w - k, y); c.lineTo(x + w, y + k); c.lineTo(x + w, y + h); c.lineTo(x, y + h); c.lineTo(x, y + k); c.closePath(); }
  else rr(c, x, y, w, h, Math.min(10, w * 0.2));
}

/* 스킨 선택 칸 미리보기 (작은 캔버스) */
function skinThumb(kind, sk, size) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size; const c = cv.getContext('2d');
  c.fillStyle = '#0b0e1a'; c.fillRect(0, 0, size, size);
  if (kind === 'note') {
    const ns = sk, w = size * 0.3, h = size * 0.17;
    drawNoteShape(c, ns.style, size * 0.14, size * 0.46, w, h, ns.white); drawNoteShape(c, ns.style, size * 0.56, size * 0.74, w, h, ns.blue);
    c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(size * 0.5 - 0.5, 0, 1, size);
  } else {
    const p = sk.p, ac = p.stripe || (typeof TH !== 'undefined' && TH.ac) || '#46d9ff', pw = size * 0.46, l = (size - pw) / 2, pil = size * 0.13;
    c.fillStyle = p.plate; c.fillRect(l, 0, pw, size);
    for (const sx of [l - pil, l + pw]) {
      const gr = c.createLinearGradient(0, 0, 0, size); gr.addColorStop(0, p.pil[0]); gr.addColorStop(1, p.pil[1]); c.fillStyle = gr; c.fillRect(sx, 0, pil, size);
      c.fillStyle = ac; c.fillRect(sx + (sx < l ? pil * 0.6 : pil * 0.25), size * 0.06, Math.max(1.5, pil * 0.18), size * 0.6);
      if (p.stripe2) { c.fillStyle = p.stripe2; c.fillRect(sx + (sx < l ? pil * 0.25 : pil * 0.62), size * 0.14, Math.max(1, pil * 0.1), size * 0.44); }
    }
    c.fillStyle = ac; c.fillRect(l - pil, size * 0.68, pw + pil * 2, 2); c.fillRect(l, size * 0.66, pw, 2);
    c.fillStyle = 'rgba(8,10,20,.95)'; c.fillRect(l - pil, size * 0.7, pw + pil * 2, size * 0.3);
    for (let i = 0; i < 4; i++) { const px = l + i * pw / 4 + 2; gearPadPath(c, p.shape, px, size * 0.76, pw / 4 - 4, size * 0.16); c.fillStyle = i === 1 ? (p.pad || ac) : 'rgba(255,255,255,.1)'; c.fill(); }
  }
  return cv;
}
