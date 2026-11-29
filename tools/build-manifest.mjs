#!/usr/bin/env node
// charts/manifest.json 자동 생성기 (의존성 없음, Node 18+)
//   사용: node tools/build-manifest.mjs [charts 폴더 경로]      (기본: ./charts)
//
// 폴더 구조:  charts/<곡ID>/  ← 곡 하나당 폴더 하나
//               ├ *.osu            (난이도마다 1개, osu!mania 채보)
//               ├ audio.mp3 …      (.osu의 AudioFilename)
//               ├ bg.jpg …         (.osu [Events]의 배경, 선택)
//               └ meta.json        (선택) 제목·아티스트·난이도 직접 지정
//
// meta.json 예시:
//   { "title": "My Song", "artist": "Me",
//     "levels": { "4K Hard": "★7.5", "Easy": 3 } }      ← 난이도 이름(Version) → 표기
//   · 숫자(3)는 "Lv.3", 문자열은 그대로 표시. ★숫자면 정렬에도 그 숫자를 사용.
//   · levels를 생략하면 앱이 .osu에서 ★ 표기나 추정 별점을 계산해요.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

// 난이도 계산은 앱(js/chart.js)의 함수를 그대로 가져와 써서 앱과 값이 항상 같게 해요.
const chartSrc = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'js', 'chart.js'), 'utf8');
const lvSrc = chartSrc.slice(chartSrc.indexOf('function fileLevel'), chartSrc.indexOf('/* ---- 파일 → 채보 목록'));
const lvCtx = { clamp: (v, a, b) => Math.min(b, Math.max(a, v)) };
vm.runInNewContext(lvSrc + ';this.fileLevel=fileLevel;this.computeLevel=computeLevel;', lvCtx);

//   별도 Pages 프로젝트로 곡만 올릴 때:  node tools/build-manifest.mjs dist-charts --osz incoming --cors
//   .osz를 그대로 넣고 싶다면:  node tools/build-manifest.mjs charts --osz incoming
//     incoming/ 안의 *.osz를 charts/<곡ID>/ 로 풀고(이미 풀린 곡은 건너뜀, --force면 다시 풂) manifest까지 만들어요.
//     곡ID는 파일명 앞의 숫자(예: "1276702 Eve - ….osz" → 1276702), 없으면 파일명을 영숫자로 바꾼 값이에요.
const args = process.argv.slice(2);
const flag = n => args.includes(n), opt = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const pos = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--osz')[0];
const root = path.resolve(pos || 'charts');
const out = path.join(root, 'manifest.json');
const AUDIO = /\.(mp3|ogg|wav|m4a)$/i, IMG = /\.(jpe?g|png|webp)$/i;

/* ---- .osz(zip) 풀기: 의존성 없이 zlib만 사용 ---- */
function unzip(buf, dest, keep) {
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('zip이 아니에요');
  let n = buf.readUInt16LE(e + 10), p = buf.readUInt32LE(e + 16), count = 0;
  while (n--) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), fl = buf.readUInt16LE(p + 28), ml = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), lh = buf.readUInt32LE(p + 42);
    const flags = buf.readUInt16LE(p + 8);
    let name = buf.toString(flags & 0x800 ? 'utf8' : 'utf8', p + 46, p + 46 + fl); p += 46 + fl + ml + cl;
    if (name.endsWith('/')) continue;
    name = path.basename(name.replace(/\\/g, '/'));           // 폴더 구조는 평평하게, 경로 탈출 방지
    if (!name || !keep(name)) continue;
    const ds = lh + 30 + buf.readUInt16LE(lh + 26) + buf.readUInt16LE(lh + 28), raw = buf.subarray(ds, ds + csize);
    fs.writeFileSync(path.join(dest, name), method === 0 ? raw : zlib.inflateRawSync(raw)); count++;
  }
  return count;
}
const oszDir = opt('--osz');
if (oszDir && fs.existsSync(oszDir)) {
  fs.mkdirSync(root, { recursive: true });
  for (const f of fs.readdirSync(oszDir).filter(f => /\.osz$/i.test(f))) {
    const id = (/^(\d+)/.exec(f) || [])[1] || f.replace(/\.osz$/i, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
    const dest = path.join(root, id);
    if (fs.existsSync(dest) && !flag('--force')) { console.log(`  = ${f} → ${id} (이미 있음, 건너뜀)`); continue; }
    fs.mkdirSync(dest, { recursive: true });
    try { const k = unzip(fs.readFileSync(path.join(oszDir, f)), dest, nm => /\.(osu|mp3|ogg|wav|m4a|jpe?g|png|webp)$/i.test(nm)); console.log(`  + ${f} → ${id} (${k}개 파일)`); }
    catch (err) { console.warn(`  ! ${f}: ${err.message}`); }
  }
}

const prev = new Map();
try { for (const s of JSON.parse(fs.readFileSync(out, 'utf8'))) for (const c of s.charts || []) prev.set(s.id + '/' + c.osu, c); } catch {}

function parseNotes(lines, keys) {
  const notes = [];
  for (const line of lines) {
    const p = line.split(','); if (p.length < 4) continue;
    const x = +p[0], t = Math.round(+p[2]), type = +p[3], lane = Math.min(keys - 1, Math.max(0, Math.floor(x * keys / 512)));
    if (type & 128) { const end = parseInt((p[5] || '').split(':')[0], 10); notes.push(end > t + 80 ? { t, end, lane } : { t, lane }); }
    else if (type & 1) notes.push({ t, lane });
  }
  return notes.sort((a, b) => a.t - b.t || a.lane - b.lane);
}
function parseOsu(text) {
  const sec = {}; let cur = '';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim(); if (!line || line.startsWith('//')) continue;
    const m = /^\[(.+)\]$/.exec(line); if (m) { cur = m[1]; sec[cur] = []; continue; }
    if (cur) sec[cur].push(line);
  }
  const kv = name => Object.fromEntries((sec[name] || []).map(l => { const i = l.indexOf(':'); return i < 0 ? [l, ''] : [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
  const G = kv('General'), M = kv('Metadata'), D = kv('Difficulty');
  let bg = null;
  for (const l of sec.Events || []) { const m = /^0,\s*0,\s*"([^"]+)"/.exec(l); if (m) { bg = m[1]; break; } }
  let bpm = 0;
  for (const l of sec.TimingPoints || []) { const p = l.split(','); if (p.length >= 7 && p[6] === '1' && +p[1] > 0) { bpm = Math.round(60000 / +p[1]); break; } }
  return {
    mode: +(G.Mode || 0), audio: G.AudioFilename || '', preview: Math.max(0, +(G.PreviewTime || 0)),
    title: M.TitleUnicode || M.Title || '', artist: M.ArtistUnicode || M.Artist || '', version: M.Version || '',
    keys: Math.round(+(D.CircleSize || 0)), bpm, bg, noteCount: (sec.HitObjects || []).length, notes: parseNotes(sec.HitObjects || [], Math.round(+(D.CircleSize || 0))),
  };
}

function levelFields(version, meta) {
  const v = meta && meta.levels && meta.levels[version];
  if (v === undefined || v === null) return {};
  if (typeof v === 'number') return { level: v, lvTxt: 'Lv.' + v, lvSort: v };
  const m = /(\d+(?:\.\d+)?)/.exec(String(v));
  return { level: m ? Math.max(1, Math.round(+m[1])) : 1, lvTxt: String(v), lvSort: m ? +m[1] : 0 };
}

const findFile = (files, target) => {
  if (!target) return null;
  const base = path.basename(target.replace(/\\/g, '/')).toLowerCase();
  return files.find(x => x.toLowerCase() === base) || null;
};

const sets = []; let nCharts = 0; const warn = [];
for (const d of fs.readdirSync(root, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name).sort()) {
  const dir = path.join(root, d), files = fs.readdirSync(dir);
  let meta = null;
  try { meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')); } catch {}
  const charts = [];
  for (const f of files.filter(f => /\.osu$/i.test(f)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))) {
    const o = parseOsu(fs.readFileSync(path.join(dir, f), 'utf8'));
    if (o.mode !== 3) { warn.push(`${d}/${f}: osu!mania 채보가 아니라 건너뜀`); continue; }
    if (o.keys < 4 || o.keys > 8) { warn.push(`${d}/${f}: 지원하지 않는 키 수(${o.keys}K, 4~8K만 지원)라 건너뜀`); continue; }
    if (!o.notes.length) { warn.push(`${d}/${f}: 노트가 없어 건너뜀`); continue; }
    if (o.audio && o.audio.toLowerCase() === 'virtual') { warn.push(`${d}/${f}: 키음 전용(virtual) 채보라 건너뜀`); continue; }
    const old = prev.get(d + '/' + f) || {};
    const audio = findFile(files, o.audio) || findFile(files, old.audio) || (!o.audio ? files.find(x => /\.(mp3|ogg|m4a)$/i.test(x)) || '' : '');
    if (!audio || !AUDIO.test(audio)) { warn.push(`${d}/${f}: BGM 파일(${o.audio || '없음'})을 찾지 못해 건너뜀`); continue; }
    const bg = findFile(files, o.bg) || findFile(files, old.bg) || files.find(x => IMG.test(x)) || null;
    const c = { osu: f, audio, ...(bg ? { bg } : {}),
      title: (meta && meta.title) || o.title, artist: (meta && meta.artist) || o.artist, version: o.version,
      keys: o.keys, bpm: o.bpm, preview: o.preview, noteCount: o.noteCount };
    const lv = levelFields(o.version, meta);
    const keep = ['level', 'lvTxt', 'lvSort'].some(k => old[k] !== undefined) ? { level: old.level, lvTxt: old.lvTxt, lvSort: old.lvSort } : {};
    if (Object.keys(lv).length) Object.assign(c, lv);
    else if (keep.lvTxt !== undefined) Object.assign(c, keep);
    else if (o.notes.length) Object.assign(c, lvCtx.fileLevel({ version: o.version, notes: o.notes, keys: o.keys }), { level: lvCtx.computeLevel(o.notes) });
    charts.push(c);
  }
  if (charts.length) { sets.push({ id: d, charts }); nCharts += charts.length; }
}
for (const d of fs.existsSync(root) ? fs.readdirSync(root, { withFileTypes: true }).filter(e => e.isDirectory()) : [])
  for (const f of fs.readdirSync(path.join(root, d.name))) if (fs.statSync(path.join(root, d.name, f)).size > 25 * 1024 * 1024) warn.push(`${d.name}/${f}: 25MiB 초과 — Cloudflare Pages는 파일당 25MiB까지만 올라가요`);
if (flag('--cors')) fs.writeFileSync(path.join(root, '_headers'), '/*\n  Access-Control-Allow-Origin: *\n  Cache-Control: public, max-age=86400\n/manifest.json\n  ! Cache-Control\n  Cache-Control: public, no-cache\n');
fs.writeFileSync(out, JSON.stringify(sets, null, 1) + '\n');
console.log(`manifest.json: 곡 ${sets.length}개 / 채보 ${nCharts}개 → ${out}`);
for (const w of warn) console.warn('  ! ' + w);
