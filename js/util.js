'use strict';
const FF = '"Pretendard Variable", "Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", system-ui, sans-serif';   // 캔버스 글자용 (CSS의 --ff와 같은 순서)
/* ===== 공용 유틸 ===== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
/* 정확도 표시: 반올림하지 않고 소수 둘째 자리에서 버림 (99.9999% → 99.99%, 100.00%는 전부 PERFECT일 때만) */
const fmtAcc = r => (Math.floor(r * 100 + 1e-7) / 100).toFixed(2) + '%';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r1 = v => Math.round(v * 10) / 10;

/* 작은 DOM 헬퍼: h('div',{class:'x',onclick:fn},'텍스트',자식...) */
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  if (props) for (const k in props) {
    const v = props[k];
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) { if (c == null || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(c)); }
  return e;
}
function show(sel, on = true) { $(sel).classList.toggle('hidden', !on); }
const isShown = sel => !$(sel).classList.contains('hidden');

let toastTimer = 0;
function toast(msg, ms = 2400) {
  const t = $('#toast'); if (!t) return;
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), ms);
}

function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const KEY_SPECIAL = { Space:'␣', Semicolon:';', Quote:"'", Comma:',', Period:'.', Slash:'/', BracketLeft:'[', BracketRight:']', Backslash:'\\', Minus:'-', Equal:'=', Backquote:'`',
  ArrowLeft:'←', ArrowRight:'→', ArrowUp:'↑', ArrowDown:'↓', ShiftLeft:'L-Shift', ShiftRight:'R-Shift', ControlLeft:'L-Ctrl', ControlRight:'R-Ctrl', AltLeft:'L-Alt', AltRight:'R-Alt', Enter:'Enter', Tab:'Tab', Backspace:'BkSp' };
function KEYLABEL(code) {
  if (!code) return '—';
  if (KEY_SPECIAL[code]) return KEY_SPECIAL[code];
  let m = /^Key(.)$/.exec(code); if (m) return m[1];
  m = /^Digit(.)$/.exec(code); if (m) return m[1];
  m = /^Numpad(.+)$/.exec(code); if (m) return 'N' + m[1];
  return code;
}
const pad7 = n => String(Math.max(0, Math.round(n))).padStart(7, '0');

/* 웹폰트(Pretendard)는 쓰는 글자만 조각으로 내려받아서, 캔버스에 처음 그릴 때 아직 안 와 있을 수 있어요 → 미리 불러 두고 도착하면 다시 그리게 */
try { if (document.fonts && document.fonts.load) { const t = '0123456789%.COMBOREADYPERFECTGREATGOODMISS콤보판정점수결과'; Promise.all(['400', '700', '800', '900'].map(w => document.fonts.load(w + ' 16px "Pretendard Variable"', t))).catch(() => {}); } } catch (e) {}
