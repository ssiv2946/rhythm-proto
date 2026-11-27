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

const root = path.resolve(process.argv[2] || 'charts');
const out = path.join(root, 'manifest.json');
const AUDIO = /\.(mp3|ogg|wav|m4a)$/i, IMG = /\.(jpe?g|png|webp)$/i;

const prev = new Map();
try { for (const s of JSON.parse(fs.readFileSync(out, 'utf8'))) for (const c of s.charts || []) prev.set(s.id + '/' + c.osu, c); } catch {}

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
    keys: Math.round(+(D.CircleSize || 0)), bpm, bg, noteCount: (sec.HitObjects || []).length,
  };
}

function levelFields(version, meta) {
  const v = meta && meta.levels && meta.levels[version];
  if (v === undefined) return {};
  if (typeof v === 'number') return { level: v, lvTxt: 'Lv.' + v, lvSort: v };
  const m = /(\d+(?:\.\d+)?)/.exec(String(v));
  return { level: m ? Math.max(1, Math.round(+m[1])) : 1, lvTxt: String(v), lvSort: m ? +m[1] : 0 };
}

const sets = []; let nCharts = 0; const warn = [];
for (const d of fs.readdirSync(root, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name).sort()) {
  const dir = path.join(root, d), files = fs.readdirSync(dir);
  let meta = null;
  try { meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')); } catch {}
  const charts = [];
  for (const f of files.filter(f => /\.osu$/i.test(f)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))) {
    const o = parseOsu(fs.readFileSync(path.join(dir, f), 'utf8'));
    if (o.mode !== 3 || o.keys < 1) { warn.push(`${d}/${f}: osu!mania 채보가 아니라 건너뜀`); continue; }
    const old = prev.get(d + '/' + f) || {};
    let audio = o.audio;
    if (!audio || !files.includes(audio)) audio = (old.audio && files.includes(old.audio)) ? old.audio : files.find(x => AUDIO.test(x)) || '';
    if (!audio) { warn.push(`${d}/${f}: 오디오 파일을 찾지 못해 건너뜀`); continue; }
    let bg = o.bg && files.includes(o.bg) ? o.bg : (old.bg && files.includes(old.bg) ? old.bg : files.find(x => IMG.test(x)) || null);
    const c = { osu: f, audio, ...(bg ? { bg } : {}),
      title: (meta && meta.title) || o.title, artist: (meta && meta.artist) || o.artist, version: o.version,
      keys: o.keys, bpm: o.bpm, preview: o.preview, noteCount: o.noteCount };
    const lv = levelFields(o.version, meta);
    const keep = ['level', 'lvTxt', 'lvSort'].some(k => old[k] !== undefined) ? { level: old.level, lvTxt: old.lvTxt, lvSort: old.lvSort } : {};
    Object.assign(c, Object.keys(lv).length ? lv : keep);
    charts.push(c);
  }
  if (charts.length) { sets.push({ id: d, charts }); nCharts += charts.length; }
}
fs.writeFileSync(out, JSON.stringify(sets, null, 1) + '\n');
console.log(`manifest.json: 곡 ${sets.length}개 / 채보 ${nCharts}개 → ${out}`);
for (const w of warn) console.warn('  ! ' + w);
