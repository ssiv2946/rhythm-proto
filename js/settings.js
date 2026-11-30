'use strict';
/* ===== 설정 저장소 ===== */
const DEFAULTS = {
  // OPTION(시스템)
  gfx: 'normal', autoFs: true, preview: true, fpsLimit: 0, showFps: false, renderScale: 100, sysVol: 80, bufferMode: 'interactive', lowLatency: true,
  // 게임플레이 / SOUND
  bgmVol: 100, hitSound: true, hitVol: 50,
  // PLAY
  speed: 4.5, random: 'none', fader: 'none', faderLen: 50, faderFeather: 30, quickRestart: true,
  // JUDGEMENT
  judgeLine: 'new', judgePos: 39, elMode: 'both', elThresh: 22, tracker: 'in-acc',
  // SYNC / INPUT DELAY
  offset: 0, inputDelay: 0,
  // VISUAL
  panelAlign: 'center', layout: 'wide', sortBy: 'title', panelOpacity: 100, bgBright: 100,
  comboY: 700, judgeTY: 340, elY: 290, trackerY: 430, comboAnim: 'new', judgeAnim: 'new',
  laneColors: {}, gearSkin: 'default', noteSkin: 'default', laneScale: 100,
  touchGuide: 'ring',   // 패드 가로모드 터치 가이드: ring | zone | off (기기별)
  keyFilter: 0,   // 곡 목록 키 수 필터 (0 = 전체)
  touchSlide: false,   // 터치 입력 방식: false = 처음 누른 레인 고정, true = 손가락이 있는 레인을 따라감(칼파식) — 기기별
  padMode: false,     // 패드(터치) 모드 — 기기별 설정이라 프리셋 슬롯과 별개
  // INPUT (프리셋 슬롯과 별개)
  keyPresets: {}, keyPreset: {},
  fn: { slower: 'F1', faster: 'F2', bgDark: 'F3', bgBright: 'F4', half: 'F9', double: 'F10', restart: 'F5' },
  // MULTIPLAYER (기기별)
  mpRank: true, mpRankPos: 'auto', mpRankScale: 100, mpOpp: 'auto', mpOppPos: 'auto', mpOppScale: 100, mpOppNotes: true, mpOppSync: true, mpOppAlpha: 85, mpRtc: true,
  // 기타
  pins: [], slot: 1, slots: {}, spdV: 2
};
/* 프리셋 슬롯(1~10)에 함께 저장되는 항목 */
const GP_KEYS = ['bgmVol','hitSound','hitVol','speed','random','fader','faderLen','faderFeather','quickRestart','judgeLine','judgePos','elMode','elThresh','tracker',
  'offset','inputDelay','panelAlign','layout','panelOpacity','bgBright','comboY','judgeTY','elY','trackerY','comboAnim','judgeAnim','laneColors','gearSkin','noteSkin','laneScale'];

const clone = v => JSON.parse(JSON.stringify(v));
function loadSettings() {
  const s = clone(DEFAULTS);
  try {
    const raw = JSON.parse(localStorage.getItem('rp2-settings') || '{}');
    for (const k in s) if (k in raw && typeof raw[k] === typeof s[k]) s[k] = raw[k];
    s.fn = Object.assign({}, DEFAULTS.fn, s.fn);
    if (raw.spdV !== 2) { // 구버전 속도값 → DJMAX식 배속으로 변환 (체감 유지)
      const cv = v => Math.min(10, Math.max(1, Math.round(2078 / (2600 - (v - 1) * 220) * 10) / 10));
      if (typeof raw.speed === 'number') s.speed = cv(raw.speed);
      for (const k in s.slots) if (s.slots[k] && typeof s.slots[k].speed === 'number') s.slots[k].speed = cv(s.slots[k].speed);
      s.spdV = 2;
    }
    if (raw.mpOppV !== 3) { s.mpOppPos = 'auto'; s.mpRankPos = 'auto'; s.mpOppV = 3; }   // 순위표·상대 패널 위치는 내 레인판 위치에 맞춰 자동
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

/* DJMAX식 배속: 화면 위 → 판정선 도달 시간(ms) = 2078 / 배속 (영상 실측: 5.0배속 ≈ 416ms) */
const approachMs = () => 2078 / Math.max(0.5, S.speed);

/* 레인 색: 'white' | 'blue' */
function laneColor(K, L) {
  const a = S.laneColors[K];
  if (a && a[L]) return a[L];
  return Math.min(L, K - 1 - L) % 2 === 0 ? 'white' : 'blue';
}

/* 키 배치 */
const DEFAULT_KEYMAPS = {
  1: ['Space'], 2: ['KeyF', 'KeyJ'], 3: ['KeyF', 'Space', 'KeyJ'], 4: ['KeyD', 'KeyF', 'KeyJ', 'KeyK'],
  5: ['KeyS', 'KeyD', 'KeyF', 'KeyJ', 'KeyK', 'KeyL'], 6: ['KeyS', 'KeyD', 'KeyF', 'KeyJ', 'KeyK', 'KeyL'],
  7: ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon'], 8: ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon']
};
/* 5키·7키는 가운데 레인을 키 2개(두 손가락)로 누름: 키 칸 번호 → 레인 */
const KEY_LANES = { 5: [0, 1, 2, 2, 3, 4], 7: [0, 1, 2, 3, 3, 4, 5, 6] };
const keyCount = K => (KEY_LANES[K] ? KEY_LANES[K].length : K);
const keyLane = (K, i) => (KEY_LANES[K] ? KEY_LANES[K][i] : i);
function getKeyPresets(K) {
  if (S.keyPresets[K] && S.keyPresets[K].length === 3 && S.keyPresets[K].some(p => p.length !== keyCount(K))) S.keyPresets[K] = null;   // 예전 5·7키 배치는 새 배치로 교체
  if (!S.keyPresets[K] || S.keyPresets[K].length !== 3) S.keyPresets[K] = [0, 1, 2].map(() => [...(DEFAULT_KEYMAPS[K] || [])]);
  return S.keyPresets[K];
}
function activeKeys(K) {
  if (!DEFAULT_KEYMAPS[K]) return null;
  const p = getKeyPresets(K)[S.keyPreset[K] || 0];
  return p.length === keyCount(K) ? p : [...DEFAULT_KEYMAPS[K]];
}
