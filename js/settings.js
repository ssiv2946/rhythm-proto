'use strict';
/* ===== 설정 저장소 ===== */
const DEFAULTS = {
  // OPTION(시스템)
  gfx: 'normal', fpsLimit: 0, showFps: false, renderScale: 100, sysVol: 80, bufferMode: 'interactive', lowLatency: true,
  // 게임플레이 / SOUND
  bgmVol: 100, hitSound: true, hitVol: 50,
  // PLAY
  speed: 6, random: 'none', fader: 'none', faderLen: 50, faderFeather: 30, quickRestart: true,
  // JUDGEMENT
  judgeLine: 'new', elMode: 'both', elThresh: 22, tracker: 'in-acc', judgeFps: 240,
  // SYNC / INPUT DELAY
  offset: 0, inputDelay: 0,
  // VISUAL
  panelAlign: 'center', panelOpacity: 100, bgBright: 100,
  comboY: 700, judgeTY: 340, elY: 290, trackerY: 430, comboAnim: 'new', judgeAnim: 'new',
  laneColors: {},
  // INPUT (프리셋 슬롯과 별개)
  keyPresets: {}, keyPreset: {},
  fn: { slower: 'F1', faster: 'F2', bgDark: 'F3', bgBright: 'F4', half: 'F9', double: 'F10', restart: 'F5' },
  // 기타
  pins: [], slot: 1, slots: {}
};
/* 프리셋 슬롯(1~10)에 함께 저장되는 항목 */
const GP_KEYS = ['bgmVol','hitSound','hitVol','speed','random','fader','faderLen','faderFeather','quickRestart','judgeLine','elMode','elThresh','tracker','judgeFps',
  'offset','inputDelay','panelAlign','panelOpacity','bgBright','comboY','judgeTY','elY','trackerY','comboAnim','judgeAnim','laneColors'];

const clone = v => JSON.parse(JSON.stringify(v));
function loadSettings() {
  const s = clone(DEFAULTS);
  try {
    const raw = JSON.parse(localStorage.getItem('rp2-settings') || '{}');
    for (const k in s) if (k in raw && typeof raw[k] === typeof s[k]) s[k] = raw[k];
    s.fn = Object.assign({}, DEFAULTS.fn, s.fn);
  } catch (e) {}
  return s;
}
const S = loadSettings();
const pickFrom = (src) => { const o = {}; for (const k of GP_KEYS) o[k] = clone(src[k]); return o; };
function saveS() {
  S.slots[S.slot] = pickFrom(S);
  try { localStorage.setItem('rp2-settings', JSON.stringify(S)); } catch (e) {}
}
function loadSlot(n) {
  S.slot = n;
  const snap = S.slots[n] || pickFrom(DEFAULTS);
  for (const k of GP_KEYS) S[k] = clone(k in snap ? snap[k] : DEFAULTS[k]);
  saveS();
}
function resetSlot(n) {
  delete S.slots[n];
  if (S.slot === n) loadSlot(n); else saveS();
}
function copyToSlot(n) { S.slots[n] = pickFrom(S); saveS(); }

const approachMs = () => 2600 - (S.speed - 1) * 220;

/* 레인 색: 'white' | 'blue' */
function laneColor(K, L) {
  const a = S.laneColors[K];
  if (a && a[L]) return a[L];
  return Math.min(L, K - 1 - L) % 2 === 0 ? 'white' : 'blue';
}

/* 키 배치 */
const DEFAULT_KEYMAPS = {
  1: ['Space'], 2: ['KeyF', 'KeyJ'], 3: ['KeyF', 'Space', 'KeyJ'], 4: ['KeyD', 'KeyF', 'KeyJ', 'KeyK'],
  5: ['KeyD', 'KeyF', 'Space', 'KeyJ', 'KeyK'], 6: ['KeyS', 'KeyD', 'KeyF', 'KeyJ', 'KeyK', 'KeyL'],
  7: ['KeyS', 'KeyD', 'KeyF', 'Space', 'KeyJ', 'KeyK', 'KeyL'], 8: ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon']
};
function getKeyPresets(K) {
  if (!S.keyPresets[K] || S.keyPresets[K].length !== 3) S.keyPresets[K] = [0, 1, 2].map(() => [...(DEFAULT_KEYMAPS[K] || [])]);
  return S.keyPresets[K];
}
function activeKeys(K) {
  if (!DEFAULT_KEYMAPS[K]) return null;
  const p = getKeyPresets(K)[S.keyPreset[K] || 0];
  return p.length === K ? p : [...DEFAULT_KEYMAPS[K]];
}
