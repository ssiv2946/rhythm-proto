'use strict';
/* ===== 오디오 ===== */
let AC = null, master = null, bgmBus = null, hitBus = null;
function audio() {
  if (!AC) {
    const C = window.AudioContext || window.webkitAudioContext;
    try { AC = new C({ latencyHint: S.bufferMode }); } catch (e) { AC = new C(); }
    master = AC.createGain(); master.connect(AC.destination);
    bgmBus = AC.createGain(); bgmBus.connect(master);
    hitBus = AC.createGain(); hitBus.connect(master);
  }
  if (AC.state === 'suspended') AC.resume().catch(() => {});
  applyVolumes();
  return AC;
}
function applyVolumes() {
  if (!AC) return;
  master.gain.value = S.sysVol / 100;
  bgmBus.gain.value = S.bgmVol / 100;
  hitBus.gain.value = S.hitSound ? S.hitVol / 100 * 0.6 : 0;
}
/* 사운드 버퍼 설정 변경 시 컨텍스트를 새로 만든다 (게임 중이 아닐 때만) */
function resetAudio() {
  if (typeof G !== 'undefined' && G) return false;
  if (typeof previewStop === 'function') previewStop(true);
  if (AC) { try { AC.close(); } catch (e) {} }
  AC = master = bgmBus = hitBus = null;
  if (typeof demoBuf !== 'undefined') demoBuf = null;
  return true;
}
function blip() {
  if (!AC || !S.hitSound) return;
  const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
  o.type = 'triangle'; o.frequency.setValueAtTime(1500, t); o.frequency.exponentialRampToValueAtTime(900, t + 0.04);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
  o.connect(g); g.connect(hitBus); o.start(t); o.stop(t + 0.08);
}
/* 디코딩된 음원(AudioBuffer)은 3분짜리 한 곡이 60MB 넘게 차지하므로, 한 번 불러온 곡을 전부 쥐고 있으면 곡을 훑어볼수록 램이 끝없이 늘어남.
   → 최근에 쓴 곡 몇 개만 남기고(용량 기준) 오래된 것부터 버림. 지금 재생 중인 곡은 재생 쪽이 따로 붙들고 있어서 안전. */
const BUFC = new Map();   // key → { p: Promise<AudioBuffer>, bytes }
const BUF_BUDGET = (() => { let mob = false; try { mob = matchMedia('(pointer:coarse)').matches; } catch (e) {} const dm = navigator.deviceMemory || 4; return (mob || dm <= 4 ? 100 : 200) * 1048576; })();
function bufTrim() {
  let tot = 0; for (const e of BUFC.values()) tot += e.bytes;
  for (const [k, e] of BUFC) { if (tot <= BUF_BUDGET || BUFC.size <= 1) break; BUFC.delete(k); tot -= e.bytes; }
}
function bufLoad(key, make) {
  let e = BUFC.get(key);
  if (e) { BUFC.delete(key); BUFC.set(key, e); return e.p; }       // 다시 쓰면 '가장 최근'으로
  e = { bytes: 0, p: null };
  e.p = make().then(b => { e.bytes = b.length * b.numberOfChannels * 4; bufTrim(); return b; }, err => { BUFC.delete(key); throw err; });
  BUFC.set(key, e); return e.p;
}
/* 곡 길이만 필요할 때: 통째로 디코딩하지 않고 메타데이터만 읽음 */
function metaDuration(src) {
  return new Promise((res, rej) => {
    const a = new Audio(); let done = false;
    const fin = (v, er) => { if (done) return; done = true; clearTimeout(tm); a.onloadedmetadata = a.onerror = null; try { a.removeAttribute('src'); a.load(); } catch (e) {} if (er || !(v > 0) || !isFinite(v)) rej(er || new Error('no duration')); else res(v); };
    const tm = setTimeout(() => fin(0, new Error('timeout')), 8000);
    a.preload = 'metadata'; a.onloadedmetadata = () => fin(a.duration); a.onerror = () => fin(0, new Error('meta')); a.src = src;
  });
}
function decode(buf) {
  audio();
  return new Promise((res, rej) => {
    try { const p = AC.decodeAudioData(buf, res, rej); if (p && p.then) p.then(res, rej); } catch (e) { rej(e); }
  });
}
