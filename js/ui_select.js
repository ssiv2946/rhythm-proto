'use strict';
/* ===== 곡 선택 / 결과 화면 / 시스템 OPTION / 채보 불러오기 ===== */

const SEL = { gi: 0, K: null, ci: 0, delArm: '', groups: [] };
const GRADE_COL = { S: '#ffe066', A: '#ff9ad1', B: '#7fd6ff', C: '#a6f0a0', D: '#b9b5c8' };
const BUCKET_COL = ['#ffe066', '#ffcf4d', '#ffbd47', '#ffa64d', '#ff9460', '#ff8174', '#ff6f8a', '#f95ca0', '#f04aa8', '#d63fb8', '#b83cc4', '#ff3b4f'];

/* ---------- 곡 이미지 (.osz 안의 배경 그림) ---------- */
const IMG = new Map(); // gid → url | null
function groupImg(g) {
  if (!g) return Promise.resolve(null);
  if (IMG.has(g.gid)) return Promise.resolve(IMG.get(g.gid));
  const c = g.charts.find(x => x.img);
  const p = c ? c.img().then(u => { IMG.set(g.gid, u); return u; }) : (IMG.set(g.gid, null), Promise.resolve(null));
  return p;
}

/* ---------- 줄여 쓰는 이미지 (램 절약) ----------
   커버 원본(보통 1920×1080)을 그대로 화면에 올리면 52px짜리 목록 썸네일 하나도 8MB 넘게 디코딩돼서 곡이 많으면 램이 수백 MB~GB로 늘어남.
   → 쓰임새에 맞게 줄인 작은 JPEG를 만들어 쓰고(목록 192px · 큰 커버/배경 640px), 원본은 플레이 배경에만 사용. 동시에 3개까지만 만들어 순간 부담도 줄임. */
const THUMB = new Map(), THUMB_URL = new Map(), THUMB_Q = []; let thumbBusy = 0;
function thumbNow(url, px) { return THUMB_URL.get(px + '|' + url) || null; }
function thumbFor(url, px) {
  const k = px + '|' + url; if (THUMB.has(k)) return THUMB.get(k);
  const p = new Promise(res => { THUMB_Q.push({ url, px, k, res }); thumbPump(); });
  THUMB.set(k, p); return p;
}
function thumbPump() {
  while (thumbBusy < 3 && THUMB_Q.length) {
    const j = THUMB_Q.shift(); thumbBusy++;
    const fin = u => { thumbBusy--; THUMB_URL.set(j.k, u); j.res(u); thumbPump(); };
    const viaImage = () => {
      const im = new Image(); im.crossOrigin = 'anonymous'; im.decoding = 'async';
      const done = u => { im.onload = im.onerror = null; im.removeAttribute('src'); fin(u); };
      im.onload = () => {
        try {
          const w = im.naturalWidth, hh = im.naturalHeight, s = Math.min(1, j.px / Math.max(w, hh)), cw = Math.max(1, Math.round(w * s)), ch = Math.max(1, Math.round(hh * s));
          const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; cv.getContext('2d').drawImage(im, 0, 0, cw, ch);
          cv.toBlob(b => { cv.width = cv.height = 0; done(b ? URL.createObjectURL(b) : j.url); }, 'image/jpeg', 0.82);
        } catch (e) { done(j.url); }
      };
      im.onerror = () => done(j.url); im.src = j.url;
    };
    // 가능하면 디코딩 단계에서 바로 줄여서 받음(원본 크기 비트맵을 만들지 않음). 안 되면 기존 방식
    if (typeof createImageBitmap === 'function') {
      fetch(j.url).then(r => { if (!r.ok) throw 0; return r.blob(); }).then(bl => createImageBitmap(bl, { resizeWidth: j.px, resizeQuality: 'medium' })).then(bm => {
        const cv = document.createElement('canvas'); cv.width = bm.width; cv.height = bm.height; cv.getContext('2d').drawImage(bm, 0, 0); bm.close();
        cv.toBlob(b => { cv.width = cv.height = 0; fin(b ? URL.createObjectURL(b) : j.url); }, 'image/jpeg', 0.82);
      }).catch(viaImage);
    } else viaImage();
  }
}
const thumbPx = el => el.classList.contains('jk') ? 192 : el.classList.contains('sm') ? 320 : 640;
/* 요소의 배경(--bgimg 등 CSS 변수)을 줄인 이미지로 */
function setBg(root, prop, url) {
  if (!root || !url) return; root['_bg' + prop] = url;
  const set = t => { if (root['_bg' + prop] === url) root.style.setProperty(prop, 'url("' + t + '")'); };
  const n = thumbNow(url, 640); if (n) set(n); else thumbFor(url, 640).then(set);
}
function paintImg(el, url) {
  if (!el || !url || el.dataset.pu === url) return; el.dataset.pu = url;
  const px = thumbPx(el), put = t => { if (el.dataset.pu === url) { el.style.backgroundImage = 'url("' + t + '")'; el.classList.add('hasimg'); } };
  const n = thumbNow(url, px); if (n) put(n); else thumbFor(url, px).then(put);
}
function inView(e) {
  const l = e.closest('.song-list'); if (!l) return true;
  const r = e.getBoundingClientRect(), b = l.getBoundingClientRect(), m = 240;
  return r.bottom > b.top - m && r.top < b.bottom + m && r.right > b.left - m && r.left < b.right + m;
}
let _imgT = 0;
function onListScroll() { clearTimeout(_imgT); _imgT = setTimeout(() => { if (isShown('#select')) applyImages(); }, 120); }
function jgEls(root, gid) { try { return $$('[data-jg="' + CSS.escape(gid) + '"]', root); } catch (e) { return $$('[data-jg]', root).filter(e => e.dataset.jg === gid); } }
function applyImages() {
  const root = $('#select'), cur = curGroup(), by = new Map();
  $$('[data-jg]', root).forEach(e => { const a = by.get(e.dataset.jg); if (a) a.push(e); else by.set(e.dataset.jg, [e]); });   // 한 번에 gid별로 묶기 (곡마다 전체를 다시 훑으면 곡 수² 만큼 느려짐)
  const vis = isShown('#select');   // 숨겨진 화면은 위치가 전부 0이라 '화면 안'으로 오인돼 모든 곡 그림을 불러오던 문제
  SEL.groups.forEach(s => {
    const ids = by.get(s.gid) || [];
    if (!ids.length && s !== cur) return;
    if (!vis && s !== cur) return;
    if (s !== cur && !IMG.has(s.gid) && !ids.some(inView)) return;   // 화면 근처 곡만 그림 요청 (요청 수 절약)
    groupImg(s).then(async u => {
      if (!u) return;
      jgEls($('#select'), s.gid).forEach(e => paintImg(e, u));
      if (curGroup() === s) setBg($('#select'), '--bgimg', u), $('#select').classList.add('hasbg');
      if (!THEME.has(s.gid)) {
        const t = await extractTheme(await thumbFor(u, 192)); if (t) THEME.set(s.gid, t);
        $$('.song[data-gid]', $('#select')).filter(e => e.dataset.gid === s.gid).forEach(e => e.style.setProperty('--sh', Math.round(themeOf(s).h)));
        if (curGroup() === s) setTheme(themeOf(s));
      }
    });
  });
  if (cur && IMG.get(cur.gid) === null) { root.classList.remove('hasbg'); }
}

/* ---------- 곡 목록 ---------- */
function refreshGroups(keepGid) {
  const old = keepGid || (SEL.groups[SEL.gi] && SEL.groups[SEL.gi].gid);
  const all = buildGroups();
  SEL.allKeys = [...new Set(all.flatMap(groupKeys))].sort((a, b) => a - b);
  if (S.keyFilter && !SEL.allKeys.includes(S.keyFilter)) S.keyFilter = 0;       // 없는 키 수 필터는 해제
  SEL.groups = sortGroups(S.keyFilter ? all.filter(g => g.charts.some(c => c.keys === S.keyFilter)) : all);
  const i = SEL.groups.findIndex(g => g.gid === old);
  SEL.gi = i >= 0 ? i : clamp(SEL.gi, 0, Math.max(0, SEL.groups.length - 1));
}
const SORTS = [['title', '곡명'], ['artist', '아티스트'], ['level', '난이도'], ['recent', '최근 기록']];
function sortGroups(arr) {
  const key = S.sortBy || 'title', cmp = (a, b) => String(a || '').localeCompare(String(b || ''), 'ko');
  const lv = g => Math.min(...g.charts.map(lvKey)), rec = g => Math.max(0, ...g.charts.map(c => (BEST[c.id] || {}).at || 0));
  arr.sort((a, b) => key === 'artist' ? cmp(a.artist, b.artist) || cmp(a.title, b.title)
    : key === 'level' ? lv(a) - lv(b) || cmp(a.title, b.title)
    : key === 'recent' ? rec(b) - rec(a) || cmp(a.title, b.title) : cmp(a.title, b.title));
  return arr;
}
function setKeyFilter(k) { S.keyFilter = k; SEL.K = k || null; SEL.ci = 0; try { saveS(); } catch (e) {} refreshGroups(); renderSelect(); }
function setSort(k) { S.sortBy = k; try { saveS(); } catch (e) {} refreshGroups(); renderSelect(); }
/* 난이도 정렬: 곡 묶음이 아니라 채보 하나하나를 별점 순으로 한 줄에 나열 */
function levelRows() {
  const out = [];
  SEL.groups.forEach(g => g.charts.forEach(c => { if (!S.keyFilter || c.keys === S.keyFilter) out.push({ g, c }); }));
  return out.sort((a, b) => lvKey(a.c) - lvKey(b.c) || String(a.g.title).localeCompare(String(b.g.title), 'ko') || a.c.keys - b.c.keys);
}
function selectRow(r) { SEL.gi = SEL.groups.indexOf(r.g); SEL.K = r.c.keys; SEL.ci = Math.max(0, diffsOf(r.g, r.c.keys).indexOf(r.c)); SEL.delArm = ''; }
function curGroup() { return SEL.groups[SEL.gi]; }
function groupKeys(g) { return [...new Set(g.charts.map(c => c.keys))].sort((a, b) => a - b); }
const lvKey = c => c.lvSort !== undefined ? c.lvSort : c.level;
const lvTxt = c => c.lvTxt || 'Lv.' + c.level;
function diffsOf(g, K) { return g.charts.filter(c => c.keys === K).sort((a, b) => lvKey(a) - lvKey(b)); }
function curChart() {
  const g = curGroup(); if (!g) return null;
  const ks = groupKeys(g); if (S.keyFilter && ks.includes(S.keyFilter)) SEL.K = S.keyFilter; else if (!ks.includes(SEL.K)) SEL.K = ks.includes(4) ? 4 : ks[0];
  const ds = diffsOf(g, SEL.K); SEL.ci = clamp(SEL.ci, 0, ds.length - 1); return ds[SEL.ci];
}
const gradeOfRate = r => r >= 98 ? 'S' : r >= 90 ? 'A' : r >= 80 ? 'B' : r >= 70 ? 'C' : 'D';
const fmtRate = fmtAcc;
const fmtScore = s => String(Math.round(s)).padStart(6, '0');

function showSelect() {
  show('#result', false); show('#game', false); show('#select');
  refreshGroups(); renderSelect();
}

function buildDetail() {
  const g = curGroup(), ch = curChart();
  const det = h('div', { class: 'detail-pane' });
  if (g && ch) {
    const ks = groupKeys(g), ds = diffsOf(g, SEL.K), b = BEST[ch.id];
    det.append(
      h('div', { class: 'jacket', 'data-jg': g.gid }, h('span', null, g.title.slice(0, 1).toUpperCase()), h('i', { class: 'bpm' }, g.bpm ? 'BPM ' + Math.round(g.bpm) : ''), h('div', { class: 'eq' }, h('s'), h('s'), h('s'), h('s'))),
      h('div', { class: 'meta' }, h('h1', null, g.title), h('p', null, g.artist || '—'), h('p', { class: 'glen' }, getLen(ch) ? '♪ ' + fmtLen(getLen(ch)) : '')),
      h('div', { class: 'ktabs2' }, ks.map(k => h('button', { class: 'kt' + (k === SEL.K ? ' on' : ''), onclick: () => { SEL.K = k; SEL.ci = 0; renderSelect(); } }, k + 'K'))),
      h('div', { class: 'diffs' }, ds.map((d, i) => h('button', { class: 'df' + (i === SEL.ci ? ' on' : ''), onclick: () => { SEL.ci = i; renderSelect(); } }, h('small', null, d.version), h('b', null, lvTxt(d)), h('i', null, (d.notes ? d.notes.length : d.noteCount || 0) + ' notes')))),
      h('div', { class: 'best' + (b ? '' : ' none') },
        b ? [h('div', { class: 'bg', style: { color: GRADE_COL[b.grade] } }, b.grade), h('div', { class: 'bs' }, h('b', null, fmtScore(b.score)), h('span', null, fmtRate(b.rate) + ' · MAX COMBO ' + b.combo + (b.perfect ? ' · PERFECT' : b.full ? ' · FULL COMBO' : '')))]
          : h('span', null, '아직 기록이 없어요')),
      h('div', { class: 'quick' },
        h('button', { class: 'qc', onclick: () => openGP('play', 'option', 'select') }, h('small', null, 'SPEED'), h('b', null, S.speed.toFixed(1))),
        h('button', { class: 'qc', onclick: () => openGP('play', 'option', 'select') }, h('small', null, 'RANDOM'), h('b', null, NAME_RANDOM[S.random])),
        h('button', { class: 'qc', onclick: () => openGP('play', 'option', 'select') }, h('small', null, 'FADER'), h('b', null, NAME_FADER[S.fader])),
        h('button', { class: 'qc', onclick: () => openGP('play', 'sync', 'select') }, h('small', null, 'SYNC'), h('b', null, (S.offset > 0 ? '+' : '') + S.offset))),
      h('button', { class: 'start', onclick: startSelected }, 'START', h('small', null, 'Enter')));
  } else det.append(h('div', { class: 'empty' }, '곡을 불러와 주세요'));
  return det;
}
/* 목록의 한 줄 (선택 표시는 만들 때의 현재 선택 기준) */
function mkLvRow(r) {
  const s = r.g, c = r.c, on = c === curChart(), isUser = !!(s.pid && !s.builtin), bs = (BEST[c.id] || {}).score || 0;
  return h('div', { class: 'song lvrow' + (on ? ' on' : ''), 'data-gid': s.gid, style: { '--sh': Math.round(themeOf(s).h) }, onclick: () => { if (r.c === curChart()) return startSelected(); selectRow(r); selectLight(); } },
    h('div', { class: 'jk', 'data-jg': s.gid }, h('span', null, s.title.slice(0, 1).toUpperCase())),
    h('div', { class: 'si' }, h('b', null, s.title), h('span', null, (s.artist || '—') + ' · ' + c.version),
      h('div', { class: 'kb' }, h('em', null, c.keys + 'K'), h('em', { class: 'lvs' }, lvTxt(c)), bs ? h('u', null, fmtScore(bs)) : null)),
    isUser && on ? h('button', { class: 'del' + (SEL.delArm === s.gid ? ' arm' : ''), title: '곡 세트 삭제', onclick: e => { e.stopPropagation(); deleteGroup(s); } }, SEL.delArm === s.gid ? '삭제?' : '✕') : null);
}
function mkGrpRow(s, i) {
  const on = i === SEL.gi, isUser = !!(s.pid && !s.builtin), ks = groupKeys(s);
  const best = s.charts.reduce((m, c) => Math.max(m, (BEST[c.id] || {}).score || 0), 0);
  return h('div', { class: 'song' + (on ? ' on' : ''), 'data-gid': s.gid, style: { '--sh': Math.round(themeOf(s).h) }, onclick: () => { if (i === SEL.gi) return startSelected(); SEL.gi = i; SEL.ci = 0; SEL.delArm = ''; selectLight(); } },
    h('div', { class: 'jk', 'data-jg': s.gid }, h('span', null, s.title.slice(0, 1).toUpperCase())),
    h('div', { class: 'si' }, h('b', null, s.title), h('span', null, s.artist || '—'),
      h('div', { class: 'kb' }, ks.map(k => h('em', null, k + 'K')), best ? h('u', null, fmtScore(best)) : null)),
    isUser ? h('button', { class: 'del' + (SEL.delArm === s.gid ? ' arm' : ''), title: '삭제', onclick: e => { e.stopPropagation(); deleteGroup(s); } }, SEL.delArm === s.gid ? '삭제?' : '✕') : null);
}

function selectTail(root, g, ch, light) {
  root.classList.toggle('pv', PV.playing);
  root.classList.toggle('hasbg', !!(g && IMG.get(g.gid)));
  if (g && IMG.get(g.gid)) setBg(root, '--bgimg', IMG.get(g.gid));
  if (light) { const u = IMG.get(g.gid); if (u) jgEls(root, g.gid).forEach(e => paintImg(e, u)); onListScroll(); }   // 키를 꾹 누르는 중에는 현재 곡만 바로 칠하고 나머지는 멈춘 뒤 한 번에
  else applyImages();
  if (ch && !getLen(ch)) { const cid = ch.id; (ch.dur ? ch.dur() : ch.load().then(b => b.duration)).then(dur => { setLen(ch, dur); const cur = curChart(); const el = $('.glen'); if (el && cur && cur.id === cid) el.textContent = '♪ ' + fmtLen(dur); }).catch(() => {}); }
  previewFor(g);
}
/* 방향키·클릭으로 선택만 바뀔 때: 목록 전체를 다시 만들지 않고 바뀐 두 줄과 상세 패널만 갱신 (키를 꾹 누를 때 랙 방지). 프레임당 한 번으로 묶음 */
let _selRaf = 0, _thT = 0;
function selectLight() {
  if (_selRaf) return;
  _selRaf = requestAnimationFrame(() => {
    _selRaf = 0;
    const root = $('#select'), list = $('.song-list', root), det0 = $('.detail-pane', root);
    if (!isShown('#select') || !list || !det0 || list._mode !== (S.sortBy === 'level' ? 'lv' : 'grp')) return renderSelect();
    const g = curGroup(), ch = curChart(); if (!g || !ch) return renderSelect();
    const idx = list._mode === 'lv' ? list._rows.findIndex(r => r.c === ch) : SEL.gi;
    if (idx < 0 || !list.children[idx] || !list.children[idx].classList.contains('song')) return renderSelect();
    const swap = i => { const old = list.children[i]; if (!old || !old.classList.contains('song')) return null; const el = list._mode === 'lv' ? mkLvRow(list._rows[i]) : mkGrpRow(SEL.groups[i], i); old.replaceWith(el); return el; };
    const prev = list.querySelector('.song.on'), pi = prev ? [...list.children].indexOf(prev) : -1;
    if (pi >= 0 && pi !== idx) swap(pi);
    const el = swap(idx);
    if (el) el.scrollIntoView({ block: 'nearest' });
    clearTimeout(_thT); _thT = setTimeout(() => { const cg = curGroup(); if (cg && isShown('#select')) setTheme(themeOf(cg)); }, 90);   // 테마색은 키를 멈춘 뒤 한 번만 (전체 스타일 재계산이 무거움)
    det0.replaceWith(buildDetail());
    selectTail(root, g, ch, true);
  });
}

function renderSelect() {
  const root = $('#select'), keep = $('.song-list', root) ? $('.song-list', root).scrollTop : 0, keepX = $('.sortbar', root) ? $('.sortbar', root).scrollLeft : undefined;
  root.innerHTML = '';
  const g = curGroup(), ch = curChart();
  setTheme(themeOf(g));

  /* 상단 바 */
  const top = h('header', { class: 'sel-top' },
    h('div', { class: 'brand', title: '홈으로', onclick: showHome, style: { cursor: 'pointer' } }, h('b', null, 'MAXIA'), h('span', null, 'KEY RHYTHM')),
    h('div', { class: 'top-btns' },
      h('div', { class: 'tgrp' },
        h('button', { class: 'tb', title: '채보 불러오기 (.osz)', onclick: () => $('#file').click() }, h('i', null, '＋'), h('span', { class: 'lb' }, '곡 추가')),
        h('button', { class: 'tb', title: '전체화면 켜기/끄기', onclick: () => { toggleFullscreen(); setTimeout(() => $('#fsBtn') && ($('#fsBtn i').textContent = document.fullscreenElement ? '⤡' : '⛶︎'), 350); }, id: 'fsBtn' }, h('i', null, document.fullscreenElement ? '⤡' : '⛶︎'), h('span', { class: 'lb' }, '전체화면')),
        h('button', { class: 'tb', title: '내 기록', onclick: openRecords }, h('i', null, '★'), h('span', { class: 'lb' }, '내 기록')),
        h('button', { class: 'tb', title: '설정 (F1) — 속도·화면·소리·입력·프리셋', onclick: () => openGP('play', null, 'select') }, h('i', null, '⚙︎'), h('span', { class: 'lb' }, '설정'))),
      accountBtn()));

  /* 곡 리스트 */
  const sortBar = h('div', { class: 'sortbar' }, h('small', null, '정렬'), SORTS.map(([k, n]) => h('button', { class: 'sb' + (S.sortBy === k ? ' on' : ''), onclick: () => setSort(k) }, n)),
    h('small', { class: 'sep' }, '키'), [0, ...(SEL.allKeys || [])].map(k => h('button', { class: 'sb' + ((S.keyFilter || 0) === k ? ' on' : ''), onclick: () => setKeyFilter(k) }, k ? k + 'K' : 'ALL')));
  /* 키 필터 줄: 마우스 휠·드래그로 가로 스크롤, 선택된 키는 보이는 위치로 */
  sortBar.addEventListener('wheel', e => { if (sortBar.scrollWidth > sortBar.clientWidth) { sortBar.scrollLeft += e.deltaY || e.deltaX; e.preventDefault(); } }, { passive: false });
  sortBar.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse') return;
    const x0 = e.clientX, l0 = sortBar.scrollLeft; let moved = false;
    const mv = ev => { if (Math.abs(ev.clientX - x0) > 4) { moved = true; sortBar.classList.add('drag'); } if (moved) sortBar.scrollLeft = l0 - (ev.clientX - x0); };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); sortBar.classList.remove('drag'); if (moved) { const stop = ev => { ev.stopPropagation(); ev.preventDefault(); }; sortBar.addEventListener('click', stop, { capture: true, once: true }); } };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  });
  const list = h('div', { class: 'song-list' });
  if (S.sortBy === 'level') { const rows = levelRows(); list._rows = rows; list._mode = 'lv'; rows.forEach(r => list.append(mkLvRow(r))); }
  else { list._mode = 'grp'; SEL.groups.forEach((s, i) => list.append(mkGrpRow(s, i))); }
  if (!SEL.groups.length) list.append(h('div', { class: 'empty' }, '곡이 없어요'));
  const imp = h('div', { class: 'song add', onclick: () => $('#file').click() }, h('div', { class: 'jk plus' }, h('span', null, '＋')), h('div', { class: 'si' }, h('b', null, '내 .osz 불러오기'), h('span', null, '파일은 이 기기에서만 사용돼요')));
  list.append(imp);

  /* 상세 */
  const det = buildDetail();

  const foot = h('footer', { class: 'sel-foot' }, h('span', null, '↑↓ 곡'), h('span', null, '←→ 난이도'), h('span', null, 'Tab 키 모드'), h('span', null, 'Enter 시작'), h('span', null, 'F1~F7 설정'), h('em', null, '플레이 ' + STATS.plays + '회'));
  root.append(top, h('main', { class: 'sel-main' }, h('div', { class: 'list-wrap' }, sortBar, list), det), foot);
  const nl = $('.song-list', root); nl.scrollTop = keep; nl.addEventListener('scroll', onListScroll, { passive: true });
  const on = $('.song.on', nl); if (on) on.scrollIntoView({ block: 'nearest' });
  { const sb = $('.sortbar', root); if (sb) { if (keepX !== undefined) sb.scrollLeft = keepX; else { const kb = [...sb.querySelectorAll('.sb.on')].pop(); if (kb) sb.scrollLeft = Math.max(0, kb.offsetLeft - sb.clientWidth / 2 + kb.offsetWidth / 2); } } }
  selectTail(root, g, ch);
}

function startSelected() { const ch = curChart(); if (ch) startSong(ch); }

async function deleteGroup(s) {
  if (SEL.delArm !== s.gid) { SEL.delArm = s.gid; renderSelect(); setTimeout(() => { if (SEL.delArm === s.gid) { SEL.delArm = ''; if (isShown('#select')) renderSelect(); } }, 2500); return; }
  SEL.delArm = ''; await dbDel(s.pid);
  userCharts = userCharts.filter(c => c.pid !== s.pid);
  refreshGroups(); renderSelect(); if (typeof mpOnLibraryChanged === 'function') mpOnLibraryChanged(); toast('"' + s.title + '"을(를) 지웠어요');
}

/* ---------- 키보드 (선택 화면) ---------- */
window.addEventListener('keydown', e => {
  if (G || !isShown('#select') || isShown('#gp') || isShown('#opt') || isShown('#rec') || isShown('#ovCal') || isShown('#ovLoad')) return;
  const fi = MAINS.findIndex(x => x.f === e.code);
  if (fi >= 0) { e.preventDefault(); if (!MAINS[fi].off) openGP(MAINS[fi].id, null, 'select'); return; }
  const n = SEL.groups.length; if (!n) return;
  if (S.sortBy === 'level' && (e.code === 'ArrowDown' || e.code === 'ArrowUp')) {
    e.preventDefault(); const lst = $('#select .song-list'), rows = (lst && lst._mode === 'lv' && lst._rows) || levelRows(); if (!rows.length) return; const cc = curChart(), i = rows.findIndex(r => r.c === cc), m = rows.length;
    selectRow(rows[((i < 0 ? 0 : i) + (e.code === 'ArrowDown' ? 1 : -1) + m) % m]); selectLight(); return;
  }
  if (e.code === 'ArrowDown') { e.preventDefault(); SEL.gi = (SEL.gi + 1) % n; SEL.ci = 0; selectLight(); }
  else if (e.code === 'ArrowUp') { e.preventDefault(); SEL.gi = (SEL.gi - 1 + n) % n; SEL.ci = 0; selectLight(); }
  else if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') { e.preventDefault(); const ds = diffsOf(curGroup(), SEL.K); SEL.ci = clamp(SEL.ci + (e.code === 'ArrowRight' ? 1 : -1), 0, ds.length - 1); selectLight(); }
  else if (e.code === 'Tab') { e.preventDefault(); const ks = groupKeys(curGroup()); SEL.K = ks[(ks.indexOf(SEL.K) + 1) % ks.length]; SEL.ci = 0; renderSelect(); }
  else if (e.code === 'Enter') { e.preventDefault(); startSelected(); }
  else if (e.code === 'Escape') { e.preventDefault(); showHome(); }
});

/* ---------- 결과 화면 ---------- */
function onGameFinish(res) {
  const ch = res.chart; let isNew = false;
  const prev = BEST[ch.id];
  STATS.plays++;
  const meta = { key: chartKey(ch), title: ch.title, artist: ch.artist || '', version: ch.version, keys: ch.keys, level: ch.level, lvTxt: lvTxt(ch), at: Date.now() };
  if (!prev || res.score > prev.score) { BEST[ch.id] = Object.assign({ plays: ((prev && prev.plays) || 0) + 1 }, meta, { score: res.score, rate: res.rate, grade: res.grade, combo: res.maxCombo, perfect: res.perfect, full: res.full }); isNew = true; }
  else prev.plays = (prev.plays || 0) + 1;
  saveBest();
  cloudSaveResult(res, isNew);
  renderResult(res, isNew, prev);
}
function onGameExit() { showSelect(); }
function onGPClose() { if (isShown('#select')) renderSelect(); else if (isShown('#home')) renderHome(); }

function renderResult(res, isNew, prev) {
  const ch = res.chart, root = $('#result'), col = GRADE_COL[res.grade];
  const hue = (SEL.groups[SEL.gi] && SEL.groups[SEL.gi].hue) || 330;
  root.style.setProperty('--gc', col);
  root.innerHTML = '';
  const maxC = Math.max(1, ...res.counts);
  const rows = h('div', { class: 'jrows' });
  res.counts.forEach((n, i) => rows.append(h('div', { class: 'jr' }, h('span', { class: 'jl' }, BUCKETS[i]), h('div', { class: 'jb' }, h('i', { style: { width: (n / maxC * 100) + '%', background: BUCKET_COL[i] } })), h('b', null, String(n)))));
  const ring = h('div', { class: 'ring' }, h('div', { class: 'ring-in' }, h('div', { class: 'rg', style: { color: col } }, res.grade), h('div', { class: 'rr', id: 'resRate' }, '0.00%')));
  const badges = h('div', { class: 'badges' },
    res.perfect ? h('span', { class: 'bd gold' }, 'ALL 100%') : res.full ? h('span', { class: 'bd' }, 'FULL COMBO') : null,
    isNew ? h('span', { class: 'bd new' }, 'NEW RECORD') : null);
  root.append(
    h('div', { class: 'res-top' }, h('div', { class: 'brand' }, h('b', null, 'MAXIA'), h('span', null, 'RESULT')), h('div', { class: 'res-sub' }, ch.title + '  ·  ' + ch.version)),
    h('div', { class: 'res-card' },
      h('div', { class: 'res-l' },
        h('div', { class: 'jacket sm', 'data-jg': (SEL.groups[SEL.gi] || {}).gid }, h('span', null, ch.title.slice(0, 1).toUpperCase())),
        h('h2', null, ch.title), h('p', null, (ch.artist || '—')),
        h('div', { class: 'chips' }, h('em', null, ch.keys + 'K'), h('em', null, ch.version), h('em', null, lvTxt(ch))),
        h('div', { class: 'chips s' }, h('em', null, 'SPEED ' + res.speed.toFixed(1)), h('em', null, NAME_RANDOM[res.random]))),
      h('div', { class: 'res-m' }, ring, h('div', { class: 'score' }, h('small', null, 'SCORE'), h('b', { id: 'resScore' }, '000000')), badges,
        h('div', { class: 'combo' }, h('small', null, 'MAX COMBO'), h('b', null, String(res.maxCombo)), h('span', null, '/ ' + res.total)),
        prev && !isNew ? h('div', { class: 'prevb' }, 'BEST ' + fmtScore(prev.score)) : null),
      h('div', { class: 'res-r' }, h('div', { class: 'jh' }, 'JUDGEMENT'), rows, h('div', { class: 'brk' }, h('span', null, 'BREAK'), h('b', null, String(res.brk))))),
    h('div', { class: 'res-btns' },
      h('button', { class: 'btn', onclick: showSelect }, '곡 선택'),
      h('button', { class: 'btn pri', onclick: () => startSong(ch) }, '다시하기')));
  show('#result');
  groupImg(SEL.groups[SEL.gi]).then(u => { if (!u) return; paintImg($('.jacket.sm', root), u); setBg(root, '--rbg', u); root.classList.add('hasbg'); });
  const t0 = performance.now(), dur = 1300, ringEl = $('.ring', root);
  (function step(now) {
    if (!isShown('#result')) return;
    const k = clamp((now - t0) / dur, 0, 1), e = 1 - Math.pow(1 - k, 3);
    ringEl.style.setProperty('--p', (res.rate * e).toFixed(2));
    $('#resRate', root).textContent = fmtRate(res.rate * e); $('#resScore', root).textContent = fmtScore(res.score * e);
    if (k < 1) requestAnimationFrame(step);
  })(t0);
}
window.addEventListener('keydown', e => {
  if (G || !isShown('#result')) return;
  if (e.code === 'Enter') { e.preventDefault(); const r = $('.res-btns .pri'); if (r) r.click(); }
  else if (e.code === 'Escape') { e.preventDefault(); showSelect(); }
});

/* ---------- 시스템 OPTION ---------- */
function openOption() { opt.i = 0; show('#opt'); renderOption(); }
function closeOption() { show('#opt', false); gpCapture = null; }
function renderOption() {
  const root = $('#opt'); root.innerHTML = '';
  const secs = [['display', 'DISPLAY', '화면'], ['sound', 'SOUND', '소리']];
  const body = h('div', { class: 'opt-body', id: 'optc' });
  for (const [id, en, ko] of secs) {
    body.append(h('div', { class: 'opt-sec', id: 'opt-' + id }, h('b', null, en), h('span', null, ko)));
    SYS_ROWS.filter(r => r.sec === id).forEach(r => body.append(makeRow(r, true)));
  }
  const tabs = h('nav', { class: 'opt-tabs' }, secs.map(([id, en]) => h('button', { class: 'ot', onclick: () => { const s = $('#opt-' + id); if (s) s.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, en)));
  root.append(h('div', { class: 'opt-panel' },
    h('header', { class: 'opt-head' }, h('div', { class: 'gp-title' }, h('span', { class: 'gi' }, '☰︎'), 'OPTION'), tabs, h('button', { class: 'gp-exit', onclick: closeOption }, h('kbd', null, 'ESC'), ' EXIT')),
    body,
    h('footer', { class: 'gp-foot' }, h('div', { class: 'hints' }, h('kbd', null, '▲'), h('kbd', null, '▼'), '항목 이동', h('i', null, '|'), h('kbd', null, '◀︎'), h('kbd', null, '▶︎'), '값 변경', h('i', null, '|'), h('kbd', null, 'TAB'), '구역 이동'), h('button', { class: 'gp-ok', onclick: closeOption }, '✓︎ 확인'))));
  const nav = $$('.row[data-nav]', body);
  nav.forEach((el, k) => el.addEventListener('click', () => { opt.i = k; markSel(nav, k); }));
  markSel(nav, opt.i);
}

/* ---------- 채보 불러오기 / 저장 ---------- */
function registerUser(pid, charts) {
  let skipped = 0;
  for (const c of charts) {
    if (c.keys < 4 || c.keys > 8) { skipped++; continue; }
    c.pid = pid; c.id = pid + '|' + c.version + '|' + c.keys;
    userCharts.push(c);
  }
  return skipped;
}
async function importFiles(files) {
  files = Array.from(files || []); if (!files.length) return;
  show('#ovLoad'); $('#ovLoad .box').textContent = '채보를 읽는 중…';
  let added = 0, skipped = 0, firstGid = '';
  const batches = [];
  const loose = files.filter(f => !/\.(osz|zip)$/i.test(f.name));
  files.filter(f => /\.(osz|zip)$/i.test(f.name)).forEach(f => batches.push([f]));
  if (loose.length) batches.push(loose);
  try {
    for (const b of batches) {
      const pid = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      const fls = await Promise.all(b.map(async f => new File([await f.arrayBuffer()], f.name)));   // 사본을 브라우저 저장소(Blob)로 옮겨 두면 원본 파일이 지워져도 안전하고, 자바스크립트 메모리엔 안 남음
      const charts = await parseFiles(fls);
      if (!charts.length) continue;
      skipped += registerUser(pid, charts);
      const mine = userCharts.filter(c => c.pid === pid); if (!mine.length) continue;
      added += mine.length; if (!firstGid) firstGid = pid + '|' + mine[0].title;
      if (!(await dbPut({ id: pid, files: fls.map(f => ({ name: f.name, blob: f })) }))) await dbPut({ id: pid, files: await Promise.all(fls.map(async f => ({ name: f.name, buf: await f.arrayBuffer() }))) });
    }
  } catch (e) { toast('불러오기에 실패했어요: ' + (e && e.message ? e.message : e)); }
  show('#ovLoad', false); $('#ovLoad .box').textContent = '불러오는 중…';
  if (added) { if (typeof cloudApplyRecords === 'function') cloudApplyRecords(); refreshGroups(firstGid); SEL.ci = 0; SEL.K = null; renderSelect(); if (isShown('#home')) renderHome(); if (typeof mpOnLibraryChanged === 'function') mpOnLibraryChanged(); toast(added + '개 채보를 불러왔어요' + (skipped ? ' (4~8키 외 ' + skipped + '개 제외)' : '')); }
  else toast('쓸 수 있는 채보를 찾지 못했어요 (.osz 또는 mania .osu + 음원)');
}
async function loadUserCharts() {
  const ids = await dbKeys();
  for (const id of ids) {          // 한 곡 세트씩 읽고 바로 처리 (전부를 한꺼번에 메모리에 올리지 않음)
    try {
      let r = await dbGet(id); if (!r) continue;
      const legacy = (r.files || []).some(x => x.buf) || !!r.buf;
      const files = (r.files || (r.buf ? [{ name: r.name, buf: r.buf }] : [])).map(x => x.blob ? (x.blob instanceof File ? x.blob : new File([x.blob], x.name)) : new File([x.buf], x.name));
      const charts = await parseFiles(files);
      registerUser(r.id, charts);
      if (legacy) dbPut({ id: r.id, files: files.map(f => ({ name: f.name, blob: f })) });   // 예전 방식(ArrayBuffer)으로 저장된 건 Blob으로 바꿔 저장 → 다음부터 램을 안 씀
      r = null;
    } catch (e) { /* 깨진 항목은 건너뜀 */ }
  }
  if (typeof cloudApplyRecords === 'function') cloudApplyRecords();
  if (isShown('#select')) { refreshGroups(); renderSelect(); }
}

/* ---------- 계정 / 내 기록 ---------- */
function accountBtn() {
  if (!CLOUD.on) return null;
  if (!CLOUD.user) return h('button', { class: 'tb login', onclick: cloudLogin }, h('i', null, 'G'), h('span', { class: 'lb' }, 'Google 로그인'));
  const nm = CLOUD.user.displayName || CLOUD.user.email || '내 계정';
  return h('button', { class: 'tb login on', title: '로그아웃', onclick: cloudLogout }, h('i', null, nm.slice(0, 1).toUpperCase()), h('span', { class: 'lb' }, nm.length > 10 ? nm.slice(0, 10) + '…' : nm));
}
function onAuthChanged() {
  if (typeof mpAuthChanged === 'function') mpAuthChanged();
  if (isShown('#home')) renderHome();
  if (isShown('#select')) renderSelect();
  if (isShown('#rec')) renderRecords();
}
function openRecords() { show('#rec'); renderRecords(); }
function closeRecords() { show('#rec', false); }
function recordList() {
  const src = CLOUD.user ? Object.values(CLOUD.records) : Object.values(BEST);
  return src.filter(r => r && r.title).sort((a, b) => (b.at || 0) - (a.at || 0));
}
function fmtDate(t) { if (!t) return ''; const d = new Date(t); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
function renderRecords() {
  const root = $('#rec'); root.innerHTML = '';
  const list = recordList(), plays = list.reduce((s, r) => s + (r.plays || 1), 0), avg = list.length ? list.reduce((s, r) => s + (r.rate || 0), 0) / list.length : 0;
  const sCount = list.filter(r => r.grade === 'S').length, ap = list.filter(r => r.perfect).length;
  const who = CLOUD.user ? (CLOUD.user.displayName || CLOUD.user.email) : null;
  const stat = (k, v, ic, cls) => h('div', { class: 'rs' + (cls ? ' ' + cls : '') }, h('i', null, ic), h('b', null, v), h('small', null, k));
  const rows = h('div', { class: 'rlist' });
  list.forEach(r => {
    const col = GRADE_COL[r.grade] || '#fff', rate = clamp(r.rate || 0, 0, 100);
    const lv = r.lvTxt || (r.level ? 'Lv.' + r.level : '');
    rows.append(h('div', { class: 'rrow', style: '--gc:' + col },
      h('div', { class: 'rg2' }, r.grade || '-'),
      h('div', { class: 'rt' }, h('b', null, r.title),
        h('div', { class: 'rch' }, h('em', null, (r.keys || '?') + 'K'), r.version ? h('em', { class: 'v' }, r.version) : null, lv ? h('em', { class: 'lv' }, lv) : null,
          r.perfect ? h('em', { class: 'ap' }, 'ALL 100%') : r.full ? h('em', { class: 'fc' }, 'FULL COMBO') : null)),
      h('div', { class: 'rn' }, h('b', null, fmtScore(r.score || 0)),
        h('div', { class: 'rbar' }, h('i', { style: 'width:' + rate + '%' })),
        h('span', null, fmtRate(r.rate || 0) + ' · COMBO ' + (r.combo || 0))),
      h('div', { class: 'rp' }, h('b', null, (r.plays || 1) + '회'), h('small', null, fmtDate(r.at)))));
  });
  if (!list.length) rows.append(h('div', { class: 'empty' }, '아직 기록이 없어요. 곡을 플레이해 보세요!'));
  const banner = CLOUD.on
    ? (CLOUD.user ? h('div', { class: 'rbn ok' }, h('i', null, '☁︎'), h('span', null, h('b', null, who), ' 계정에 동기화 중 · 다른 기기에서도 같은 기록이 보여요'), h('button', { class: 'btn', onclick: cloudLogout }, '로그아웃'))
      : h('div', { class: 'rbn' }, h('i', null, '☁︎'), h('span', null, '지금은 이 기기에만 저장돼요. 로그인하면 기기를 바꿔도 기록이 이어져요.'), h('button', { class: 'btn pri', onclick: cloudLogin }, 'Google 로그인')))
    : h('div', { class: 'rbn' }, h('i', null, '▣'), h('span', null, '이 기기에만 저장되는 기록이에요.'));
  root.append(h('div', { class: 'opt-panel rec-panel' },
    h('header', { class: 'opt-head' }, h('div', { class: 'gp-title' }, h('span', { class: 'gi' }, '★'), '내 기록'), h('div', { style: { flex: 1 } }), h('button', { class: 'gp-exit', onclick: closeRecords }, h('kbd', null, 'ESC'), ' EXIT')),
    h('div', { class: 'opt-body' }, banner,
      h('div', { class: 'rstats' }, stat('플레이한 곡', String(list.length), '♪'), stat('총 플레이', String(plays), '▶︎'), stat('평균 정확도', fmtRate(avg), '◎'), stat('S 랭크', String(sCount), '★', 'gold'), stat('ALL 100%', String(ap), '✦', 'pink')),
      rows)));
}
window.addEventListener('keydown', e => { if (!G && isShown('#rec') && e.code === 'Escape') { e.preventDefault(); closeRecords(); } });
