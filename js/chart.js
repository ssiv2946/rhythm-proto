'use strict';
/* ===== 채보: .osz 읽기, .osu 파서, 저장, 데모 곡 ===== */

/* ---- zip (외부 라이브러리 없이) ---- */
/* zip을 통째로 메모리에 올리지 않고(.osz 하나가 수십 MB일 수 있음) Blob에서 필요한 조각만 읽음 → 곡이 많아도 램을 거의 안 씀 */
async function openZip(src) {
  if (typeof DecompressionStream === 'undefined') throw new Error('이 브라우저는 압축 해제를 지원하지 않아요 (최신 Chrome/Safari 필요)');
  const blob = src instanceof Blob ? src : new Blob([src]), size = blob.size;
  const tl = Math.min(size, 22 + 65535), tail = new DataView(await blob.slice(size - tl).arrayBuffer()); let eocd = -1;
  for (let i = tl - 22; i >= 0; i--) { if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; } }
  if (eocd < 0) throw new Error('zip 형식이 아니에요');
  const count = tail.getUint16(eocd + 10, true), cdSize = tail.getUint32(eocd + 12, true), cdOff = tail.getUint32(eocd + 16, true);
  const dv = new DataView(await blob.slice(cdOff, cdOff + cdSize).arrayBuffer()), buf = dv.buffer;
  const td = new TextDecoder('utf-8'); const entries = []; let p = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > dv.byteLength || dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
    const nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
    entries.push({ name: td.decode(new Uint8Array(buf, p + 46, nlen)), method, csize, usize, lho });
    p += 46 + nlen + elen + clen;
  }
  async function read(e) {
    const lh = new DataView(await blob.slice(e.lho, e.lho + 30).arrayBuffer()), nl = lh.getUint16(26, true), el = lh.getUint16(28, true);
    const part = blob.slice(e.lho + 30 + nl + el, e.lho + 30 + nl + el + e.csize);
    if (e.method === 0) return part.arrayBuffer();
    if (e.method === 8) return await new Response(part.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
    throw new Error('지원하지 않는 압축 방식이에요');
  }
  return { entries, read };
}

/* ---- .osu (mania) ---- */
function parseOsu(text) {
  text = text.replace(/^﻿/, '');
  const g = {}, m = {}, d = {}, objs = [], tps = []; let sec = '', bgFile = '';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('//')) continue;
    if (line[0] === '[' && line.endsWith(']')) { sec = line.slice(1, -1); continue; }
    if (sec === 'HitObjects') { objs.push(line); continue; }
    if (sec === 'TimingPoints') { tps.push(line); continue; }
    if (sec === 'Events') { const mm = /^0\s*,\s*0\s*,\s*"([^"]+)"/.exec(line); if (mm && !bgFile) bgFile = mm[1].replace(/\\/g, '/').split('/').pop(); continue; }
    const i = line.indexOf(':'); if (i < 0) continue;
    const k = line.slice(0, i).trim(), v = line.slice(i + 1).trim();
    if (sec === 'General') g[k] = v; else if (sec === 'Metadata') m[k] = v; else if (sec === 'Difficulty') d[k] = v;
  }
  if (parseInt(g.Mode || '0', 10) !== 3) return { error: 'mania(키 모드) 맵이 아니에요' };
  const keys = clamp(Math.round(parseFloat(d.CircleSize || '4')), 1, 18);
  const notes = [];
  for (const line of objs) {
    const p = line.split(','); if (p.length < 4) continue;
    const x = +p[0], t = Math.round(+p[2]), type = +p[3];
    const lane = clamp(Math.floor(x * keys / 512), 0, keys - 1);
    if (type & 128) {
      const end = parseInt((p[5] || '').split(':')[0], 10);
      if (end > t + 80) notes.push({ t, end, lane }); else notes.push({ t, lane });
    } else if (type & 1) notes.push({ t, lane });
  }
  notes.sort((a, b) => a.t - b.t || a.lane - b.lane);
  let bpm = 0;
  for (const l of tps) { const p = l.split(','); const bl = parseFloat(p[1]); if (bl > 0 && (p[6] === undefined || p[6].trim() === '1')) { bpm = Math.round(60000 / bl); break; } }
  return { keys, notes, bpm, audio: g.AudioFilename || '', preview: parseInt(g.PreviewTime, 10) || 0, bg: bgFile, od: d.OverallDifficulty !== undefined ? parseFloat(d.OverallDifficulty) : NaN,
    title: m.TitleUnicode || m.Title || '(제목 없음)', artist: m.ArtistUnicode || m.Artist || '', version: m.Version || '' };
}

/* 파일에 적힌 난이도: 난이도 이름에 레벨(Lv.12 / ★12 등)이 있으면 그 값, 없으면 파일의 OD 값 */
function fileLevel(c) {
  const m = /[★☆]\s*(\d+(?:\.\d+)?)/.exec(c.version || '');
  if (m) return { lvTxt: '★' + m[1], lvSort: parseFloat(m[1]) };
  const sr = starRating(c.notes, c.keys);
  return { lvTxt: '★' + sr.toFixed(2), lvSort: sr };
}
/* osu!mania식 별점(추정): 열별/전체 스트레인을 400ms 구간 최고값으로 모아 가중합.
   공식 별점과 약간 다를 수 있어요. */
function starRating(notes, keys) {
  if (!notes.length) return 0;
  const DEC_I = 0.125, DEC_O = 0.30, STEP = 400;
  const ind = new Array(keys).fill(0), hold = new Array(keys).fill(-1e9);
  let ov = 0, prevT = notes[0].t, cur = 0, secEnd = notes[0].t + STEP; const peaks = [];
  let peak = 0;
  const dec = (v, dt, b) => v * Math.pow(b, dt / 1000);
  for (const n of notes) {
    const end = n.end || n.t, col = Math.min(keys - 1, n.lane), dt = Math.max(0, n.t - prevT);
    while (n.t >= secEnd) { peaks.push(Math.max(peak, dec(ind[col] , secEnd - prevT, DEC_I) + dec(ov, secEnd - prevT, DEC_O))); peak = 0; secEnd += STEP; }
    let hf = 1, ha = 0;
    for (let i = 0; i < keys; i++) {
      if (hold[i] > n.t + 1 && end > hold[i] + 1) ha = 1;
      if (hold[i] > end + 1) hf = 1.25;
      ind[i] = dec(ind[i], dt, DEC_I);
    }
    hold[col] = end;
    ind[col] += 2 * hf;
    ov = dec(ov, dt, DEC_O) + (1 + ha) * hf;
    cur = ind[col] + ov; if (cur > peak) peak = cur; prevT = n.t;
  }
  peaks.push(peak);
  peaks.sort((a, b) => b - a);
  let d = 0, w = 1; for (const p of peaks) { d += p * w; w *= 0.9; }
  return d * 0.018;
}
function computeLevel(notes) {
  if (notes.length < 2) return 1;
  const dur = (notes[notes.length - 1].t - notes[0].t) / 1000;
  return clamp(Math.round(notes.length / Math.max(dur, 1) * 1.15), 1, 15);
}

/* ---- 음원 지문(멀티에서 '같은 곡'인지 비교용): 파일 내용 해시, 결과는 기기에 저장 ---- */
async function audioHash(a, c) {
  const ck = 'rp2-ah|' + (c.title || '') + '|' + a.name + '|' + (a.size || 0);
  try { const v = localStorage.getItem(ck); if (v) return v; } catch (e) {}
  const buf = await a.read(); let v;
  try { const d = new Uint8Array(await crypto.subtle.digest('SHA-1', buf)); v = Array.from(d.slice(0, 10), x => x.toString(16).padStart(2, '0')).join(''); }
  catch (e) { const u = new Uint8Array(buf); let x = 2166136261, y = 5381; for (let i = 0; i < u.length; i++) { x = Math.imul(x ^ u[i], 16777619); y = (y * 33 + u[i]) | 0; } v = (x >>> 0).toString(16) + (y >>> 0).toString(16) + u.length.toString(16); }
  try { localStorage.setItem(ck, v); } catch (e) {}
  return v;
}

/* ---- 파일 → 채보 목록 ---- */
async function parseFiles(files) {
  const pool = [];
  for (const f of files) {
    const low = f.name.toLowerCase();
    if (low.endsWith('.osz') || low.endsWith('.zip')) {
      const z = await openZip(f);
      for (const e of z.entries) { if (e.name.endsWith('/')) continue; pool.push({ name: e.name.split('/').pop(), size: e.usize, read: () => z.read(e) }); }
    } else pool.push({ name: f.name, size: f.size, read: () => f.arrayBuffer() });
  }
  const out = [], imgCache = new Map(), akCache = new Map(), durCache = new Map();
  for (const p of pool.filter(p => p.name.toLowerCase().endsWith('.osu'))) {
    const c = parseOsu(new TextDecoder('utf-8').decode(await p.read()));
    if (c.error || !c.notes.length) continue;
    const a = pool.find(q => q.name.toLowerCase() === c.audio.toLowerCase());
    if (!a) continue;
    const im = c.bg && pool.find(q => q.name.toLowerCase() === c.bg.toLowerCase());
    out.push({
      img: im ? () => { if (!imgCache.has(im)) imgCache.set(im, im.read().then(b => URL.createObjectURL(new Blob([b], { type: /\.png$/i.test(im.name) ? 'image/png' : 'image/jpeg' }))).catch(() => null)); return imgCache.get(im); } : null,
      title: c.title, artist: c.artist, version: c.version, preview: c.preview, ...fileLevel(c), keys: c.keys, notes: c.notes, bpm: c.bpm, level: computeLevel(c.notes),
      load: () => bufLoad(a, () => a.read().then(decode)),
      pvKey: a, pvBlob: async () => { const b = await a.read(), ext = (a.name.split('.').pop() || '').toLowerCase(); return new Blob([b], { type: ext === 'mp3' ? 'audio/mpeg' : ext === 'ogg' ? 'audio/ogg' : ext === 'wav' ? 'audio/wav' : '' }); },   // 미리듣기용(통째로 디코딩하지 않고 스트리밍 재생)
      dur: () => { if (!durCache.has(a)) durCache.set(a, (async () => { const b = await a.read(), ext = (a.name.split('.').pop() || '').toLowerCase(), u = URL.createObjectURL(new Blob([b], { type: ext === 'mp3' ? 'audio/mpeg' : ext === 'ogg' ? 'audio/ogg' : ext === 'wav' ? 'audio/wav' : '' })); try { return await metaDuration(u); } finally { URL.revokeObjectURL(u); } })().catch(() => bufLoad(a, () => a.read().then(decode)).then(x => x.duration))); return durCache.get(a); },
      audioKey: () => { if (!akCache.has(a)) akCache.set(a, audioHash(a, c)); return akCache.get(a); }
    });
  }
  return out;
}

/* ---- IndexedDB: 불러온 채보를 이 기기에 저장(편의용) ---- */
function idb() { return new Promise((res, rej) => { try { const r = indexedDB.open('rhythm-proto', 1); r.onupgradeneeded = () => r.result.createObjectStore('sets', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }); }
async function dbPut(rec) { try { const db = await idb(); await new Promise((res, rej) => { const tx = db.transaction('sets', 'readwrite'); tx.objectStore('sets').put(rec); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); return true; } catch (e) { return false; } }
async function dbAll() { try { const db = await idb(); return await new Promise((res, rej) => { const r = db.transaction('sets').objectStore('sets').getAll(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); } catch (e) { return []; } }
async function dbKeys() { try { const db = await idb(); return await new Promise((res, rej) => { const r = db.transaction('sets').objectStore('sets').getAllKeys(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); } catch (e) { return []; } }
async function dbGet(id) { try { const db = await idb(); return await new Promise((res, rej) => { const r = db.transaction('sets').objectStore('sets').get(id); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); } catch (e) { return null; } }
async function dbDel(id) { try { const db = await idb(); await new Promise((res, rej) => { const tx = db.transaction('sets', 'readwrite'); tx.objectStore('sets').delete(id); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); } catch (e) {} }

/* ---- 최고 기록 / 통계 ---- */
let BEST = {}, STATS = { plays: 0 };
try { BEST = JSON.parse(localStorage.getItem('rp2-best') || '{}'); STATS = Object.assign(STATS, JSON.parse(localStorage.getItem('rp2-stats') || '{}')); } catch (e) {}
const saveBest = () => { try { localStorage.setItem('rp2-best', JSON.stringify(BEST)); localStorage.setItem('rp2-stats', JSON.stringify(STATS)); } catch (e) {} };

/* ---- 곡 길이(초): 음원을 한 번 읽을 때 기기에 저장해 둠 ---- */
let LEN = {};
try { LEN = JSON.parse(localStorage.getItem('rp2-len') || '{}'); } catch (e) {}
const lenKey = c => (c.pid || c.id) + '|' + (c.title || '');
const getLen = c => LEN[lenKey(c)] || 0;
function setLen(c, sec) { if (!(sec > 0)) return; LEN[lenKey(c)] = Math.round(sec * 10) / 10; try { localStorage.setItem('rp2-len', JSON.stringify(LEN)); } catch (e) {} }
const fmtLen = sec => sec > 0 ? Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0') : '';

/* ---- 데모 곡: 직접 합성 + 자동 채보 (오리지널) ---- */
const DEMO = { bpm: 128, bars: 32 };
function makeDemoAudio(ac) {
  const sr = ac.sampleRate, beat = 60 / DEMO.bpm, dur = DEMO.bars * 4 * beat + 2.5, TAU = Math.PI * 2;
  const buf = ac.createBuffer(2, Math.ceil(dur * sr), sr), L = buf.getChannelData(0), R = buf.getChannelData(1), rnd = mulberry32(11);
  function put(t0, len, pan, fn) {
    const s = Math.floor(t0 * sr), n = Math.floor(len * sr), gl = pan > 0 ? 1 - pan : 1, gr = pan < 0 ? 1 + pan : 1;
    for (let i = 0; i < n; i++) { const j = s + i; if (j >= L.length) break; const v = fn(i / sr, i / n); L[j] += v * gl; R[j] += v * gr; }
  }
  const tri = x => 2 * Math.abs(2 * (x - Math.floor(x + 0.5))) - 1;
  const kick = t => put(t, 0.4, 0, tt => Math.sin(TAU * (48 * tt + (95 / 28) * (1 - Math.exp(-28 * tt)))) * Math.exp(-tt * 8) * 0.95);
  const snare = t => put(t, 0.28, 0, tt => (rnd() * 2 - 1) * Math.exp(-tt * 20) * 0.55 + Math.sin(TAU * 185 * tt) * Math.exp(-tt * 26) * 0.4);
  let hp = 0;
  const hat = (t, open, pan, vol) => put(t, open ? 0.3 : 0.08, pan, tt => { const n = rnd() * 2 - 1; const v = n - hp; hp = n; return v * Math.exp(-tt * (open ? 16 : 70)) * 0.2 * vol; });
  const bass = (t, f, len) => put(t, len, 0, (tt, u) => { const env = Math.min(1, tt / 0.006) * Math.exp(-tt * 3.5) * (u > 0.85 ? (1 - u) / 0.15 : 1); const ph = tt * f; return (Math.sin(TAU * ph) + 0.35 * Math.sin(TAU * 2 * ph) + 0.18 * (((ph % 1) * 2) - 1)) * env * 0.34; });
  const lead = (t, f, len, pan) => put(t, len, pan, (tt, u) => { const env = Math.min(1, tt / 0.004) * Math.exp(-tt * 7) * (u > 0.8 ? (1 - u) / 0.2 : 1); return (tri(tt * f) + 0.6 * tri(tt * f * 1.004) + 0.3 * Math.sin(TAU * 2 * tt * f)) * env * 0.16; });
  const pad = (t, fs, len) => fs.forEach(f => put(t, len, 0, (tt, u) => Math.sin(TAU * f * tt) * Math.min(1, tt / 0.4) * (u > 0.8 ? (1 - u) / 0.2 : 1) * 0.045));
  const ROOT = [55, 43.654, 65.406, 48.999];
  const CH = [[220, 261.63, 329.63], [174.61, 220, 261.63], [261.63, 329.63, 392], [196, 246.94, 293.66]];
  const ARP1 = [0, 1, 2, 1], ARP2 = [0, 1, 2, 1, 2, 1, 0, 1];
  for (let bar = 0; bar < DEMO.bars; bar++) {
    const t0 = bar * 4 * beat, ci = bar % 4, sec = bar < 2 ? -1 : bar < 8 ? 0 : bar < 16 ? 1 : bar < 24 ? 2 : 3;
    pad(t0, CH[ci], 4 * beat);
    const body = bar >= 2 && bar < 31;
    for (let b = 0; b < 4; b++) {
      const tb = t0 + b * beat;
      if (body) { kick(tb); if (b === 1 || b === 3) snare(tb); }
      if (bar >= 1 && bar < 31) {
        hat(tb + beat / 2, b === 3 && bar % 4 === 3, 0.25 * (b % 2 ? 1 : -1), 1);
        if (sec >= 2) { hat(tb + beat / 4, false, -0.3, 0.6); hat(tb + beat * 3 / 4, false, 0.3, 0.6); }
      }
    }
    if (body) {
      for (let i = 0; i < 8; i++) bass(t0 + i * beat / 2, ROOT[ci] * ((i === 2 || i === 6) ? 2 : 1), beat / 2 * 0.92);
      if (sec >= 1) {
        const steps = sec >= 2 ? 16 : 8, dt = sec >= 2 ? beat / 4 : beat / 2, pat = sec >= 2 ? ARP2 : ARP1;
        for (let i = 0; i < steps; i++) lead(t0 + i * dt, CH[ci][pat[i % pat.length]] * 2, dt * 0.9, (i % 2 ? 0.3 : -0.3));
      }
    }
    if (bar === 31) { kick(t0); bass(t0, ROOT[ci], beat * 3); CH[ci].forEach(f => lead(t0, f * 2, beat * 3, 0)); }
  }
  for (let i = 0; i < L.length; i++) { L[i] = Math.tanh(L[i] * 0.9); R[i] = Math.tanh(R[i] * 0.9); }
  return buf;
}
let demoBuf = null;
function getDemo() { audio(); if (!demoBuf) demoBuf = makeDemoAudio(AC); return demoBuf; }

function genChart(keys, diff, seed) {
  const rnd = mulberry32(seed), beatMs = 60000 / DEMO.bpm, stepMs = beatMs / 4, notes = [];
  const busy = new Array(keys).fill(-1); let prev = Math.floor(keys / 2), prev2 = -1;
  function pick(t) {
    let bestL = -1, bestS = 1e9;
    for (let l = 0; l < keys; l++) {
      if (busy[l] > t - 1 || l === prev) continue;
      const s = Math.abs(l - prev) + rnd() * 2.5 + (l === prev2 ? 1.5 : 0);
      if (s < bestS) { bestS = s; bestL = l; }
    }
    return bestL;
  }
  function add(t, hold) {
    const l = pick(t); if (l < 0) return -1;
    const n = { t: Math.round(t), lane: l };
    if (hold) { n.end = Math.round(t + hold); busy[l] = n.end + stepMs; } else busy[l] = t;
    notes.push(n); prev2 = prev; prev = l; return l;
  }
  const P = diff === 0 ? [[.85, 0, 0], [1, .45, 0], [1, .7, 0], [1, .8, 0]] : [[1, .35, 0], [1, .9, 0], [1, 1, .35], [1, 1, .5]];
  for (let bar = 2; bar < 32; bar++) {
    const sec = bar < 8 ? 0 : bar < 16 ? 1 : bar < 24 ? 2 : 3;
    for (let st = 0; st < 16; st++) {
      const t = (bar * 16 + st) * stepMs, beat = st >> 2, sub = st & 3;
      if (bar === 31) { if (st === 0) { add(t, 0); add(t, 0); } break; }
      const holding = busy.some(b => b > t), k = sub === 0 ? 0 : sub === 2 ? 1 : 2;
      let p = P[sec][k]; if (holding) p *= k === 2 ? 0 : 0.6;
      if (sub === 0 && beat === 0 && sec >= 2 && bar % 2 === 0 && rnd() < (diff === 0 ? 0.5 : 0.6) && !holding) { add(t, beatMs * (rnd() < 0.5 ? 1 : 2)); continue; }
      if (rnd() < p) { add(t, 0); if (sub === 0 && beat === 0 && sec >= 1 && rnd() < (diff === 0 ? 0.25 : 0.5)) add(t, 0); }
    }
  }
  notes.sort((a, b) => a.t - b.t || a.lane - b.lane);
  return notes;
}
const mkDemo = (id, version, keys, diff, seed) => { const notes = genChart(keys, diff, seed);
  return { id, title: 'Neon Pulse (데모)', artist: '자동 합성 · 오리지널', version, keys, notes, bpm: DEMO.bpm, level: computeLevel(notes), lvTxt: '★' + starRating(notes, keys).toFixed(2), lvSort: starRating(notes, keys), pid: null, load: async () => getDemo() }; };
const demoCharts = [mkDemo('demo-4e', 'EASY', 4, 0, 101), mkDemo('demo-4n', 'NORMAL', 4, 1, 202), mkDemo('demo-6n', 'NORMAL', 6, 1, 303)];
let builtinCharts = [];
let userCharts = [];

/* ---- 기본 내장 채보 (charts/manifest.json 지연 로딩) ---- */
/* 채보 출처는 여러 곳: window.CHART_BASE(문자열 또는 배열, 기존 원격 주소 → pid 'b-')
   + 이 사이트의 charts/ (직접 만든 오리지널, Pages에 함께 배포 → pid 'o-').
   한 출처가 실패해도 나머지는 계속 불러와요. */
async function loadBuiltinCharts() {
  const remote = [].concat(window.CHART_BASE || []).filter(Boolean).map(r => ({ root: r.replace(/\/?$/, '/'), pre: 'b-' }));
  const roots = [...remote, { root: 'charts/', pre: 'o-' }];
  const lists = await Promise.all(roots.map(r => loadChartSource(r.root, r.pre)));
  builtinCharts = lists.flat();
}
/* manifest는 브라우저 HTTP 캐시 때문에 옛날 것이 남아 새로 올린 곡이 사람마다 안 보일 수 있어서 항상 서버에 확인(no-cache: 안 바뀌었으면 304라 가벼움).
   네트워크 오류는 2번 더 시도하고, 끝까지 안 되면 캐시에 남은 예전 목록이라도 씀. 404(없는 출처)는 바로 포기. */
async function fetchManifest(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, { cache: i < 2 ? 'no-cache' : 'force-cache' });
      if (res.ok) { const j = await res.json(); if (Array.isArray(j)) return j; }
      else if (res.status < 500) return null;
    } catch (e) {}
    await new Promise(r => setTimeout(r, 500 * (i + 1)));
  }
  return undefined;   // 끝내 못 불러옴 (404와 구분)
}
async function loadChartSource(root, pre) {
  try {
    const sets = await fetchManifest(root + 'manifest.json');
    if (sets === undefined && pre === 'b-') { window.CHART_ERR = true; setTimeout(() => { try { toast('기본 곡 목록을 못 불러왔어요. 네트워크를 확인하고 새로고침해 주세요'); } catch (e) {} }, 1500); }
    if (!sets) return [];
    const out = [];
    for (const s of sets) {
      const base = root + s.id + '/';
      const pid = pre + s.id;
      for (const c of s.charts || []) {
        const audioUrl = base + encodeURIComponent(c.audio);
        const osuUrl = base + encodeURIComponent(c.osu);
        const bgUrl = c.bg ? base + encodeURIComponent(c.bg) : null;
        const item = {
          id: pid + '|' + c.version + '|' + c.keys,
          pid,
          builtin: true,
          title: c.title,
          artist: c.artist || '',
          version: c.version || '',
          keys: c.keys,
          bpm: c.bpm || 0,
          preview: c.preview || 0,
          level: c.level || 1,
          lvTxt: c.lvTxt || ('Lv.' + (c.level || 1)),
          lvSort: c.lvSort !== undefined ? c.lvSort : (c.level || 1),
          noteCount: c.noteCount || 0,
          needLv: !(c.level || c.lvTxt),
          notes: null,
          img: bgUrl ? () => Promise.resolve(bgUrl) : null,
          load: () => bufLoad(audioUrl, () => fetch(audioUrl).then(r => {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.arrayBuffer();
          }).then(decode)),
          audioUrl,
          dur: () => metaDuration(audioUrl).catch(() => bufLoad(audioUrl, () => fetch(audioUrl).then(r => r.arrayBuffer()).then(decode)).then(x => x.duration)),
          loadNotes: async () => {
            if (!item.notes) {
              const r = await fetch(osuUrl);
              if (!r.ok) throw new Error('채보 로드 실패 (' + r.status + ')');
              const parsed = parseOsu(await r.text());
              if (parsed.error || !parsed.notes.length) throw new Error(parsed.error || '노트가 없어요');
              item.notes = parsed.notes;
            }
            return item.notes;
          }
        };
        out.push(item);
      }
    }
    return out;
  } catch (e) { return []; /* 로컬 file:// 실행 등에서는 조용히 건너뜀 */ }
}

/* manifest에 난이도(level/lvTxt)가 없는 내장 채보는 .osu를 읽어 ★ 표기나 추정 별점으로 채움 */
async function fillBuiltinLevels() {
  const todo = builtinCharts.filter(c => c.needLv); if (!todo.length) return;
  let i = 0;
  const worker = async () => {
    while (i < todo.length) {
      const c = todo[i++];
      try { await c.loadNotes(); Object.assign(c, fileLevel(c), { noteCount: c.notes.length }); c.level = Math.max(1, Math.round(c.lvSort)); c.needLv = false; } catch (e) { /* 건너뜀 */ }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (typeof cloudApplyRecords === 'function') cloudApplyRecords();
  if (typeof refreshGroups === 'function') { refreshGroups(); if (typeof isShown === 'function' && isShown('#select')) renderSelect(); }
}

/* ---- 곡(그룹) 목록 ---- */
function buildGroups() {
  const map = new Map();
  for (const c of [...demoCharts, ...builtinCharts, ...userCharts]) {
    const gid = (c.pid || 'demo') + '|' + c.title;
    if (!map.has(gid)) map.set(gid, { gid, pid: c.pid, builtin: !!c.builtin, title: c.title, artist: c.artist, bpm: c.bpm, charts: [], hue: 0 });
    map.get(gid).charts.push(c);
  }
  const arr = [...map.values()];
  for (const g of arr) { let hs = 0; for (const ch of g.title) hs = (hs * 31 + ch.charCodeAt(0)) % 360; g.hue = g.pid ? hs : 330; if (!g.bpm) g.bpm = g.charts.find(c => c.bpm)?.bpm || 0; }
  return arr;
}
