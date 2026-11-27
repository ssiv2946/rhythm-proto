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
function decode(buf) {
  audio();
  return new Promise((res, rej) => {
    try { const p = AC.decodeAudioData(buf, res, rej); if (p && p.then) p.then(res, rej); } catch (e) { rej(e); }
  });
}
