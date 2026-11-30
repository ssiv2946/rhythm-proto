'use strict';
/* ===== 게임 엔진: 판정(프레임 기준) / 입력 / 그리기 ===== */
const cv = $('#cv'), c2 = cv.getContext('2d', { alpha: false });   // 배경을 항상 직접 칠하므로 투명 합성이 필요 없음 → 합성 부담↓
let autoK = 1, slowN = 0, G = null, Wd = 0, Hd = 0, dpr = 1, lastFrame = 0, fpsT = 0, fpsN = 0, fpsShow = 0, fpsMax = 0, fpsWorst = 0, hzShow = 0, dtI = 0; const dts = [];

function resize() {
  const cap = (typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches) ? 2 : 2.5;   // 폰·태블릿은 DPR 3 이상이어도 2까지만 (그려야 할 픽셀·메모리 절약)
  dpr = Math.max(0.75, Math.min(window.devicePixelRatio || 1, cap) * (S.renderScale / 100) * autoK);
  Wd = innerWidth; Hd = innerHeight;
  cv.width = Math.max(2, Math.round(Wd * dpr)); cv.height = Math.max(2, Math.round(Hd * dpr));
  cv.style.width = Wd + 'px'; cv.style.height = Hd + 'px';
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 150));

/* ---------- 판정표 (고정, ms 기준) ----------
   ±42 100% / ±66 90% / ±90 80% / ±114 70% / ±138 60% / ±150 50% / ±162 40% / ±174 30% / ±186 20% / ±198 10% / ±220 1% / 220 초과 BREAK */
const JTIERS = [[42, 100], [66, 90], [90, 80], [114, 70], [138, 60], [150, 50], [162, 40], [174, 30], [186, 20], [198, 10], [220, 1]];
const BUCKETS = ['100%', '90%', '80%', '70%', '60%', '50%', '40%', '30%', '20%', '10%', '1%', 'BREAK'];
const EARLY_ZONE = 237;                                 // 모든 입력 방식 공통: 노트보다 220~237ms(1%+약 1프레임) 일찍 누르면 EARLY BREAK, 그보다 이르면 무시
const EARLY_GAP_K = 0.5;                                // 밀집 구간: 얼리 허용은 앞 노트와의 간격의 절반까지만
const SAFE_MARGIN = 20;                                 // 앞 노트 시각 + 20ms 이후부터만 다음 노트의 얼리 입력으로 인정
const DENSE_K = 0.8, DENSE_MIN = 70;                      // 밀집 구간: 판정 폭 = 앞뒤 간격의 80% (최소 ±70ms)
const winMs = () => 220;                                // 이 값을 넘어 어긋나면 BREAK
function judgeOf(dtMs) {
  const a = Math.abs(dtMs);
  for (const [m, p] of JTIERS) if (a <= m) return { pct: p, brk: false };
  return { pct: 0, brk: true };
}
function bucketIdx(j) { if (j.brk) return 11; if (j.pct >= 20) return Math.round((100 - j.pct) / 10); return j.pct >= 5.5 ? 9 : 10; }
function judgeColor(j) { return j.brk ? '#ff3b4f' : j.pct >= 100 ? '#ffe066' : j.pct >= 80 ? '#ffc247' : j.pct >= 60 ? '#ff9a5c' : j.pct >= 30 ? '#ff6f8a' : '#f04aa8'; }

/* ---------- 레이아웃 ---------- */
/* 판정선 위치(화면 높이 비율): CUSTOM이면 직접 값, AUTO면 스타일별 기본값 */
function judgeFrac() {
  if (S.judgePos >= 40) return clamp(S.judgePos, 40, 97) / 100;   // 39 이하 = AUTO
  if (S.layout === 'djmax') return 0.76;
  return S.judgeLine === 'old' ? 0.96 : 0.88;
}
function calcLayout(W, H, K) {
  const wide = Math.min(W * 0.96 / K, clamp(H * 0.2, 150, 240), H * 0.3);
  const f = S.layout === 'djmax' ? 0.105 : S.layout === 'ez2on' ? 0.14 : 0;
  const laneW0 = f ? Math.min(wide, clamp(H * f * (K > 6 ? 4 / K * 1.4 : 1), 44, 150)) : wide;
  const laneW = Math.min(W * 0.96 / K, laneW0 * (S.laneScale || 100) / 100), pw = laneW * K;       // 레인 폭 배율(패드용)
  let left = (W - pw) / 2;
  if (S.panelAlign === 'left') left = W * 0.02; else if (S.panelAlign === 'right') left = W - pw - W * 0.02;
  return { laneW, pw, left, judgeY: Math.round(H * judgeFrac()), u: Math.min(W, H) / 100, s: H / 1080 };
}

/* ---------- 노트 배치 옵션 (랜덤) ---------- */
function applyRandom(chart) {
  const K = chart.keys, notes = chart.notes.map(n => ({ t: n.t, end: n.end || 0, lane: n.lane }));
  if (S.random === 'mirror') notes.forEach(n => n.lane = K - 1 - n.lane);
  else if (S.random === 'random') {
    const perm = [...Array(K).keys()];
    for (let i = K - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
    notes.forEach(n => n.lane = perm[n.lane]);
  } else if (S.random === 'srandom') {
    const busy = new Array(K).fill(-1e9);
    for (const n of notes) {
      const free = []; for (let l = 0; l < K; l++) if (busy[l] < n.t) free.push(l);
      n.lane = free.length ? free[Math.floor(Math.random() * free.length)] : Math.floor(Math.random() * K);
      busy[n.lane] = n.end ? n.end + 20 : n.t;
    }
  }
  return notes;
}

/* ---------- 시작 / 종료 ---------- */
async function startSong(chart, opts) {
  if (S.autoFs) enterFullscreen();   // 클릭/키 입력 직후여야 브라우저가 허용
  previewStop(true);
  show('#ovLoad'); await new Promise(r => setTimeout(r, 30));
  let buf;
  try {
    audio();
    const [b] = await Promise.all([chart.load(), chart.loadNotes ? chart.loadNotes() : Promise.resolve()]);
    buf = b;
  }
  catch (e) { show('#ovLoad', false); toast('오디오/채보를 불러오지 못했어요 (' + (e && e.message ? e.message : '지원하지 않는 형식') + ')'); return; }
  show('#ovLoad', false);
  if (G) teardown();
  const K = chart.keys, raw = applyRandom(chart);
  const notes = raw.map(n => ({ t: n.t, end: n.end, lane: n.lane, hold: !!n.end, state: 'pending' }));
  const lanes = Array.from({ length: K }, () => []);
  notes.forEach(n => lanes[n.lane].push(n));
  lanes.forEach(a => a.sort((x, y) => x.t - y.t));
  /* 밀도 적응형 판정 폭: 같은 레인의 앞뒤 노트 간격이 좁으면 늦음(MISS) 기준을 줄여, 하나 틀려도 뒤 노트가 연쇄로 틀리지 않게 함 (간격 넓으면 기존 ±220ms) */
  lanes.forEach(a => a.forEach((n, i) => {
    const gp = i > 0 ? n.t - (a[i - 1].end || a[i - 1].t) : 1e9, gn = i < a.length - 1 ? a[i + 1].t - (n.end || n.t) : 1e9;
    n.w = Math.min(winMs(), Math.max(DENSE_MIN, DENSE_K * Math.min(gp, gn)));
    n.es = i > 0 ? Math.max(n.t - EARLY_ZONE, (a[i - 1].end || a[i - 1].t) + Math.max(SAFE_MARGIN, EARLY_GAP_K * gp)) : n.t - EARLY_ZONE;   // 얼리 판정 시작: 앞 노트 직후+여유 이전은 이 노트의 입력으로 보지 않음
  }));
  const holds = notes.filter(n => n.hold).length;
  G = { chart, K, lanes, notes, head: new Array(K).fill(0), drawStart: new Array(K).fill(0), holding: new Array(K).fill(null),
    down: Array.from({ length: K }, () => new Set()), flash: new Array(K).fill(-1e9),
    counts: new Array(12).fill(0), sumPct: 0, done: 0, total: notes.length + holds, combo: 0, maxCombo: 0, comboT: 0, pop: null, hits: [],
    paused: false, ended: false, count: 0, pauseT: 0, buf, src: null, t0: 0, speedPop: -1e9, mp: (opts && opts.mp) || null,
    endTime: Math.max(Math.max(...notes.map(n => n.hold ? n.end : n.t)) + 1600, buf.duration * 1000 + 500) /* 노트가 끝나도 곡이 끝날 때까지 진행 */, keymap: activeKeys(K) };
  if (chart.img) chart.img().then(u => { if (u && G && G.chart === chart) { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => { if (G && G.chart === chart) G.bgImg = im; }; im.src = u; } });
  show('#select', false); show('#result', false); show('#game'); resize(); audio();
  const src = AC.createBufferSource(); src.buffer = buf; src.connect(bgmBus);
  clkD = NaN; G.t0 = AC.currentTime + (G.mp ? Math.max(0.4, (G.mp.startAt - mpNow()) / 1000) : 1.6); src.start(G.t0); G.src = src;   // 멀티: 서버 시각 기준 같은 순간에 시작
  if (G.mp && typeof mpGameStarted === 'function') mpGameStarted();
  const g = G; src.onended = () => { if (G === g && !g.paused && !g.ended) finish(); };
  requestAnimationFrame(loop);
}
/* 멀티: 중간 포기 (남은 노트는 0점 처리돼 점수에 반영) */
function mpForfeitNow() {
  const g = G; if (!g || !g.mp) return; g.ended = true;
  try { g.src.onended = null; g.src.stop(); } catch (e) {}
  const res = buildResult(g); G = null; ptr.clear();
  show('#game', false); mpOnFinish(res, g, true);
}
function teardown() {
  if (!G) return; G.ended = true;
  try { G.src.onended = null; G.src.stop(); } catch (e) {}
  G = null; ptr.clear();
}
function exitGame() { teardown(); show('#ovPause', false); show('#game', false); if (AC && AC.state === 'suspended') AC.resume().catch(() => {}); onGameExit(); }
function restartGame() { if (!G) return; const ch = G.chart; show('#ovPause', false); teardown(); startSong(ch); }

function buildResult(g) {
  const rate = g.total ? g.sumPct / g.total : 0, score = Math.round(rate * 10000), c = g.counts.slice();
  const grade = rate >= 98 ? 'S' : rate >= 90 ? 'A' : rate >= 80 ? 'B' : rate >= 70 ? 'C' : 'D';
  return { chart: g.chart, counts: c, total: g.total, rate, score, grade, maxCombo: g.maxCombo, brk: c[11],
    perfect: c[0] === g.total, full: c[11] === 0 && g.done >= g.total, speed: S.speed, random: S.random, fader: S.fader };
}
function finish() {
  const g = G; if (!g || g.ended) return; g.ended = true;
  try { g.src.onended = null; g.src.stop(); } catch (e) {}
  const res = buildResult(g); G = null; ptr.clear();
  show('#game', false); if (g.mp) mpOnFinish(res, g); else onGameFinish(res);
}

/* ---------- 판정 처리 ---------- */
/* 곡 시계: AudioContext.currentTime은 기기에 따라 3~20ms 단위로 '계단식'으로만 갱신돼서, 그대로 쓰면 프레임은 60인데 노트는 뚝뚝 끊겨 내려옴.
   → 프레임마다 performance.now()(부드러움)로 시간을 진행시키고, 오디오 시계와의 차이만 천천히 따라가며 보정(평균은 그대로라 판정 보정값은 유지). */
let clkD = NaN, frameTs = 0, inFrame = false;
function clkSync() { const d = AC.currentTime * 1000 - performance.now(); if (!(Math.abs(d - clkD) < 120)) clkD = d; else clkD += (d - clkD) * 0.03; }
/* 프레임 안에서는 rAF가 알려주는 화면 갱신 시각(ts)으로 시간을 정함: 콜백이 늦게 실행돼도 노트 간격이 화면 주사율에 정확히 맞게 이동 (입력 처리 등 프레임 밖에서는 지금 시각) */
const nowT = () => ((clkD === clkD ? (inFrame ? frameTs : performance.now()) + clkD : AC.currentTime * 1000) - G.t0 * 1000) - S.offset;
function judgeApply(j, tail, dt) {
  const g = G, now = performance.now();
  g.counts[bucketIdx(j)]++; g.sumPct += j.pct; g.done++;
  if (j.brk) g.combo = 0; else { g.combo++; g.maxCombo = Math.max(g.maxCombo, g.combo); g.comboT = now; }
  if (!tail || j.brk) g.pop = { j, t: now, dt: tail ? 0 : dt };
  if (!tail && !j.brk) { g.hits.push({ dt, t: now, pct: j.pct }); if (g.hits.length > 14) g.hits.shift(); blip(); }
}
const DBG = /[?&]dbg\b/.test(location.search);   // ?dbg 로 열면 최근 입력(레인·오차ms·건너뛴 노트 수)을 화면에 표시
function press(L, tIn) {
  const g = G, arr = g.lanes[L]; g.flash[L] = performance.now();
  /* 레인별 FIFO: 입력은 항상 "아직 처리되지 않은 가장 앞 노트(Head)"만 판정한다. 뒤 노트가 가까워도 앞 노트를 건너뛰지 않는다. */
  let i = g.head[L];
  while (i < arr.length) {
    const m = arr[i]; if (m.state !== 'pending') { i++; continue; }
    if (tIn - m.t >= (m.w || 220)) { m.state = 'missed'; const mj = { pct: 0, brk: true }; judgeApply(mj, false, 0); if (m.hold) judgeApply(mj, true, 0); i++; continue; }   // 자기 판정 폭을 이미 지난 Head는 놓친 것으로 확정 후 다음 노트로
    break;
  }
  if (i >= arr.length) return;
  const n = arr[i], dt = tIn - n.t;
  if (tIn < (n.es !== undefined ? n.es : n.t - EARLY_ZONE)) return;     // 데드존: 너무 이른 입력(또는 앞 노트 판정 직후 구간)은 공타로 버림 — 노트도 콤보도 소모하지 않음
  if (DBG) { (g.dbg = g.dbg || []).push(`L${L} dt${dt >= 0 ? '+' : ''}${Math.round(dt)}`); if (g.dbg.length > 12) g.dbg.shift(); }
  n.pr = true; if (!judgeOf(dt).brk) { (g.fx = g.fx || []).push({ L, t: performance.now() }); if (g.fx.length > 24) g.fx.shift(); }                                                           // 직접 누른 노트(너무 이르거나 늦어 BREAK여도 회색으로 남기지 않고 사라지게)
  const j = judgeOf(dt); n.pc = j.pct;
  if (n.hold) {
    if (j.brk) { n.state = 'missed'; judgeApply(j, false, dt); judgeApply(j, true, 0); }
    else { n.state = 'holding'; g.holding[L] = n; judgeApply(j, false, dt); }
  } else { n.state = j.brk ? 'missed' : 'hit'; judgeApply(j, false, dt); }
}
function release(L, tIn) {
  const g = G, h = g.holding[L]; if (!h) return; g.holding[L] = null;
  const j = tIn >= h.end ? { pct: 100, brk: false } : judgeOf(h.end - tIn);   // 롱노트 끝: 일찍 뗀 만큼 같은 판정표로 계산
  h.state = j.brk ? 'broken' : 'hit'; judgeApply(j, true, 0);
}
function inputTime(e) {
  let d = 0; if (S.lowLatency) { d = performance.now() - e.timeStamp; if (!(d >= 0 && d < 120)) d = 0; }
  return nowT() - d - S.inputDelay;
}
function inDown(L, id, e) { const g = G; if (!g || g.paused || g.ended || g.count) return; g.down[L].add(id); press(L, inputTime(e)); }
function inUp(L, id, e) { const g = G; if (!g) return; if (!g.down[L].delete(id)) return; if (g.down[L].size === 0 && !g.paused && !g.ended) release(L, inputTime(e)); }

/* ---------- 입력: 터치/마우스 ---------- */
const ptr = new Map();
/* 패드 가로모드 터치 영역: 화면 전체를 레인 수만큼 나눔. 바깥 두 영역은 화면 끝까지, 안쪽 경계는 화면 폭의 22%~78% 사이를 균등 분할 (4키: 22% | 50% | 78%) */
const touchZoneOn = () => !!S.padMode && Wd > Hd * 1.15;
const zoneBounds = (W, K) => { if (K < 3) return [W / 2]; const a = W * 0.22, b = W * 0.78; return Array.from({ length: K - 1 }, (_, i) => a + (b - a) * i / (K - 2)); };
const laneAt = x => { if (touchZoneOn()) { const bs = zoneBounds(Wd, G.K); let L = 0; while (L < bs.length && x >= bs[L]) L++; return L; } const l = calcLayout(Wd, Hd, G.K); return clamp(Math.floor((x - l.left) / l.laneW), 0, G.K - 1); };
cv.addEventListener('pointerdown', e => {
  if (!G) return; e.preventDefault(); keepAwake(); try { cv.setPointerCapture(e.pointerId); } catch (_) {}
  const L = laneAt(e.clientX); ptr.set(e.pointerId, L); inDown(L, 'p' + e.pointerId, e);
});
const ptrUp = e => { const L = ptr.get(e.pointerId); if (L === undefined) return; ptr.delete(e.pointerId); if (G) inUp(L, 'p' + e.pointerId, e); };
/* 슬라이드 입력(칼파식): 손가락이 다른 레인으로 넘어가면 이전 레인은 떼고 새 레인을 새로 누른 것으로 처리 */
cv.addEventListener('pointermove', e => {
  if (!S.touchSlide || !G) return; let cur = ptr.get(e.pointerId); if (cur === undefined) return;
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : []; for (const ev of (evs.length ? evs : [e])) {
    const nl = laneAt(ev.clientX); if (nl === cur) continue;
    const id = 'p' + e.pointerId; inUp(cur, id, ev); inDown(nl, id, ev); ptr.set(e.pointerId, nl); cur = nl;
  }
});
cv.addEventListener('pointerup', ptrUp); cv.addEventListener('pointercancel', ptrUp); cv.addEventListener('lostpointercapture', ptrUp);
function releaseAllPtr() { for (const [id, L] of [...ptr]) { ptr.delete(id); if (G) inUp(L, 'p' + id, { timeStamp: performance.now() }); } }   // 창이 가려지거나 포커스를 잃으면 눌린 채 남은 입력을 모두 해제
window.addEventListener('blur', releaseAllPtr);
let wakeLock = null; const keepAwake = () => { try { if (navigator.wakeLock && !wakeLock) navigator.wakeLock.request('screen').then(w => { wakeLock = w; w.addEventListener('release', () => { wakeLock = null; }); }).catch(() => {}); } catch (_) {} };   // 플레이 중 화면 꺼짐 방지
document.addEventListener('gesturestart', e => e.preventDefault());
cv.addEventListener('contextmenu', e => e.preventDefault());

/* ---------- 입력: 키보드 / 기능키 ---------- */
function changeSpeed(v) { S.speed = clamp(r1(v), 1, 10); saveS(); if (G) G.speedPop = performance.now(); refreshPauseSpeed(); }
window.addEventListener('keydown', e => {
  if (!G) return;
  const code = e.code, f = S.fn;
  if (G.paused && isShown('#ovPause')) { e.stopImmediatePropagation(); pzKey(e); return; }
  if (code === 'Escape') { if (!G.paused && !G.ended) pauseGame(); return; }
  if (code === 'Digit1' || code === 'Numpad1' || code === 'Digit2' || code === 'Numpad2') {
    if (!(G.keymap && G.keymap.includes(code))) { e.preventDefault(); changeSpeed(S.speed + (code.endsWith('1') ? -0.1 : 0.1)); return; }
  }
  if (code === f.slower) { e.preventDefault(); changeSpeed(S.speed - 0.5); return; }
  if (code === f.faster) { e.preventDefault(); changeSpeed(S.speed + 0.5); return; }
  if (code === f.half) { e.preventDefault(); changeSpeed(S.speed / 2); return; }
  if (code === f.double) { e.preventDefault(); changeSpeed(S.speed * 2); return; }
  if (code === f.bgDark) { e.preventDefault(); S.bgBright = clamp(S.bgBright - 10, 0, 100); saveS(); return; }
  if (code === f.bgBright) { e.preventDefault(); S.bgBright = clamp(S.bgBright + 10, 0, 100); saveS(); return; }
  if (code === f.restart) { e.preventDefault(); if (S.quickRestart) restartGame(); return; }
  if (!G.keymap) return;
  const ki = G.keymap.indexOf(code); if (ki < 0) return; const L = keyLane(G.K, ki); e.preventDefault(); if (e.repeat) return; inDown(L, 'k' + code, e);
});
window.addEventListener('keyup', e => { if (!G || !G.keymap) return; const ki = G.keymap.indexOf(e.code); if (ki < 0) return; const L = keyLane(G.K, ki); e.preventDefault(); inUp(L, 'k' + e.code, e); });

/* ---------- 진행 ---------- */
function update(t) {
  const g = G, w = winMs();
  for (let L = 0; L < g.K; L++) {
    const arr = g.lanes[L], h = g.holding[L];
    if (h && t >= h.end) { h.state = 'hit'; g.holding[L] = null; judgeApply({ pct: 100, brk: false }, true, 0); }
    while (g.head[L] < arr.length) {
      const n = arr[g.head[L]];
      if (n.state !== 'pending') { g.head[L]++; continue; }
      if (t - n.t >= (n.w || w)) { n.state = 'missed'; const j = { pct: 0, brk: true }; judgeApply(j, false, 0); if (n.hold) judgeApply(j, true, 0); g.head[L]++; } else break;
    }
    while (g.drawStart[L] < arr.length) { const n = arr[g.drawStart[L]]; if ((n.hold ? n.end : n.t) < t - 500) g.drawStart[L]++; else break; }
  }
  if (t > g.endTime) finish();
}
function loop(ts) {
  const g = G; if (!g) return;
  if (S.fpsLimit > 0 && ts - lastFrame < 1000 / S.fpsLimit - 1.5) { requestAnimationFrame(loop); return; }
  { const dt = lastFrame ? ts - lastFrame : 0; if (dt > fpsMax && dt < 1000) fpsMax = dt; if (dt > 3 && dt < 40) { dts[dtI++ % 48] = dt; } } lastFrame = ts; fpsN++;
  if (!g.paused) clkSync(); else clkD = NaN;
  frameTs = ts; inFrame = true;
  if (g.mp) mpPush(g, ts);
  if (ts - fpsT >= 500) {
    fpsShow = Math.round(fpsN * 1000 / (ts - fpsT)); fpsWorst = Math.round(fpsMax); fpsMax = 0; fpsN = 0; fpsT = ts;
    { const a = dts.slice(0, Math.min(dtI, 48)).sort((x, y) => x - y); if (a.length > 12) hzShow = Math.round(1000 / a[a.length >> 1]); }   // 화면 주사율 추정(프레임 간격의 중앙값)
    /* 자동 해상도: 플레이 중 프레임이 계속 낮으면(약 2초) 렌더 해상도를 15%씩 낮춰 부드럽게 (곡이 바뀌어도 유지) */
    if (!g.paused && !g.count && document.visibilityState === 'visible' && fpsShow < (hzShow > 75 ? hzShow * 0.62 : 45) && autoK > 0.55) { if (++slowN >= 4) { slowN = 0; autoK *= 0.85; resize(); } }
    else slowN = 0;
  }
  const t = g.paused ? g.pauseT : nowT();
  if (!g.paused && !g.ended) update(t);
  if (G) { c2.setTransform(dpr, 0, 0, dpr, 0, 0); drawPlayfield(c2, Wd, Hd, G, t, {}); if (DBG && G.dbg) { c2.fillStyle = '#fff'; c2.font = '600 12px monospace'; c2.textAlign = 'left'; c2.textBaseline = 'top'; G.dbg.forEach((t, i) => c2.fillText(t, 10, 90 + i * 15)); }
  if (G && S.showFps) { c2.fillStyle = '#7dff9b'; c2.font = '700 13px ' + FF; c2.textAlign = 'left'; c2.textBaseline = 'bottom'; c2.fillText(fpsShow + ' FPS · 최대 ' + fpsWorst + 'ms' + (hzShow ? ' · 화면 ' + hzShow + 'Hz' : ''), 10, Hd - 8); } }
  inFrame = false;
  if (G && !G.ended) requestAnimationFrame(loop);
}

/* ---------- 일시정지 ---------- */
let pzI = 0;
const pzItems = () => $$('#ovPause .pz-it, #ovPause .pz-row');
function refreshPauseSpeed() { const e = $('#pSpV'); if (e) e.textContent = S.speed.toFixed(1); }
function refreshPause() {
  refreshPauseSpeed();
  const k = $('#pKey'); if (k) { k.textContent = S.hitSound ? 'ON' : 'OFF'; k.classList.toggle('off', !S.hitSound); }
  const bg = $('#pBg'); if (bg) { bg.textContent = S.bgBright > 0 ? 'ON' : 'OFF'; bg.classList.toggle('off', S.bgBright <= 0); }
  const seg = $('#pBgSeg'); if (seg) { if (!seg.children.length) for (let i = 0; i < 10; i++) seg.appendChild(document.createElement('i')); [...seg.children].forEach((e, i) => e.classList.toggle('f', i < Math.round(S.bgBright / 10))); }
  pzItems().forEach((e, i) => e.classList.toggle('on', i === pzI));
}
function pzAdjust(a, d) {
  if (a === 'speed') changeSpeed(S.speed + d * 0.5);
  else if (a === 'key') { S.hitSound = !S.hitSound; saveS(); try { applyVolumes(); } catch (e) {} }
  else if (a === 'bg') { S.bgBright = clamp(S.bgBright + d * 10, 0, 100); saveS(); }
  refreshPause();
}
function pzAct(el) {
  const a = el.dataset.a;
  if (a === 'resume') resumeGame(); else if (a === 'retry') restartGame(); else if (a === 'exit') exitGame();
  else if (a === 'key') pzAdjust('key', 0);
  else if (a === 'bg') { S.bgBright = S.bgBright > 0 ? 0 : 100; saveS(); refreshPause(); }
}
function pzKey(e) {
  const c = e.code, its = pzItems(), n = its.length;
  if (c === 'Escape') { e.preventDefault(); resumeGame(); return; }
  if (c === 'ArrowDown') { e.preventDefault(); pzI = (pzI + 1) % n; refreshPause(); }
  else if (c === 'ArrowUp') { e.preventDefault(); pzI = (pzI - 1 + n) % n; refreshPause(); }
  else if (c === 'ArrowLeft' || c === 'ArrowRight') { e.preventDefault(); const a = its[pzI].dataset.a, d = c === 'ArrowRight' ? 1 : -1; if (a === 'speed' || a === 'bg') pzAdjust(a, d); else if (a === 'key') pzAdjust('key', 0); }
  else if (c === 'Enter' || c === 'NumpadEnter') { e.preventDefault(); pzAct(its[pzI]); }
  else if (c === 'Digit1' || c === 'Numpad1') { e.preventDefault(); changeSpeed(S.speed - 0.1); }
  else if (c === 'Digit2' || c === 'Numpad2') { e.preventDefault(); changeSpeed(S.speed + 0.1); }
  else if (c === S.fn.slower) { e.preventDefault(); changeSpeed(S.speed - 0.5); }
  else if (c === S.fn.faster) { e.preventDefault(); changeSpeed(S.speed + 0.5); }
}
function fillPauseInfo() {
  const g = G, box = $('#pzInfo'); if (!box || !g) return; const ch = g.chart, grp = SEL.groups.find(x => x.charts.includes(ch)) || SEL.groups[SEL.gi];
  box.innerHTML = '';
  const jk = h('div', { class: 'jacket sm', 'data-jg': grp && grp.gid }, h('span', null, (ch.title || '?').slice(0, 1).toUpperCase()));
  box.append(jk, h('div', { class: 'pz-meta' }, h('b', null, ch.title), h('small', null, ch.artist || '—'), h('div', { class: 'chips' }, h('em', null, ch.keys + 'K'), h('em', null, ch.version), h('em', null, lvTxt(ch)))));
  if (grp) groupImg(grp).then(u => { if (u) paintImg(jk, u); });
}
function pauseGame() {
  const g = G; if (!g || g.paused || g.ended) return;
  if (g.mp) { if (!document.hidden) mpEscape(); return; }   // 멀티: 일시정지 없음, ESC 두 번이면 포기
  g.pauseT = nowT(); g.paused = true;
  g.down.forEach((s, L) => { if (g.holding[L]) { g.holding[L].state = 'broken'; g.holding[L] = null; judgeApply({ pct: 0, brk: true }, true, 0); } s.clear(); });
  try { AC.suspend(); } catch (e) {}
  pzI = 0; fillPauseInfo(); refreshPause(); show('#ovPause');
}
function resumeGame() {
  const g = G; if (!g || !g.paused || !isShown('#ovPause')) return;
  show('#ovPause', false); g.count = 3; g.cntT = performance.now();
  const tick = () => {
    if (G !== g) return; g.count--; g.cntT = performance.now();
    if (g.count <= 0) { g.count = 0; AC.resume().then(() => { if (G === g) g.paused = false; }).catch(() => { if (G === g) g.paused = false; }); }
    else setTimeout(tick, 650);
  };
  setTimeout(tick, 650);
}
(() => {   // 패드 모드: 실수로 눌리지 않게 일시정지 버튼은 길게(0.45초) 눌러야 동작
  const b = $('#pauseBtn'); let tm = 0, hinted = false;
  b.addEventListener('click', () => { if (!S.padMode) pauseGame(); });
  b.addEventListener('pointerdown', () => { if (!S.padMode) return; b.classList.add('charging'); tm = setTimeout(() => { b.classList.remove('charging'); tm = 0; pauseGame(); }, 450); });
  const cancel = () => { if (!tm) return; clearTimeout(tm); tm = 0; b.classList.remove('charging'); if (!hinted) { hinted = true; toast('길게 눌러야 일시정지돼요'); } };
  b.addEventListener('pointerup', cancel); b.addEventListener('pointerleave', cancel); b.addEventListener('pointercancel', cancel);
})();
$('#pResume').onclick = resumeGame; $('#pRetry').onclick = restartGame; $('#pExit').onclick = exitGame;
$$('#ovPause .pz-it').forEach(el => { el.onclick = () => pzAct(el); });
$$('#ovPause .pz-row').forEach(el => { el.onmouseenter = () => { pzI = pzItems().indexOf(el); refreshPause(); }; });
$$('#ovPause .pz-it').forEach(el => { el.onmouseenter = () => { pzI = pzItems().indexOf(el); refreshPause(); }; });
$('#pSpM').onclick = () => changeSpeed(S.speed - 0.1); $('#pSpP').onclick = () => changeSpeed(S.speed + 0.1);
$('#pKey').onclick = () => pzAdjust('key', 0);
$('#pBg').onclick = () => pzAct($('#pBg').closest('.pz-row'));
document.addEventListener('visibilitychange', () => { if (document.hidden) { releaseAllPtr(); pauseGame(); } });

/* =========================================================
   그리기 (게임 화면 · 옵션 미리보기 공용)
   g: 게임 상태 / opt.preview: 미리보기용(HUD 생략)
   ========================================================= */
function rr(c, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
const NOTE_COL = { white: ['#f4f6ff', '#8f9bff'], blue: ['#46d9ff', '#1b86c8'] };
const BEAM_COL = { white: '160,170,255', blue: '70,217,255' };


/* 정적 배경 캐시: 크기·배경 그림·밝기·테마가 바뀔 때만 다시 만듦 */
const BDC = { cv: null, key: '' };
function drawBackdrop(c, W, H, g, br, low) {
  const im = g.bgImg && g.bgImg.complete && g.bgImg.naturalWidth ? g.bgImg : null;
  const sx = c.getTransform ? c.getTransform().a : 1;                 // 현재 확대율(dpr)
  const key = [W, H, sx, br, low, TH.rgb, im ? im.src : ''].join('|');
  if (BDC.key !== key) {
    const cw = Math.max(2, Math.round(W * sx)), ch = Math.max(2, Math.round(H * sx));
    const o = BDC.cv || (BDC.cv = document.createElement('canvas')); o.width = cw; o.height = ch;
    const k = o.getContext('2d'); k.scale(sx, sx);
    const bg = k.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#0b0e22'); bg.addColorStop(1, '#04050c');
    k.fillStyle = bg; k.fillRect(0, 0, W, H);
    if (br > 0 && im) {
      const sc = Math.max(W / im.naturalWidth, H / im.naturalHeight), iw = im.naturalWidth * sc, ih = im.naturalHeight * sc;
      k.save(); k.globalAlpha = 0.5 * br; k.drawImage(im, (W - iw) / 2, (H - ih) / 2, iw, ih); k.restore();
      k.fillStyle = 'rgba(2,4,14,' + (0.58 + 0.2 * (1 - br)) + ')'; k.fillRect(0, 0, W, H);
    }
    if (br > 0) {
      if (!low) { const rg = k.createRadialGradient(W / 2, H * 0.35, 10, W / 2, H * 0.35, Math.max(W, H) * 0.6); rg.addColorStop(0, 'rgba(' + TH.rgb + ',' + 0.3 * br + ')'); rg.addColorStop(1, 'rgba(' + TH.rgb + ',0)'); k.fillStyle = rg; }
      else k.fillStyle = 'rgba(' + TH.rgb + ',' + 0.1 * br + ')';
      k.fillRect(0, 0, W, H);
    }
    BDC.key = key;
  }
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(BDC.cv, 0, 0); c.restore();
}

/* DJMAX 스타일 틀: 어두운 레인판 + 양옆 네온 기둥 + 판정선 아래 키 패드 영역 (직접 그린 단순한 모양) */
const GC = { cv: null, key: '' };   // 기어 장식 캐시 (크기·스킨이 바뀔 때만 다시 그림)
function drawDjmaxFrame(c, W, H, g, L0, now, po, low) {
  const { laneW, pw, left, judgeY } = L0, K = g.K, pad = Math.max(6, laneW * 0.08);
  const gk = getGear(), gp = gk.p, ac = gp.stripe || TH.ac, padOn = gp.pad || ac;
  c.save();
  // 레인판 뒤를 어둡게
  c.globalAlpha = 0.55 + 0.35 * po; c.fillStyle = gp.plate; c.fillRect(left, 0, pw, H);
  c.globalAlpha = 1;
  // 기둥·장식·패드 바닥: 캐시
  const sc = c.getTransform().a, key = [W, H, sc, K, left, laneW, judgeY, gk.id, ac].join('|');
  if (GC.key !== key) {
    if (!GC.cv) GC.cv = document.createElement('canvas');
    GC.cv.width = Math.round(W * sc); GC.cv.height = Math.round(H * sc);
    const g2 = GC.cv.getContext('2d'); g2.setTransform(sc, 0, 0, sc, 0, 0); gearStatic(g2, gp, ac, L0, W, H); GC.key = key;
  }
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(GC.cv, 0, 0); c.restore();
  if (!low) gearAnim(c, gp, ac, L0, H, now);
  else { const pil = Math.max(10, laneW * 0.42); c.fillStyle = ac; c.globalAlpha = 0.8; for (const sx of [left - pil, left + pw]) c.fillRect(sx + (sx < left ? pil * 0.62 : pil * 0.3), H * 0.05, Math.max(2, pil * 0.08), judgeY - H * 0.1); c.globalAlpha = 1; }
  // 판정선 아래: 키 패드 (패드 가로모드에서는 터치 가이드가 대신함)
  const top = judgeY + 6, h = H - top; if (h > 12 && !(S.padMode && W > H * 1.15 && S.touchGuide !== 'off')) {
    const ph = Math.min(h * 0.62, laneW * 1.15), py = top + (h - ph) * 0.38;
    for (let L = 0; L < K; L++) {
      const x = left + L * laneW + pad, w = laneW - pad * 2, down = g.down[L].size > 0, age = now - g.flash[L], a = down ? 1 : age < 140 ? 1 - age / 140 : 0;
      c.fillStyle = 'rgba(255,255,255,0.07)'; gearPadPath(c, gp.shape, x, py, w, ph); c.fill();
      if (a > 0) { c.globalAlpha = 0.25 + 0.65 * a; c.fillStyle = padOn; gearPadPath(c, gp.shape, x, py, w, ph); c.fill(); c.globalAlpha = 1; }
      c.strokeStyle = gp.trim ? gp.trim : 'rgba(255,255,255,0.22)'; c.globalAlpha = gp.trim ? 0.8 : 1; c.lineWidth = 1.5; gearPadPath(c, gp.shape, x, py, w, ph); c.stroke(); c.globalAlpha = 1;
    }
  }
  c.restore();
}

/* 터치 가이드 (패드 가로모드): 'ring' = 각 영역 아래쪽에 손가락 위치 원, 'zone' = 영역 구분선 + 누르면 영역 전체가 밝아짐 */
function drawTouchGuide(c, W, H, g, L0, now, low) {
  if (!S.padMode || W <= H * 1.15 || S.touchGuide === 'off') return;
  const K = g.K, bs = zoneBounds(W, K), edges = [0, ...bs, W], ac = getGear().p.stripe || TH.ac, zone = S.touchGuide === 'zone';
  const top = L0.judgeY, cy = top + (H - top) * 0.58, r = Math.max(14, Math.min((H - top) * 0.36, W * 0.07));
  c.save();
  if (zone) { c.strokeStyle = 'rgba(255,255,255,.16)'; c.lineWidth = 1; c.setLineDash([6, 8]); c.beginPath(); for (const x of bs) { c.moveTo(Math.round(x) + 0.5, 0); c.lineTo(Math.round(x) + 0.5, H); } c.stroke(); c.setLineDash([]); }
  for (let L = 0; L < K; L++) {
    const x0 = edges[L], x1 = edges[L + 1], cx = (x0 + x1) / 2, down = g.down[L].size > 0, age = now - g.flash[L], a = down ? 1 : age < 140 ? 1 - age / 140 : 0;
    if (zone && a > 0) { const gr = c.createLinearGradient(0, H, 0, H * 0.35); gr.addColorStop(0, 'rgba(255,255,255,' + 0.22 * a + ')'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(x0, H * 0.35, x1 - x0, H * 0.65); }
    const rr_ = Math.min(r, (x1 - x0) * 0.42);
    c.beginPath(); c.arc(cx, cy, rr_, 0, 6.3);
    c.fillStyle = a > 0 ? ac : '#fff'; c.globalAlpha = a > 0 ? 0.18 + 0.4 * a : 0.07; c.fill();
    c.globalAlpha = 0.28 + 0.5 * a; c.strokeStyle = a > 0 ? ac : '#fff'; c.lineWidth = a > 0 ? 3 : 2; c.stroke();
    if (!low) { c.globalAlpha = 0.18 + 0.3 * a; c.lineWidth = 1.5; c.beginPath(); c.arc(cx, cy, rr_ * 0.62, 0, 6.3); c.stroke(); }
    c.globalAlpha = 1;
  }
  c.restore();
}
function drawPlayfield(c, W, H, g, t, opt) {
  const K = g.K, L0 = calcLayout(W, H, K), { laneW, pw, left, judgeY, u, s } = L0, ap = approachMs(), now = performance.now();
  const low = S.gfx === 'low', po = S.panelOpacity / 100, br = S.bgBright / 100;
  // 배경: 매 프레임 다시 그리지 않고 한 번만 그려 둔 그림을 붙임 (큰 그림 확대·그라디언트가 가장 무거웠음)
  drawBackdrop(c, W, H, g, br, low);
  // 레인 (패널 투명도)
  if (S.layout === 'djmax') drawDjmaxFrame(c, W, H, g, L0, now, po, low);
  c.save(); c.globalAlpha = po;
  for (let L = 0; L < K; L++) {
    const x0 = left + L * laneW; c.fillStyle = L % 2 ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.075)'; c.fillRect(x0, 0, laneW, H);
    const down = g.down[L].size > 0, age = now - g.flash[L], a = down ? 0.42 : age < 160 ? 0.42 * (1 - age / 160) : 0;
    if (a > 0) {
      const col = BEAM_COL[laneColor(K, L)];
      if (low) { c.fillStyle = 'rgba(' + col + ',' + a * 0.6 + ')'; c.fillRect(x0, judgeY - H * 0.25, laneW, H * 0.25); }
      else { const gr = c.createLinearGradient(0, judgeY, 0, judgeY - H * 0.5); gr.addColorStop(0, 'rgba(' + col + ',' + a + ')'); gr.addColorStop(1, 'rgba(' + col + ',0)'); c.fillStyle = gr; c.fillRect(x0, judgeY - H * 0.5, laneW, H * 0.5); }
    }
  }
  c.strokeStyle = 'rgba(255,255,255,0.13)'; c.lineWidth = 1; c.beginPath();
  for (let L = 0; L <= K; L++) { const x = Math.round(left + L * laneW) + 0.5; c.moveTo(x, 0); c.lineTo(x, H); } c.stroke();
  c.strokeStyle = getGear().p.stripe || TH.acL; c.globalAlpha = po * 0.6; c.lineWidth = 2; c.beginPath(); c.moveTo(left, 0); c.lineTo(left, H); c.moveTo(left + pw, 0); c.lineTo(left + pw, H); c.stroke();
  c.restore();
  if (!opt || !opt.preview) drawTouchGuide(c, W, H, g, L0, now, low);
  // 노트 (+페이더)
  const nh = clamp(laneW * 0.2, 12, 26), yOf = nt => judgeY - (nt - t) / ap * judgeY;
  const FL = S.faderLen / 100, FF = Math.max(0.001, S.faderFeather / 100 * 0.5);
  const fadeA = y => { if (S.fader === 'none') return 1; const p = y / judgeY; return S.fader === 'in' ? clamp((p - FL) / FF, 0, 1) : clamp((1 - FL - p) / FF, 0, 1); };
  const nsk = getNoteSkin();
  for (let L = 0; L < K; L++) {
    const arr = g.lanes[L], x0 = left + L * laneW, ck = laneColor(K, L), col = nsk[ck];
    for (let i = g.drawStart[L]; i < arr.length; i++) {
      const n = arr[i]; if (n.t - t > ap + 120) break;
      if (n.state === 'hit' || (n.pr && n.state === 'missed')) continue;
      const dim = n.state === 'missed' || n.state === 'broken', hold = n.state === 'holding';
      let yh = yOf(n.t);
      const fa = hold ? 1 : fadeA(clamp(yh, 0, judgeY));
      if (fa <= 0.01) continue;
      c.globalAlpha = (dim ? 0.32 : 1) * fa;
      if (n.hold) {
        const yt = yOf(n.end); if (hold) yh = Math.min(yh, judgeY);
        const top = Math.max(yt, -30), bot = yh;
        if (bot > top) drawHoldBody(c, nsk, x0, laneW, top, bot, col, now, hold);
        if (yt > -nh && yt < H + nh && yt < yh - nh * 0.4) drawNoteShape(c, nsk.style, x0 + laneW * 0.2, yt + nh * 0.35, laneW * 0.6, nh * 0.8, col, now, L + 1);   // 롱노트 끝 장식
      }
      if (yh > -nh && yh < H + nh) {
        if (hold && !low) {            // shadowBlur는 태블릿에서 매우 무거워서, 겹친 반투명 사각형으로 빛 번짐을 흉내
          const ga = c.globalAlpha; c.fillStyle = col[0];
          c.globalAlpha = ga * 0.16; rr(c, x0 - 1, yh - nh - 7, laneW + 2, nh + 14, nh * 0.6); c.fill();
          c.globalAlpha = ga * 0.24; rr(c, x0 + 1, yh - nh - 3.5, laneW - 2, nh + 7, nh * 0.5); c.fill(); c.globalAlpha = ga;
        }
        drawNoteShape(c, nsk.style, x0 + 3, yh, laneW - 6, nh, col, now, L + (i & 3));
      }
      c.globalAlpha = 1;
    }
  }
  // 히트 이펙트 (스킨별)
  if (g.fx && g.fx.length) { for (const fx of g.fx) drawHitFx(c, fx, left + fx.L * laneW, laneW, judgeY, nsk[laneColor(K, fx.L)], now, nsk.fx); while (g.fx.length && now - g.fx[0].t > 340) g.fx.shift(); }
  // 판정선
  c.save(); c.fillStyle = getGear().p.line || getGear().p.stripe || TH.ac;
  if (!low) { c.globalAlpha = 0.12; c.fillRect(left, judgeY - 9, pw, 18); c.globalAlpha = 0.22; c.fillRect(left, judgeY - 5, pw, 10); c.globalAlpha = 1; }
  c.fillRect(left, judgeY - 2, pw, 4); c.restore();
  if (!opt.preview) drawHUD(c, W, H, g, t, L0, now);
  drawIndicators(c, W, H, g, L0, now);
  if (!opt.preview) {
    c.textAlign = 'center'; c.textBaseline = 'middle';
    if (g.count) {   // 일시정지 해제 카운트다운: 화면 크기에 비례해 크게, 숫자가 바뀔 때마다 살짝 커졌다 줄어드는 효과
      const fs = Math.round(clamp(Math.min(W, H) * 0.34, 140, 380)), k = g.cntT ? clamp((now - g.cntT) / 260, 0, 1) : 1, sc = 1 + 0.35 * (1 - k) * (1 - k);
      c.save(); c.translate(W / 2, H * 0.44); c.scale(sc, sc); c.globalAlpha = 0.55 + 0.45 * k;
      c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.arc(0, 0, fs * 0.72, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#fff'; c.font = '900 ' + fs + 'px ' + FF; c.fillText(g.count, 0, fs * 0.04); c.restore();
    }
    else if (t < -300) { c.fillStyle = 'rgba(255,255,255,0.8)'; c.font = '800 ' + Math.round(clamp(u * 5, 26, 52)) + 'px ' + FF; c.fillText('READY', W / 2, H * 0.42); }
    if (now - g.speedPop < 1100) { c.globalAlpha = clamp(1 - (now - g.speedPop - 700) / 400, 0, 1); c.fillStyle = '#fff'; c.font = '800 ' + Math.round(clamp(u * 4, 20, 36)) + 'px ' + FF; c.fillText('SPEED ' + S.speed.toFixed(1), W / 2, H * 0.14); c.globalAlpha = 1; }
  }
}

function drawHUD(c, W, H, g, t, L0, now) {
  const { u } = L0, dur = g.buf.duration * 1000, prog = clamp(t / dur, 0, 1);
  c.fillStyle = 'rgba(255,255,255,0.1)'; c.fillRect(0, 0, W, 4); c.fillStyle = TH.ac; c.fillRect(0, 0, W * prog, 4);
  const score = g.total ? g.sumPct / g.total * 10000 : 0;
  c.textBaseline = 'top'; c.textAlign = 'right'; c.fillStyle = '#fff'; c.font = '800 ' + Math.round(clamp(u * 4.2, 20, 40)) + 'px ' + FF;
  c.fillText(pad7(score), W - 14, 14);
  c.fillStyle = 'rgba(255,255,255,0.6)'; c.font = '600 ' + Math.round(clamp(u * 2.4, 12, 18)) + 'px ' + FF;
  c.fillText((g.done ? g.sumPct / g.done : 100).toFixed(2) + '%', W - 14, 14 + clamp(u * 4.8, 24, 46));
  c.textAlign = 'left'; c.fillStyle = 'rgba(255,255,255,0.45)'; c.font = '600 ' + Math.round(clamp(u * 2.3, 11, 16)) + 'px ' + FF;
  c.fillText(g.chart.title + '  [' + g.chart.version + ']', 14, 18);
}

/* 인디케이터: 콤보 / 판정 / EARLY·LATE / 트래커 (위치는 VISUAL > INDICATOR 설정) */
function drawIndicators(c, W, H, g, L0, now) {
  const { u, s, left, pw } = L0, cx = left + pw / 2, yc = S.comboY, rate = g.done ? g.sumPct / g.done : 100;
  // 콤보
  if (g.combo >= 2) {
    const age = now - g.comboT, sc = S.comboAnim === 'new' ? 1 + Math.max(0, 0.25 * (1 - age / 120)) : 1;
    c.save(); c.translate(cx, H - yc * s); c.scale(sc, sc); c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = 'rgba(255,255,255,0.92)'; c.font = '900 ' + Math.round(clamp(u * 9, 36, 90)) + 'px ' + FF; c.fillText(g.combo, 0, 0);
    c.fillStyle = 'rgba(255,255,255,0.5)'; c.font = '700 ' + Math.round(clamp(u * 2.6, 11, 20)) + 'px ' + FF; c.fillText('COMBO', 0, clamp(u * 5.4, 26, 52));
    c.restore();
  }
  // 판정
  const p = g.pop;
  if (p && now - p.t < 520) {
    const age = now - p.t, a = age < 380 ? 1 : 1 - (age - 380) / 140, sc = S.judgeAnim === 'new' ? 1 + Math.max(0, 0.18 * (1 - age / 100)) : 1;
    c.save(); c.globalAlpha = a; c.translate(cx, H - S.judgeTY * s); c.scale(sc, sc); c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = judgeColor(p.j); c.font = '900 ' + Math.round(clamp(u * 4, 18, 40)) + 'px ' + FF;
    c.fillText(p.j.brk ? 'BREAK' : 'MAX ' + Math.round(p.j.pct) + '%', 0, 0); c.restore();
    // EARLY / LATE 문자
    if ((S.elMode === 'text' || S.elMode === 'both') && !p.j.brk && p.dt && Math.abs(p.dt) > S.elThresh) {
      c.save(); c.globalAlpha = a; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '800 ' + Math.round(clamp(u * 2.3, 11, 17)) + 'px ' + FF;
      c.fillStyle = p.dt < 0 ? '#6ab7ff' : '#ff9aa8'; c.fillText(p.dt < 0 ? 'EARLY' : 'LATE', cx, H - S.judgeTY * s + clamp(u * 3.6, 18, 32)); c.restore();
    }
  }
  // EARLY/LATE 막대
  if (S.elMode === 'bar' || S.elMode === 'both') {
    const w = Math.min(pw * 0.8, 360 * Math.max(s, 0.6)), y = H - S.elY * s, range = winMs();
    c.save(); c.fillStyle = 'rgba(255,255,255,0.16)'; c.fillRect(cx - w / 2, y - 2, w, 4);
    c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillRect(cx - 1, y - 9, 2, 18);
    c.font = '700 ' + Math.round(clamp(u * 1.8, 9, 13)) + 'px ' + FF; c.textBaseline = 'middle'; c.textAlign = 'right'; c.fillStyle = '#6ab7ff'; c.fillText('EARLY', cx - w / 2 - 6, y);
    c.textAlign = 'left'; c.fillStyle = '#ff9aa8'; c.fillText('LATE', cx + w / 2 + 6, y);
    for (const hit of g.hits) {
      const age = now - hit.t; if (age > 1500) continue;
      c.globalAlpha = 1 - age / 1500; c.fillStyle = hit.pct >= 100 ? '#ffe066' : hit.pct >= 60 ? '#7dff9b' : '#ff9aa8';
      c.fillRect(cx + clamp(hit.dt / range, -1, 1) * w / 2 - 2, y - 12, 4, 24);
    }
    c.restore();
  }
  // 트래커
  const m = S.tracker; if (m === 'off') return;
  const cnt = g.counts, c100 = cnt[0], mid = cnt.slice(1, 11).reduce((a, b) => a + b, 0), brk = cnt[11];
  const y = H - S.trackerY * s, fs = Math.round(clamp(u * 2.6, 12, 19));
  c.save(); c.textBaseline = 'middle'; c.textAlign = 'center';
  const accTxt = () => { c.fillStyle = '#fff'; c.font = '800 ' + Math.round(fs * 1.3) + 'px ' + FF; c.fillText(rate.toFixed(2) + '%', cx, y); };
  const judTxt = (yy) => { c.font = '700 ' + fs + 'px ' + FF; c.fillStyle = '#ffe066'; c.textAlign = 'right'; c.fillText('MAX100% ' + c100, cx - 8, yy); c.textAlign = 'center'; c.fillStyle = '#ff9aa8'; c.fillText('·', cx, yy); c.textAlign = 'left'; c.fillStyle = '#ff6f8a'; c.fillText('90~1% ' + mid + '   BREAK ' + brk, cx + 8, yy); };
  if (m === 'in-acc' || m === 'both') accTxt();
  if (m === 'in-judge') judTxt(y);
  if (m === 'in-all') { accTxt(); judTxt(y + fs * 1.9); }
  if (m === 'out' || m === 'both') {
    const side = left > 170 || S.panelAlign === 'right' ? 'l' : 'r', px = side === 'l' ? left - 14 : left + pw + 14;
    c.textAlign = side === 'l' ? 'right' : 'left'; let yy = H - 520 * s;
    c.font = '800 ' + Math.round(fs * 1.5) + 'px ' + FF; c.fillStyle = '#fff'; c.fillText(rate.toFixed(2) + '%', px, yy); yy += fs * 2.2;
    c.font = '700 ' + fs + 'px ' + FF;
    c.fillStyle = '#ffe066'; c.fillText('MAX 100%  ' + c100, px, yy); yy += fs * 1.6;
    c.fillStyle = '#ff9a5c'; c.fillText('MAX 90~1%  ' + mid, px, yy); yy += fs * 1.6;
    c.fillStyle = '#ff3b4f'; c.fillText('BREAK  ' + brk, px, yy);
  }
  c.restore();
}
