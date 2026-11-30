'use strict';
/* ===== 곡 선택 화면 음악 미리듣기 =====
   곡(그룹)을 고르면 잠깐 뒤 대표 구간을 페이드 인으로 재생하고, 곡 하나가 끝나면 반복한다.
   난이도만 바꿀 때는 끊기지 않는다. 게임 시작/설정 보정 중에는 멈춘다. */
const PV = { gid: '', tk: 0, src: null, gain: null, timer: 0, loopT: 0, playing: false, gesture: false };
const PV_LEN = 22, PV_DELAY = 350;

function pvMark(on) {
  PV.playing = on;
  document.querySelectorAll('.mp-pvbtn').forEach(b => { b.textContent = on ? '■ 미리듣기 끄기' : '♪ 미리듣기'; });
  const r = document.getElementById('select'); if (r) r.classList.toggle('pv', on);
}
function previewStop(fast) {
  clearTimeout(PV.timer); clearTimeout(PV.loopT); PV.tk++; PV.gid = '';
  const src = PV.src, gn = PV.gain; PV.src = PV.gain = null;
  if (src && gn && typeof AC !== 'undefined' && AC) {
    try {
      const t = AC.currentTime, d = fast ? 0.05 : 0.25;
      gn.gain.cancelScheduledValues(t); gn.gain.setValueAtTime(gn.gain.value, t); gn.gain.linearRampToValueAtTime(0, t + d);
      src.stop(t + d + 0.02);
    } catch (e) { try { src.stop(); } catch (e2) {} }
  }
  pvMark(false);
}
/* 미리듣기는 곡 전체를 디코딩(곡당 60MB 이상)하지 않고 <audio>로 스트리밍 재생 → 램·CPU 절약. 안 되면 예전 방식(디코딩)으로 */
const PVU = new Map();
function pvUrlFor(c) {
  if (c.audioUrl) return Promise.resolve(c.audioUrl);
  if (!c.pvBlob) return Promise.resolve(null);
  const k = c.pvKey || c;
  if (PVU.has(k)) { const p = PVU.get(k); PVU.delete(k); PVU.set(k, p); return p; }
  const p = c.pvBlob().then(b => URL.createObjectURL(b)); PVU.set(k, p);
  while (PVU.size > 3) { const [ok, op] = PVU.entries().next().value; PVU.delete(ok); op.then(u => URL.revokeObjectURL(u)).catch(() => {}); }
  return p;
}
async function pvGo(c, tk) {
  try {
    const url = await pvUrlFor(c).catch(() => null);
    if (tk !== PV.tk) return;
    if (AC && AC.state === 'suspended') { await AC.resume().catch(() => {}); }
    if (url) pvStartMedia(url, c, tk); else await pvFallback(c, tk);
  } catch (e) { /* 음원을 못 읽으면 조용히 건너뜀 */ }
}
async function pvFallback(c, tk) { try { const buf = await c.load(); if (tk !== PV.tk) return; if (AC && AC.state === 'suspended') await AC.resume().catch(() => {}); pvStart(buf, c, tk); } catch (e) {} }
function pvStartMedia(url, c, tk) {
  if (tk !== PV.tk || !(isShown('#select') || isShown('#mp'))) return;
  audio();
  const el = new Audio(); el.preload = 'auto'; el.crossOrigin = 'anonymous';
  let ms = null, gn = null, done = false, timer = 0;
  const kill = () => { clearTimeout(timer); el.onerror = el.onloadedmetadata = el.onplaying = null; try { el.pause(); } catch (e) {} try { el.removeAttribute('src'); el.load(); } catch (e) {} try { ms && ms.disconnect(); gn && gn.disconnect(); } catch (e) {} };
  const fallback = () => { if (done) return; done = true; kill(); if (tk === PV.tk) pvFallback(c, tk); };
  timer = setTimeout(fallback, 6000);
  el.onerror = fallback;
  el.onloadedmetadata = () => {
    if (tk !== PV.tk) { done = true; kill(); return; }
    const dur = el.duration; if (!(dur > 1) || !isFinite(dur)) return fallback();
    const len = Math.min(PV_LEN, dur); let off = c.preview > 0 ? c.preview / 1000 : (c.pid ? dur * 0.35 : 0);
    if (off + len > dur - 0.5) off = Math.max(0, dur - len - 0.5);
    try { ms = AC.createMediaElementSource(el); gn = AC.createGain(); ms.connect(gn); gn.connect(bgmBus); } catch (e) { return fallback(); }
    el.onplaying = () => {
      el.onplaying = null; if (done) return;
      if (tk !== PV.tk) { done = true; kill(); return; }
      done = true; clearTimeout(timer);
      const t = AC.currentTime + 0.02, fi = 0.9, fo = 1.4;
      gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(1, t + fi); gn.gain.setValueAtTime(1, t + len - fo); gn.gain.linearRampToValueAtTime(0, t + len);
      PV.src = { stop: tt => setTimeout(kill, Math.max(0, (tt - AC.currentTime) * 1000)) }; PV.gain = gn; pvMark(true);
      PV.loopT = setTimeout(() => { if (tk !== PV.tk) return; const old = PV.src; PV.src = null; if (old) old.stop(AC.currentTime); pvStartMedia(url, c, tk); }, (len + 0.35) * 1000);
    };
    try { el.currentTime = off; } catch (e) {}
    el.play().catch(fallback);
  };
  el.src = url;
}
function pvStart(buf, c, tk) {
  if (tk !== PV.tk || !(isShown('#select') || isShown('#mp'))) return;
  audio();
  const dur = buf.duration, len = Math.min(PV_LEN, dur);
  let off = c.preview > 0 ? c.preview / 1000 : (c.pid ? dur * 0.35 : 0);
  if (off + len > dur - 0.5) off = Math.max(0, dur - len - 0.5);
  const src = AC.createBufferSource(), gn = AC.createGain();
  src.buffer = buf; src.connect(gn); gn.connect(bgmBus);
  const t = AC.currentTime + 0.03, fi = 0.9, fo = 1.4;
  gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(1, t + fi);
  gn.gain.setValueAtTime(1, t + len - fo); gn.gain.linearRampToValueAtTime(0, t + len);
  src.start(t, off, len);
  PV.src = src; PV.gain = gn; pvMark(true);
  PV.loopT = setTimeout(() => { if (tk === PV.tk) pvStart(buf, c, tk); }, (len + 0.35) * 1000);
}
/* 곡 선택이 바뀌면 호출 (renderSelect 끝) */
function previewFor(g) {
  if (!g || !S.preview || !(isShown('#select') || isShown('#mp'))) { if (PV.src || PV.gid) previewStop(); return; }
  if (g.gid === PV.gid) return;
  previewStop(true); PV.gid = g.gid;
  const tk = PV.tk, c = g.charts[0];
  PV.timer = setTimeout(() => pvGo(c, tk), PV_DELAY);
}
/* 설정(S.preview)과 상관없이 바로 재생 — 멀티 로비의 미리듣기 버튼용 */
function previewForce(g) {
  if (!g) return; previewStop(true); PV.gid = g.gid;
  const tk = PV.tk, c = g.charts[0];
  pvGo(c, tk);
}
function previewToggle() {
  S.preview = !S.preview; saveS();
  if (!S.preview) previewStop(); else { PV.gid = ''; previewFor(curGroup()); }
  if (isShown('#select')) renderSelect();
}
/* 브라우저 자동재생 제한: 첫 터치/키 입력 후에 시작 */
['pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, () => {
  if (PV.gesture) return; PV.gesture = true;
  if (typeof G !== 'undefined' && G) return;
  if (isShown('#select') && S.preview && !PV.src) { const g = curGroup(); PV.gid = ''; previewFor(g); }
}, { capture: true, passive: true }));
