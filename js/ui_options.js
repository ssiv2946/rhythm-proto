'use strict';
/* ===== 설정 화면: OPTION(시스템) + 게임플레이 설정(F1~F7) + 실시간 미리보기 ===== */

/* ---------- 공통 ---------- */
let gpCapture = null;                     // 키 입력 대기 콜백
const gp = { main: 'play', sub: 'option', i: 0, from: 'select', q: '' };
const opt = { sec: 'display', i: 0 };
const NAME_RANDOM = { none: 'NONE', random: 'RAN', mirror: 'MR', srandom: 'S-RAN' };
const NAME_EL = { off: 'OFF', text: 'TEXT', bar: 'TIMING BAR', both: 'TEXT + BAR' };
const NAME_TRK = { off: 'OFF', out: 'OUTSIDE', 'in-all': 'INSIDE: ALL', 'in-judge': 'INSIDE: JUDGE', 'in-acc': 'ACCURACY', both: 'INSIDE + OUT' };
const NAME_FADER = { none: 'NONE', in: 'FADE IN', out: 'FADE OUT' };

function toggleFullscreen() {
  try {
    if (document.fullscreenElement) document.exitFullscreen();
    else { const r = document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen; if (r) r.call(document.documentElement); else toast('이 브라우저는 전체화면을 지원하지 않아요'); }
  } catch (e) { toast('전체화면을 켤 수 없어요'); }
}

function enterFullscreen() {
  try { const el = document.documentElement, r = el.requestFullscreen || el.webkitRequestFullscreen;
    if (r && !document.fullscreenElement && !document.webkitFullscreenElement) { const p = r.call(el); if (p && p.catch) p.catch(() => {}); } } catch (_) {}
}

function changed(def) {
  saveS(); applyVolumes(); if (def && def.after) def.after(); refreshInfo();
}
function markSel(rows, i) { rows.forEach((r, k) => r.classList.toggle('sel', k === i)); }
function navigate(e, box, st) {
  const rows = $$('.row[data-nav]', box); if (!rows.length) return false;
  if (e.code === 'ArrowDown' || e.code === 'ArrowUp') { st.i = clamp(st.i + (e.code === 'ArrowDown' ? 1 : -1), 0, rows.length - 1); markSel(rows, st.i); rows[st.i].scrollIntoView({ block: 'nearest' }); return true; }
  const r = rows[st.i];
  if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && r && r._step) { r._step(e.code === 'ArrowRight' ? 1 : -1, e.shiftKey); if (r.refreshDetail) r.refreshDetail(); return true; }
  if (e.code === 'Enter' && r) { if (r._enter) r._enter(); else if (r._step) r._step(1, false); return true; }
  return false;
}

/* ---------- 컨트롤 부품 ---------- */
function ctrlSlider(def, row) {
  const out = h('span', { class: 'val' }), inp = h('input', { type: 'range', min: def.min, max: def.max, step: def.step });
  const fmt = def.fmt || (v => String(v));
  const upd = () => { out.textContent = fmt(+S[def.key]); inp.value = S[def.key]; inp.style.setProperty('--p', ((S[def.key] - def.min) / (def.max - def.min) * 100) + '%'); };
  const set = v => { v = clamp(Math.round(v / def.step) * def.step, def.min, def.max); S[def.key] = Math.round(v * 1000) / 1000; upd(); changed(def); };
  inp.oninput = () => set(+inp.value);
  row._step = (dir, big) => set(+S[def.key] + dir * def.step * (big ? 10 : 1));
  upd();
  return h('div', { class: 'ctl slider' }, h('button', { class: 'arr', onclick: () => set(+S[def.key] - def.step) }, '◀︎'), inp, h('button', { class: 'arr', onclick: () => set(+S[def.key] + def.step) }, '▶︎'), out);
}
function ctrlSeg(def, row) {
  const box = h('div', { class: 'ctl seg' });
  const draw = () => { box.innerHTML = ''; for (const o of def.opts) box.append(h('button', { class: 'sg' + (S[def.key] === o[0] ? ' on' : ''), onclick: () => { S[def.key] = o[0]; draw(); changed(def); } }, o[1])); };
  row._step = dir => { const i = def.opts.findIndex(o => o[0] === S[def.key]); S[def.key] = def.opts[(i + dir + def.opts.length) % def.opts.length][0]; draw(); changed(def); };
  draw(); return box;
}
function ctrlCycle(def, row) {
  const lab = h('span', { class: 'cv' });
  const upd = () => { const o = def.opts.find(o => o[0] === S[def.key]) || def.opts[0]; lab.textContent = o[1]; };
  const step = dir => { const i = Math.max(0, def.opts.findIndex(o => o[0] === S[def.key])); S[def.key] = def.opts[(i + dir + def.opts.length) % def.opts.length][0]; upd(); changed(def); if (row.refreshDetail) row.refreshDetail(); };
  row._step = step; upd();
  return h('div', { class: 'ctl cyc' }, h('button', { class: 'arr', onclick: () => step(-1) }, '◀︎'), lab, h('button', { class: 'arr', onclick: () => step(1) }, '▶︎'));
}
function ctrlGrid(def, row) {
  const box = h('div', { class: 'ctl grid' });
  const draw = () => { box.innerHTML = ''; for (const o of def.opts) {
    const on = o[3] !== 0;
    box.append(h('button', { class: 'cell' + (S[def.key] === o[0] ? ' on' : '') + (on ? '' : ' off'), title: on ? o[2] : '프로토타입에서는 아직 지원하지 않아요',
      onclick: () => { if (!on) return toast('이 옵션은 아직 준비 중이에요'); S[def.key] = o[0]; draw(); changed(def); } }, h('b', null, o[1]), h('small', null, o[2])));
  } };
  row._step = dir => { const en = def.opts.filter(o => o[3] !== 0); const i = en.findIndex(o => o[0] === S[def.key]); S[def.key] = en[(i + dir + en.length) % en.length][0]; draw(); changed(def); };
  draw(); return box;
}
function ctrlFader(def, row) {
  const wrap = h('div', { class: 'ctl faderbox' });
  const draw = () => {
    wrap.innerHTML = '';
    const seg = h('div', { class: 'seg' });
    for (const o of [['none', '사용 안 함'], ['in', '페이드 인'], ['out', '페이드 아웃']]) seg.append(h('button', { class: 'sg' + (S.fader === o[0] ? ' on' : ''), onclick: () => { S.fader = o[0]; draw(); changed(def); } }, o[1]));
    wrap.append(seg);
    const sl = (key, label, sub) => {
      const out = h('span', { class: 'val' }), inp = h('input', { type: 'range', min: 0, max: 100, step: 1 }); inp.value = S[key]; out.textContent = S[key] + '%';
      inp.style.setProperty('--p', S[key] + '%');
      inp.oninput = () => { S[key] = +inp.value; out.textContent = S[key] + '%'; inp.style.setProperty('--p', S[key] + '%'); changed(def); };
      return h('div', { class: 'sub-sl' + (S.fader === 'none' ? ' dis' : '') }, h('div', { class: 'l' }, h('b', null, label), h('small', null, sub)), inp, out);
    };
    wrap.append(sl('faderLen', 'LENGTH', '가리는 높이'), sl('faderFeather', 'FEATHER', '경계 부드러움'));
  };
  row._step = dir => { const o = ['none', 'in', 'out']; S.fader = o[(o.indexOf(S.fader) + dir + 3) % 3]; draw(); changed(def); };
  draw(); return wrap;
}
/* 스킨 선택: 작은 미리보기 칸 그리드 (오른쪽 미리보기 화면에 바로 반영) */
function ctrlSkin(def, row) {
  const list = def.kind === 'gear' ? GEAR_SKINS : NOTE_SKINS, box = h('div', { class: 'ctl skins' });
  const draw = () => { box.innerHTML = ''; for (const sk of list) {
    const on = S[def.key] === sk.id;
    box.append(h('button', { class: 'skin' + (on ? ' on' : ''), title: sk.name, onclick: () => { S[def.key] = sk.id; draw(); changed(def); } }, skinThumb(def.kind, sk, 64), h('small', null, sk.name)));
  } };
  row._step = dir => { const i = Math.max(0, list.findIndex(x => x.id === S[def.key])); S[def.key] = list[(i + dir + list.length) % list.length].id; draw(); changed(def); };
  draw(); return box;
}
function ctrlButton(label, fn) { return h('div', { class: 'ctl' }, h('button', { class: 'btn pri', onclick: fn }, label)); }

/* 판정표 (고정): 판정 % → 허용 오차(ms) */
function ctrlJTable() {
  const edges = [[42, '100%', '#ffc400'], [66, '90%', '#ffb81c'], [90, '80%', '#ffaa2a'], [114, '70%', '#fd9b30'], [138, '60%', '#fb8a4a'], [150, '50%', '#f9775f'], [162, '40%', '#f76477'], [174, '30%', '#f4528c'], [186, '20%', '#f23f9b'], [198, '10%', '#ef3aa6'], [220, '1%', '#e0289a'], [null, 'BREAK', '#c00018']];
  const box = h('div', { class: 'ctl jtable' });
  box.append(h('div', { class: 'jt head' }, h('span', null, '판정'), h('span', null, '허용 오차')));
  for (const [ms, lab, col] of edges)
    box.append(h('div', { class: 'jt', style: { background: col } }, h('b', null, lab === 'BREAK' ? 'BREAK' : 'MAX ' + lab), h('span', null, ms == null ? 'EARLY −237 ms 이전은 무시 / LATE +220 ms 이후' : '±' + ms + ' ms')));
  return box;
}

/* ---------- 행 정의 ---------- */
const ROWS = [
  // PLAY / PLAY OPTION
  { id: 'speed', main: 'play', sub: 'option', t: '노트 속도', d: '노트가 내려오는 속도(배속)를 조절합니다. DJMAX와 같은 배속 기준입니다.\n←→ 0.1씩 · Shift+←→ 1.0씩 · 게임 중 1/2 키로 0.1씩', type: 'slider', key: 'speed', min: 1, max: 10, step: 0.1, fmt: v => v.toFixed(1) },
  { id: 'random', main: 'play', sub: 'option', t: '랜덤', d: '레인 배치를 섞습니다. (일부는 준비 중)', type: 'grid', key: 'random',
    opts: [['none', 'NONE', '사용 안 함'], ['random', 'RAN', 'RANDOM'], ['mirror', 'MR', 'MIRROR'], ['srandom', 'S-RAN', 'SUPER-RANDOM'], ['_a', 'F-RAN', 'FLIP-RANDOM', 0], ['_b', 'AR-RAN', 'ANTI-ROLL', 0], ['_c', 'MF-RAN', 'MIRROR-FLIP', 0], ['_d', 'P-RAN', 'P-RANDOM', 0]] },
  { id: 'fader', main: 'play', sub: 'option', t: '페이더', d: '노트가 보이는 구간을 가립니다.\n↑↓ 조절 항목 · ←→ 세부 조절', type: 'fader' },
  { id: 'quickRestart', main: 'play', sub: 'option', t: 'QUICK RESTART', d: '지정한 기능키로 곡을 빠르게 재시작합니다. (기본 F5)', type: 'seg', key: 'quickRestart', opts: [[false, '끄기'], [true, '켜기']] },
  // PLAY / JUDGEMENT
  { id: 'judgeLine', main: 'play', sub: 'judge', t: '판정선', d: 'NEW: 하단 여백 있음\nOLD: 하단 여백 없음', type: 'seg', key: 'judgeLine', opts: [['new', 'NEW'], ['old', 'OLD']] },
  { id: 'elMode', main: 'play', sub: 'judge', t: 'EARLY/LATE 표시', d: 'EARLY/LATE를 문자나 막대로 표시합니다.', type: 'seg', key: 'elMode', opts: [['off', '끄기'], ['text', '문자'], ['bar', '막대'], ['both', '문자 + 막대']] },
  { id: 'elThresh', main: 'play', sub: 'judge', t: 'EARLY/LATE 표시 기준', d: '표시 기준만 조절하며 실제 판정 범위는 유지합니다.\n←→ 세부 조절 · Shift+←→ 10배 조절', type: 'slider', key: 'elThresh', min: 0, max: 80, step: 1, fmt: v => v + ' ms' },
  { id: 'tracker', main: 'play', sub: 'judge', t: '판정 트래커', d: '실시간 판정·정확도의 표시 위치를 선택합니다.', type: 'seg', key: 'tracker', opts: [['off', '끄기'], ['out', '패널 밖'], ['in-all', '패널 안: 모두'], ['in-judge', '패널 안: 판정'], ['in-acc', '패널 안: 정확도'], ['both', '패널 안 + 밖']] },
  { id: 'jtable', main: 'play', sub: 'judge', t: '판정표', d: '고정된 판정 범위입니다. (±42ms 100% … ±220ms 1%, 그 밖은 BREAK)', type: 'jtable', tall: true, nonav: true },
  // PLAY / SYNC
  { id: 'offset', main: 'play', sub: 'sync', t: '싱크', d: '소리와 노트의 어긋남을 맞춥니다. 값이 클수록 노트가 늦게 도착해요.\n←→ 1ms · Shift+←→ 10ms', type: 'slider', key: 'offset', min: -300, max: 300, step: 1, fmt: v => (v > 0 ? '+' : '') + v + ' ms' },
  { id: 'calib', main: 'play', sub: 'sync', t: '싱크 자동 보정', d: '소리에 맞춰 12번 탭하면 싱크 값을 추천해 줍니다.', type: 'button', label: '보정 시작', fn: () => runCalib(() => { if (isShown('#gp')) renderContent(); }) },
  // VISUAL
  { id: 'layout', main: 'visual', sub: 'screen', t: '플레이 화면 스타일', d: 'DJMAX: 좁고 높은 패널\nEZ2ON: 중간 폭 패널\nWIDE: 화면 폭에 맞춰 넓게', type: 'seg', key: 'layout', opts: [['djmax', 'DJMAX'], ['ez2on', 'EZ2ON'], ['wide', 'WIDE']] },
  { id: 'padMode', main: 'visual', sub: 'screen', t: '패드(터치) 모드', d: '태블릿 터치 플레이용입니다. 켜면 DJMAX 화면·판정선 68%·레인 폭 120%로 맞추고, 메뉴 버튼을 키우고, 일시정지 버튼을 길게 눌러야 동작하게 하며, 플레이 중 화면 꺼짐을 막습니다. 켤 때 전체화면도 요청해요.', type: 'seg', key: 'padMode', opts: [[false, '끔'], [true, '켬']],
    after: () => { document.body.classList.toggle('padmode', !!S.padMode); resize();
      if (S.padMode) { S.layout = 'djmax'; S.judgePos = 68; S.laneScale = 120; saveS(); toast('패드 모드: DJMAX 화면 · 판정선 68% · 레인 120%로 맞췄어요'); const r = document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen; if (r && !document.fullscreenElement) try { r.call(document.documentElement); } catch (_) {} }
      renderContent(); } },
  { id: 'touchSlide', main: 'visual', sub: 'screen', t: '터치 입력 방식', d: '고정: 처음 누른 레인만 눌립니다.\n슬라이드: 손가락이 있는 레인이 눌립니다 — 옆 레인으로 넘어가면 이전 레인은 떼고 새 레인을 새로 누른 것으로 처리해요.  판정 규칙은 두 방식 모두 같아요.', type: 'seg', key: 'touchSlide', opts: [[false, '고정'], [true, '슬라이드']] },
  { id: 'touchGuide', main: 'visual', sub: 'screen', t: '터치 가이드 (패드 가로)', d: '패드 모드 + 가로 화면에서는 화면 전체가 레인 수만큼 나뉘어 터치 영역이 됩니다 (4키: 22% | 50% | 78% 경계).\nRING: 영역마다 손가락 위치 원 · ZONE: 구분선 + 눌린 영역 전체 점등 · OFF: 가이드 없음', type: 'seg', key: 'touchGuide', opts: [['ring', 'RING'], ['zone', 'ZONE'], ['off', 'OFF']] },
  { id: 'laneScale', main: 'visual', sub: 'screen', t: '레인 폭', d: '레인 하나의 폭 배율입니다. 손가락이 두 레인에 걸치면 키워 보세요.\n←→ 1%씩 · Shift+←→ 10%씩', type: 'slider', key: 'laneScale', min: 70, max: 160, step: 1, fmt: v => v + '%' },
  { id: 'judgePos', main: 'visual', sub: 'screen', t: '판정선 위치', d: '화면 위에서 아래로의 위치(%)입니다. 맨 왼쪽(AUTO)은 화면 스타일에 맞춘 기본 위치예요. (DJMAX는 위쪽, 아래에 키 패드 영역)\n←→ 1%씩 · Shift+←→ 10%씩', type: 'slider', key: 'judgePos', min: 39, max: 97, step: 1, fmt: v => v < 40 ? 'AUTO' : v + '%' },
  { id: 'panelAlign', main: 'visual', sub: 'screen', t: '패널 정렬', d: '플레이 패널의 위치입니다.', type: 'seg', key: 'panelAlign', opts: [['center', 'CENTER'], ['left', 'LEFT'], ['right', 'RIGHT']] },
  { id: 'bgBright', main: 'visual', sub: 'screen', t: '배경 밝기 (BGA)', d: '배경 연출의 밝기입니다. 플레이 중 F3/F4로도 조절해요.', type: 'slider', key: 'bgBright', min: 0, max: 100, step: 5, fmt: v => v + '%' },
  { id: 'fullscreen', main: 'visual', sub: 'screen', t: '전체 화면', d: '브라우저 전체화면을 켜고 끕니다.', type: 'button', label: '전체화면 전환', fn: toggleFullscreen },
  { id: 'mpRank', main: 'multi', sub: 'view', t: '실시간 순위표', d: '플레이 중 화면 구석에 모두의 점수 순위를 보여줍니다.', type: 'seg', key: 'mpRank', opts: [[true, '켬'], [false, '끔']] },
  { id: 'mpRankPos', main: 'multi', sub: 'view', t: '순위표 위치', d: '자동: 내 레인판 위치에 맞춰 양옆 빈 공간에 알아서 배치해요. 직접 고르면 그쪽을 먼저 써요(공간이 모자라면 반대쪽).', type: 'seg', key: 'mpRankPos', opts: [['auto', '자동'], ['left', 'LEFT'], ['right', 'RIGHT']] },
  { id: 'mpRankScale', main: 'multi', sub: 'view', t: '순위표 크기', d: '순위표 글자와 칸의 크기입니다.', type: 'slider', key: 'mpRankScale', min: 70, max: 150, step: 10, fmt: v => v + '%' },
  { id: 'mpOpp', main: 'multi', sub: 'panel', t: '상대 패널', d: '상대의 레인판을 내 레인판 옆 빈 공간에 보여줍니다. 자동: 화면이 넓을 때만 켜져요(폰 세로에서는 꺼짐).', type: 'seg', key: 'mpOpp', opts: [['auto', '자동'], ['on', '항상'], ['off', '끔']] },
  { id: 'mpOppPos', main: 'multi', sub: 'panel', t: '상대 패널 위치', d: '자동: 순위표 반대쪽 빈 공간에 놓고, 한쪽만 넓으면 순위표 아래에 이어 붙여요. 둘 다 좁으면 작은 패널로 바뀌어요.', type: 'seg', key: 'mpOppPos', opts: [['auto', '자동'], ['left', 'LEFT'], ['right', 'RIGHT']] },
  { id: 'mpOppScale', main: 'multi', sub: 'panel', t: '상대 패널 크기', d: '상대 레인판 한 개의 최대 크기입니다. 공간에 맞춰 자동으로 줄어들기도 해요.', type: 'slider', key: 'mpOppScale', min: 60, max: 160, step: 10, fmt: v => v + '%' },
  { id: 'mpOppAlpha', main: 'multi', sub: 'panel', t: '상대 패널 투명도', d: '낮출수록 배경이 비쳐 보여 내 노트에 덜 방해돼요.', type: 'slider', key: 'mpOppAlpha', min: 30, max: 100, step: 5, fmt: v => v + '%' },
  { id: 'mpOppSync', main: 'multi', sub: 'panel', t: '상대 패널 시점', d: '판정에 맞춤: 상대 노트가 상대 판정이 도착하는 만큼 늦게 내려와서, 노트가 판정선에 닿는 순간 판정이 터져요(입력과 판정이 어긋나 보이지 않음). 내 시간과 동일: 내 화면과 같은 시점이지만 판정이 노트를 지난 뒤에 늦게 표시돼요.', type: 'seg', key: 'mpOppSync', opts: [[true, '판정에 맞춤'], [false, '내 시간과 동일']] },
  { id: 'mpOppNotes', main: 'multi', sub: 'panel', t: '상대 노트 표시', d: '노트까지: 상대 차트의 노트가 내려오고 친 노트는 판정 색으로 터져요. 판정만: 점수·콤보·판정 글자만 보여요.', type: 'seg', key: 'mpOppNotes', opts: [[true, '노트까지'], [false, '판정만']] },
  { id: 'mpRtc', main: 'multi', sub: 'net', t: '직접 연결 (WebRTC)', d: '점수·판정을 친구 기기와 바로 주고받아 더 빠르고 서버 사용량도 줄어요. 학교 같은 막힌 네트워크에서는 자동으로 서버 경유로 돌아가요. 끄면 항상 서버만 써요.', type: 'seg', key: 'mpRtc', opts: [[true, '켬 (권장)'], [false, '끔']] },
  { id: 'autoFsGp', main: 'visual', sub: 'screen', t: '게임 시작 시 자동 전체화면', d: '곡을 시작하거나 SINGLE을 누를 때 자동으로 전체화면으로 들어갑니다. 끄면 직접 전환할 때만 바뀌어요.', type: 'seg', key: 'autoFs', opts: [[false, '끔'], [true, '켬']] },
  { id: 'gearSkin', main: 'visual', sub: 'skin', t: '기어 스킨', d: '레인판 틀(기둥·네온 줄·키 패드·판정선) 모양입니다. DJMAX 화면 스타일에서 가장 크게 바뀌어요.\n←→ 이전/다음 스킨', type: 'skinpick', kind: 'gear', key: 'gearSkin', tall: true },
  { id: 'noteSkin', main: 'visual', sub: 'skin', t: '노트 스킨', d: '노트 모양과 색입니다. 레인 색상(흰/파랑) 배치는 그대로 따라가요.\n←→ 이전/다음 스킨', type: 'skinpick', kind: 'note', key: 'noteSkin', tall: true },
  { id: 'panelOpacity', main: 'visual', sub: 'panel', t: '패널 투명도', d: '레인 배경의 투명도입니다. 노트는 그대로 보여요.', type: 'slider', key: 'panelOpacity', min: 0, max: 100, step: 5, fmt: v => v + '%' },
  { id: 'indicators', main: 'visual', sub: 'indicator', t: '인디케이터 위치', d: '켜져 있는 콤보·판정·EARLY/LATE·트래커의 높이 조절 (화면 아래에서부터, 1080 기준)', type: 'indicators', tall: true, nonav: true },
  { id: 'comboAnim', main: 'visual', sub: 'indicator', t: '콤보 애니메이션', d: 'NEW: 차분하게 · OLD: 역동적으로', type: 'seg', key: 'comboAnim', opts: [['new', 'NEW'], ['old', 'OLD']] },
  { id: 'judgeAnim', main: 'visual', sub: 'indicator', t: '판정 애니메이션', d: 'NEW: 차분하게 · OLD: 즉시 표시', type: 'seg', key: 'judgeAnim', opts: [['new', 'NEW'], ['old', 'OLD']] },
  { id: 'lane', main: 'visual', sub: 'lane', t: '레인 색상', d: '레인별 색상 설정 (키 모드별로 저장)', type: 'lane', tall: true, nonav: true },
  // SOUND
  { id: 'bgmVol', main: 'sound', sub: 'volume', t: '음악 볼륨', d: '곡의 볼륨입니다.', type: 'slider', key: 'bgmVol', min: 0, max: 100, step: 5, fmt: v => v + '%' },
  { id: 'hitSound', main: 'sound', sub: 'volume', t: '타격음', d: '노트를 칠 때 나는 소리입니다.', type: 'seg', key: 'hitSound', opts: [[false, '끄기'], [true, '켜기']] },
  { id: 'hitVol', main: 'sound', sub: 'volume', t: '타격음 볼륨', d: '타격음의 크기입니다.', type: 'slider', key: 'hitVol', min: 0, max: 100, step: 5, fmt: v => v + '%' },
  // INPUT
  { id: 'fkeys', main: 'input', sub: 'fn', t: '기능키', d: '변경할 항목을 선택한 뒤 키를 눌러주세요.', type: 'fkeys', tall: true, nonav: true },
  { id: 'inputDelay', main: 'input', sub: 'delay', t: '입력 지연 보정', d: '입력이 기기에서 늦게 들어올 때 보정합니다. 값이 클수록 입력을 더 일찍 친 것으로 봐요.', type: 'slider', key: 'inputDelay', min: -100, max: 100, step: 1, fmt: v => (v > 0 ? '+' : '') + v + ' ms' },
  // PRESET
  { id: 'slots', main: 'preset', sub: 'slots', t: '프리셋 슬롯', d: '슬롯 1~10에 플레이 설정을 저장하고 불러옵니다. 설정을 바꾸면 현재 슬롯에 자동 저장돼요.', type: 'slots', tall: true, nonav: true }
];
for (const k of [4, 5, 6, 7, 8]) ROWS.push({ id: 'keys' + k, main: 'input', sub: 'k' + k, t: k + 'KEYS 배치', d: '변경할 항목을 선택한 뒤 키나 버튼을 눌러주세요.', type: 'keys', K: k, tall: true, nonav: true });

/* OPTION(시스템) 행 */
const SYS_ROWS = [
  { id: 'gfx', sec: 'display', t: '그래픽 품질', en: 'GRAPHIC QUALITY', d: '그래픽 효과와 화질을 조절합니다.', type: 'seg', key: 'gfx', opts: [['low', '낮음'], ['normal', '보통']], detail: v => v === 'low' ? '빛 번짐 등 효과를 줄여 성능을 우선합니다.' : '이펙트와 성능의 균형을 맞춘 기본 설정입니다.', cur: v => v === 'low' ? '낮음' : '보통' },
  { id: 'screenMode', sec: 'display', t: '화면 모드', en: 'SCREEN MODE', type: 'screenmode' },
  { id: 'renderScale', sec: 'display', t: '해상도', en: 'RESOLUTION', d: '렌더링 해상도입니다. 낮추면 느린 기기에서 부드러워져요.', type: 'cycle', key: 'renderScale', opts: [[100, '100% (기기 해상도)'], [75, '75%'], [50, '50%']], after: () => resize() },
  { id: 'fpsLimit', sec: 'display', t: '프레임 레이트 제한', en: 'FRAME RATE LIMIT', d: '게임 화면의 최대 프레임입니다. (판정은 프레임과 무관하게 정확한 시간으로 계산돼요)', type: 'cycle', key: 'fpsLimit', opts: [[0, '제한 없음'], [60, '60 FPS'], [120, '120 FPS'], [144, '144 FPS'], [240, '240 FPS']] },
  { id: 'autoFs', sec: 'display', t: '게임 시작 시 전체화면', en: 'AUTO FULLSCREEN', type: 'seg', key: 'autoFs', opts: [[false, '끔'], [true, '켬']] },
  { id: 'showFps', sec: 'display', t: 'FPS 표시', en: 'SHOW FPS', type: 'seg', key: 'showFps', opts: [[false, '끔'], [true, '켬']] },
  { id: 'lowLatency', sec: 'display', t: '저지연 모드', en: 'LOW LATENCY MODE', d: '입력 이벤트가 실제로 일어난 시각으로 판정해 입력 지연을 줄입니다.', type: 'seg', key: 'lowLatency', opts: [[false, '끔'], [true, '켬']] },
  { id: 'sysVol', sec: 'sound', t: '마스터 볼륨', en: 'MASTER VOLUME', type: 'slider', key: 'sysVol', min: 0, max: 100, step: 5, fmt: v => v + '%' },
  { id: 'preview', sec: 'sound', t: '곡 미리듣기', en: 'SONG PREVIEW', d: '곡 선택 화면에서 곡을 고르면 대표 구간을 들려줍니다.', type: 'seg', key: 'preview', opts: [[false, '끔'], [true, '켬']] },
  { id: 'outDev', sec: 'sound', t: '사운드 출력 장치', en: 'OUTPUT DEVICE', d: '웹에서는 브라우저/OS가 정한 기본 출력 장치를 사용해요.', type: 'static', text: '🔈 기본 출력 장치' },
  { id: 'bufferMode', sec: 'sound', t: '사운드 버퍼', en: 'SOUND BUFFER', d: '값이 낮을수록 소리 지연이 짧아지지만 끊길 위험이 커져요.', type: 'cycle', key: 'bufferMode', opts: [['interactive', '매우 낮음'], ['balanced', '보통'], ['playback', '높음']], after: () => { if (!resetAudio()) toast('다음 곡 시작부터 적용돼요'); } }
];

/* ---------- 행 만들기 ---------- */
function buildControl(def, row) {
  switch (def.type) {
    case 'slider': return ctrlSlider(def, row);
    case 'seg': return ctrlSeg(def, row);
    case 'cycle': return ctrlCycle(def, row);
    case 'grid': return ctrlGrid(def, row);
    case 'fader': return ctrlFader(def, row);
    case 'button': return ctrlButton(def.label, def.fn);
    case 'jtable': return ctrlJTable();
    case 'skinpick': return ctrlSkin(def, row);
    case 'indicators': return ctrlIndicators();
    case 'lane': return ctrlLane();
    case 'keys': return ctrlKeys(def.K);
    case 'fkeys': return ctrlFKeys();
    case 'slots': return ctrlSlots();
    case 'static': return h('div', { class: 'ctl' }, h('span', { class: 'pill' }, def.text));
    case 'screenmode': {
      const box = h('div', { class: 'ctl seg' }), draw = () => { box.innerHTML = ''; const fs = !!document.fullscreenElement;
        for (const [v, l] of [[true, '전체 화면'], [false, '창 모드']]) box.append(h('button', { class: 'sg' + (fs === v ? ' on' : ''), onclick: () => { if (fs !== v) { toggleFullscreen(); setTimeout(draw, 350); } } }, l)); };
      row._step = () => { toggleFullscreen(); setTimeout(draw, 350); }; draw(); return box;
    }
  }
  return h('div');
}
function makeRow(def, sys) {
  const row = h('div', { class: 'row' + (def.tall ? ' tall' : ''), 'data-id': def.id });
  if (!def.nonav) row.setAttribute('data-nav', '');
  const ctrl = buildControl(def, row);
  const title = h('div', { class: 't' }, def.t, def.en ? h('small', null, def.en) : null);
  const desc = def.d ? h('div', { class: 'd' }, def.d) : null;
  const info = h('div', { class: 'info' }, title, desc);
  if (!sys) {
    const pin = h('button', { class: 'pin' + (S.pins.includes(def.id) ? ' on' : ''), title: '빠른 접근에 고정', onclick: e => {
      e.stopPropagation(); const i = S.pins.indexOf(def.id); if (i >= 0) S.pins.splice(i, 1); else S.pins.push(def.id); saveS(); pin.classList.toggle('on', S.pins.includes(def.id)); if (gp.sub === 'quick') renderContent(); } }, '📌');
    row.append(pin);
  }
  row.append(info, ctrl);
  if (sys && def.key !== undefined && (def.detail || def.d)) {
    const det = h('div', { class: 'detail' });
    row.refreshDetail = () => { const v = S[def.key], o = (def.opts || []).find(o => o[0] === v); det.innerHTML = '';
      det.append(h('div', { class: 'dl' }, def.detail ? def.detail(v) : def.d), h('div', { class: 'dr' }, h('span', null, '현재 값'), h('em', null, def.cur ? def.cur(v) : (o ? o[1] : String(v))))); };
    row.refreshDetail(); const orig = changed;
    row.addEventListener('click', () => row.refreshDetail()); row.append(det);
  }
  return row;
}

/* ---------- 인디케이터 / 레인 / 키 / 기능키 / 슬롯 ---------- */
const IND_DEF = { comboY: 700, judgeTY: 340, elY: 290, trackerY: 430 };
function ctrlIndicators() {
  const box = h('div', { class: 'ctl indbox' });
  const draw = () => {
    box.innerHTML = '';
    const items = [['comboY', '콤보'], ['judgeTY', '판정'], ['elY', 'EARLY | LATE'], ['trackerY', '판정 트래커']];
    const cols = h('div', { class: 'indcols' });
    for (const [k, label] of items) {
      const out = h('div', { class: 'iv' }, String(S[k])), inp = h('input', { type: 'range', min: 0, max: 1080, step: 5, class: 'vert' }); inp.value = S[k];
      inp.oninput = () => { S[k] = +inp.value; out.textContent = S[k]; changed(); };
      cols.append(h('div', { class: 'indcol' }, h('div', { class: 'il' }, label), inp, out, h('button', { class: 'arr', title: '초기화', onclick: () => { S[k] = IND_DEF[k]; draw(); changed(); } }, '↺︎')));
    }
    box.append(h('div', { class: 'indtop' }, h('button', { class: 'btn', onclick: () => { Object.assign(S, IND_DEF); draw(); changed(); } }, '초기화')), cols);
  };
  draw(); return box;
}
let laneK = 4;
function ctrlLane() {
  const box = h('div', { class: 'ctl lanebox' });
  const draw = () => {
    box.innerHTML = '';
    const tabs = h('div', { class: 'seg ktabs' });
    for (const k of [4, 5, 6, 7, 8]) tabs.append(h('button', { class: 'sg' + (laneK === k ? ' on' : ''), onclick: () => { laneK = k; draw(); } }, k + 'K'));
    tabs.append(h('button', { class: 'sg', onclick: () => { delete S.laneColors[laneK]; draw(); changed(); } }, '초기화'));
    const strip = h('div', { class: 'lstrip' }), rows = h('div', { class: 'lrows' });
    for (let L = 0; L < laneK; L++) {
      const cur = laneColor(laneK, L);
      strip.append(h('div', { class: 'lk ' + cur }));
      const setC = c => { const a = S.laneColors[laneK] ? S.laneColors[laneK].slice() : Array.from({ length: laneK }, (_, i) => laneColor(laneK, i)); a[L] = c; S.laneColors[laneK] = a; draw(); changed(); };
      rows.append(h('div', { class: 'lcol' }, h('i', null, String(L + 1)), h('button', { class: 'lc white' + (cur === 'white' ? ' on' : ''), onclick: () => setC('white') }, cur === 'white' ? '✓︎' : ''), h('button', { class: 'lc blue' + (cur === 'blue' ? ' on' : ''), onclick: () => setC('blue') }, cur === 'blue' ? '✓︎' : '')));
    }
    box.append(tabs, strip, rows);
  };
  draw(); return box;
}
function ctrlKeys(K) {
  const box = h('div', { class: 'ctl keysbox' });
  let sel = 0, cap = false;
  const draw = () => {
    box.innerHTML = '';
    const presets = getKeyPresets(K), act = S.keyPreset[K] || 0, cur = presets[act];
    const lanes = h('div', { class: 'klanes' });
    const KC = keyCount(K);
    for (let i = 0; i < KC; i++) {
      const L = keyLane(K, i), two = KEY_LANES[K] && KEY_LANES[K].filter(x => x === L).length > 1, sub = two ? (i === KEY_LANES[K].indexOf(L) ? 'A' : 'B') : '';
      lanes.append(h('button', { class: 'kl ' + laneColor(K, L) + (sel === i ? ' on' : '') + (cap && sel === i ? ' cap' : ''), onclick: () => {
        sel = i; cap = true; draw(); gpCapture = code => { cap = false; const arr = getKeyPresets(K)[S.keyPreset[K] || 0], dup = arr.indexOf(code); if (dup >= 0 && dup !== i) arr[dup] = arr[i]; arr[i] = code; saveS(); draw(); }; } },
        h('b', null, cap && sel === i ? '…' : KEYLABEL(cur[i])), h('small', null, '레인 ' + (L + 1) + (two ? ' · ' + sub : ''))));
    }
    const plist = h('div', { class: 'plist' }, h('div', { class: 'pt' }, K + '키 프리셋'));
    presets.forEach((p, i) => plist.append(h('button', { class: 'pr' + (i === act ? ' on' : ''), onclick: () => { S.keyPreset[K] = i; saveS(); draw(); } }, h('b', null, 'P' + (i + 1)), h('span', null, p.map(KEYLABEL).join(' ')))));
    plist.append(h('div', { class: 'pb' }, h('button', { class: 'btn', onclick: () => { presets[act] = [...DEFAULT_KEYMAPS[K]]; saveS(); draw(); } }, 'P' + (act + 1) + ' 초기화'),
      h('button', { class: 'btn', onclick: () => { const t = (act + 1) % 3; presets[t] = [...presets[act]]; saveS(); toast('P' + (t + 1) + '에 복사했어요'); draw(); } }, 'P' + (((act + 1) % 3) + 1) + '에 복사')));
    box.append(lanes, h('div', { class: 'khint' }, cap ? '지금 누를 키를 입력하세요 (Esc 취소)' : (KEY_LANES[K] ? '가운데 레인은 키 두 개(A·B)로 눌러요 (두 손가락). ' : '') + '변경할 레인을 선택한 뒤 키를 눌러주세요.'), plist);
  };
  draw(); return box;
}
function ctrlFKeys() {
  const box = h('div', { class: 'ctl fkbox' });
  const items = [['slower', '속도 낮추기', '노트 속도를 한 단계 낮춥니다.'], ['faster', '속도 높이기', '노트 속도를 한 단계 높입니다.'], ['bgDark', 'BGA 어둡게', '배경을 더 어둡게 합니다.'], ['bgBright', 'BGA 밝게', '배경을 더 밝게 합니다.'],
    ['half', '속도 절반', '현재 노트 속도를 절반으로 낮춥니다.'], ['double', '속도 2배', '현재 노트 속도를 2배로 높입니다.'], ['restart', 'QUICK RESTART', '사용 시 곡을 재시작합니다.']];
  let cap = null;
  const draw = () => {
    box.innerHTML = '';
    const grid = h('div', { class: 'fkgrid' });
    for (const [k, t, d] of items) grid.append(h('div', { class: 'fk' }, h('div', null, h('b', null, t), h('small', null, d)),
      h('button', { class: 'fkb' + (cap === k ? ' cap' : ''), onclick: () => { cap = k; draw(); gpCapture = code => { cap = null; S.fn[k] = code; saveS(); draw(); }; } }, cap === k ? '…' : KEYLABEL(S.fn[k]))));
    box.append(grid, h('button', { class: 'btn', onclick: () => { S.fn = Object.assign({}, DEFAULTS.fn); saveS(); draw(); } }, '초기화'), h('div', { class: 'khint' }, '변경할 항목을 선택한 뒤 키를 눌러주세요. (게임 중에만 동작해요)'));
  };
  draw(); return box;
}
function ctrlSlots() {
  const box = h('div', { class: 'ctl slotbox' });
  const draw = () => {
    box.innerHTML = '';
    for (let n = 1; n <= 10; n++) {
      const snap = n === S.slot ? S : S.slots[n];
      const sum = snap ? 'SPEED ' + (+snap.speed).toFixed(1) + ' · ' + NAME_RANDOM[snap.random] + ' · ' + NAME_FADER[snap.fader] + ' · ' + NAME_EL[snap.elMode] : '비어 있음 (기본값)';
      box.append(h('div', { class: 'sl' + (n === S.slot ? ' on' : '') }, h('b', null, '슬롯 ' + n), h('span', null, sum),
        h('div', { class: 'sb' }, n === S.slot ? h('em', null, '사용 중') : h('button', { class: 'btn', onclick: () => { loadSlot(n); renderGP(); } }, '불러오기'),
          h('button', { class: 'btn', onclick: () => { if (n === S.slot) return toast('현재 슬롯은 자동 저장돼요'); copyToSlot(n); draw(); toast('슬롯 ' + n + '에 현재 설정을 저장했어요'); } }, '여기에 저장'),
          h('button', { class: 'btn', onclick: () => { resetSlot(n); renderGP(); } }, '초기화'))));
    }
  };
  draw(); return box;
}

/* ---------- 싱크 보정 ---------- */
let calib = null;
function runCalib(onDone) {
  previewStop(true);
  audio();
  const ac = AC, base = ac.currentTime + 1.4, gap = 0.6, n = 12, clicks = [], taps = [];
  for (let i = 0; i < n; i++) {
    const t = base + i * gap; clicks.push(t);
    const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = 1000;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.08);
  }
  const pad = $('#calTap'); show('#ovCal'); $('#calMsg').innerHTML = '\'딱\' 소리가 나면 박자에 맞춰 아래를 탭하세요. (12번)<br>소리는 곧 시작해요.'; pad.textContent = '여기를 탭';
  function done(save) {
    clearTimeout(calib.timer); pad.removeEventListener('pointerdown', onTap); show('#ovCal', false); calib = null;
    if (save) {
      const use = taps.slice(2).sort((a, b) => a - b);
      if (use.length < 4) toast('탭이 너무 적어서 적용하지 않았어요');
      else { S.offset = clamp(Math.round(use[use.length >> 1]), -300, 300); saveS(); toast('싱크를 ' + (S.offset > 0 ? '+' : '') + S.offset + 'ms로 맞췄어요'); }
    }
    if (onDone) onDone();
  }
  function onTap(e) {
    e.preventDefault();
    const tt = ac.currentTime - (performance.now() - e.timeStamp) / 1000, idx = Math.round((tt - base) / gap); if (idx < 0 || idx >= n) return;
    const diff = (tt - clicks[idx]) * 1000; if (Math.abs(diff) > 350) return;
    taps.push(diff); pad.textContent = taps.length + ' / ' + n;
  }
  pad.addEventListener('pointerdown', onTap);
  calib = { timer: setTimeout(() => done(true), (base + n * gap + 0.6 - ac.currentTime) * 1000) };
  $('#calCancel').onclick = () => done(false);
}

/* =========================================================
   게임플레이 설정 (F1~F7)
   ========================================================= */
const MAINS = [
  { id: 'play', f: 'F1', t: 'PLAY', subs: [['quick', 'QUICK ACCESS', '빠른 접근'], ['option', 'PLAY OPTION', '플레이 옵션'], ['judge', 'JUDGEMENT', '판정'], ['sync', 'SYNC', '싱크']] },
  { id: 'visual', f: 'F2', t: 'VISUAL', subs: [['quick', 'QUICK ACCESS', '빠른 접근'], ['screen', 'SCREEN', '화면'], ['skin', 'SKIN', '스킨'], ['panel', 'PANEL', '패널'], ['indicator', 'INDICATOR', '인디케이터'], ['lane', 'LANE', '레인']] },
  { id: 'sound', f: 'F3', t: 'SOUND', subs: [['quick', 'QUICK ACCESS', '빠른 접근'], ['volume', 'VOLUME', '볼륨']] },
  { id: 'input', f: 'F4', t: 'INPUT', subs: [['k4', '4 KEYS', '4키 배치'], ['k5', '5 KEYS', '5키 배치'], ['k6', '6 KEYS', '6키 배치'], ['k7', '7 KEYS', '7키 배치'], ['k8', '8 KEYS', '8키 배치'], ['fn', 'FUNCTION KEYS', '기능키'], ['delay', 'INPUT DELAY', '입력 지연']] },
  { id: 'multi', f: 'F5', t: 'MULTIPLAYER', subs: [['view', 'RANKING', '순위표'], ['panel', 'OPPONENT', '상대 패널'], ['net', 'NETWORK', '연결']] },
  { id: 'preset', f: 'F6', t: 'PRESET', subs: [['slots', 'SLOTS', '프리셋 슬롯']] },
  { id: 'live', f: 'F7', t: 'LIVE CTRL', off: true }
];
const mainOf = id => MAINS.find(m => m.id === id);

function openGP(main, sub, from) {
  if (main) { gp.main = main; const m = mainOf(main); if (sub) gp.sub = sub; else gp.sub = m.subs[0][0] === 'quick' && !S.pins.length ? m.subs[1][0] : m.subs[0][0]; }
  gp.i = 0; gp.q = ''; if (from) gp.from = from;
  show('#gp'); renderGP(); startPreview();
}
function closeGP() { show('#gp', false); stopPreview(); gpCapture = null; if (typeof onGPClose === 'function') onGPClose(); }

function renderGP() {
  const root = $('#gp'); root.innerHTML = '';
  const m = mainOf(gp.main);
  const head = h('header', { class: 'gp-head' },
    h('div', { class: 'gp-title' }, h('span', { class: 'gi' }, '⚙︎'), '게임플레이 설정'),
    h('div', { class: 'gp-search' }, h('span', null, '🔍'), h('input', { type: 'text', id: 'gpq', placeholder: '설정 검색', value: gp.q, oninput: e => { gp.q = e.target.value; renderContent(); } }), h('kbd', null, '/')),
    h('div', { class: 'gp-slots' }, h('span', null, '프리셋'), ...Array.from({ length: 10 }, (_, i) => h('button', { class: 'slot' + (S.slot === i + 1 ? ' on' : ''), onclick: () => { loadSlot(i + 1); renderGP(); } }, String(i + 1))), h('em', null, '슬롯 ' + S.slot)),
    h('button', { class: 'gp-exit', onclick: closeGP }, h('kbd', null, 'ESC'), ' EXIT'));
  const rail = h('nav', { class: 'gp-rail' }, MAINS.map(x => h('button', { class: 'rail-i' + (x.id === gp.main ? ' on' : '') + (x.off ? ' off' : ''), onclick: () => { if (x.off) return toast('프로토타입에서는 사용하지 않는 메뉴예요'); openGP(x.id, null); } }, h('kbd', null, x.f), x.t)));
  const subs = h('nav', { class: 'gp-subs' }, h('div', { class: 'tabhint' }, h('kbd', null, 'TAB'), m.subs ? m.t : ''),
    (m.subs || []).map(s => h('button', { class: 'sub-i' + (s[0] === gp.sub ? ' on' : ''), onclick: () => { gp.sub = s[0]; gp.i = 0; gp.q = ''; renderGP(); } }, s[1])));
  const content = h('section', { class: 'gp-content', id: 'gpc' });
  const side = h('aside', { class: 'gp-side' }, h('div', { class: 'pvwrap' }, h('span', { class: 'pvl' }, '플레이 프리뷰'), h('canvas', { id: 'pvc' })), h('div', { class: 'infotbl', id: 'infotbl' }));
  const foot = h('footer', { class: 'gp-foot' }, h('div', { class: 'hints' }, h('kbd', null, '▲'), h('kbd', null, '▼'), '항목 이동', h('i', null, '|'), h('kbd', null, '◀︎'), h('kbd', null, '▶︎'), '값 변경', h('i', null, '|'), h('kbd', null, 'TAB'), '소분류 전환'),
    h('div', { class: 'gp-ft-r' }, gp.from === 'select' ? h('button', { class: 'gp-sys', title: '미리듣기·해상도·FPS·전체화면 등 기기 설정', onclick: () => { closeGP(); openOption(); } }, '⚙︎ 시스템 설정') : null, h('button', { class: 'gp-ok', onclick: closeGP }, '✓︎ 확인')));
  root.append(h('div', { class: 'gp-panel' }, head, h('div', { class: 'gp-body' }, rail, subs, content, side), foot));
  renderContent(); refreshInfo();
}
function renderContent() {
  const c = $('#gpc'); if (!c) return; const keep = c.scrollTop; c.innerHTML = '';
  const m = mainOf(gp.main), sub = (m.subs || []).find(s => s[0] === gp.sub) || (m.subs || [])[0];
  let rows, title, kor;
  if (gp.q.trim()) { const q = gp.q.trim().toLowerCase(); rows = ROWS.filter(r => (r.t + ' ' + (r.d || '')).toLowerCase().includes(q)); title = 'SEARCH'; kor = '검색 결과 ' + rows.length + '개'; }
  else if (gp.sub === 'quick') { rows = ROWS.filter(r => r.main === gp.main && S.pins.includes(r.id)); title = 'QUICK ACCESS'; kor = '빠른 접근'; }
  else { rows = ROWS.filter(r => r.main === gp.main && r.sub === gp.sub); title = sub[1]; kor = sub[2]; }
  c.append(h('div', { class: 'gp-h' }, h('b', null, title), h('span', null, kor)));
  if (!rows.length) c.append(h('div', { class: 'empty' }, gp.sub === 'quick' ? '고정한 설정이 없어요. 각 설정 왼쪽의 📌을 눌러 추가하세요.' : '표시할 설정이 없어요.'));
  const els = rows.map(r => makeRow(r, false));
  els.forEach((el, i) => { c.append(el); el.addEventListener('click', () => { const nav = $$('.row[data-nav]', c); const k = nav.indexOf(el); if (k >= 0) { gp.i = k; markSel(nav, k); } }); });
  const nav = $$('.row[data-nav]', c); gp.i = clamp(gp.i, 0, Math.max(0, nav.length - 1)); markSel(nav, gp.i);
  c.scrollTop = keep;
}
function refreshInfo() {
  const t = $('#infotbl'); if (!t) return;
  const items = [['PANEL ALIGN', S.panelAlign.toUpperCase()], ['JUDGE LINE', S.judgeLine.toUpperCase()], ['RANDOM', NAME_RANDOM[S.random]], ['FADER', NAME_FADER[S.fader]],
    ['EARLY | LATE', NAME_EL[S.elMode]], ['TRACKER', NAME_TRK[S.tracker]], ['BGA', S.bgBright + '%'], ['PANEL OPACITY', S.panelOpacity + '%']];
  t.innerHTML = ''; items.forEach(([k, v]) => t.append(h('div', null, h('span', null, k), h('b', null, v))));
}

/* ---------- 키보드 (게임플레이 설정 / OPTION) ---------- */
window.addEventListener('keydown', e => {
  if (typeof G !== 'undefined' && G) return;
  if (isShown('#gp')) {
    if (gpCapture) { e.preventDefault(); e.stopPropagation(); const cb = gpCapture; gpCapture = null; if (e.code !== 'Escape') cb(e.code); else renderContent(); return; }
    const ae = document.activeElement;
    if (ae && ae.tagName === 'INPUT' && ae.type === 'text') { if (e.key === 'Escape' || e.key === 'Enter') ae.blur(); return; }
    if (ae && ae.tagName === 'INPUT' && ae.type === 'range') ae.blur();
    if (e.code === 'Escape') { e.preventDefault(); if (gp.q) { gp.q = ''; renderGP(); } else closeGP(); return; }
    if (e.key === '/') { e.preventDefault(); const q = $('#gpq'); if (q) q.focus(); return; }
    const fi = MAINS.findIndex(x => x.f === e.code); if (fi >= 0) { e.preventDefault(); if (!MAINS[fi].off) openGP(MAINS[fi].id, null); return; }
    if (e.code === 'Tab') { e.preventDefault(); const m = mainOf(gp.main); if (m.subs) { const i = m.subs.findIndex(s => s[0] === gp.sub); gp.sub = m.subs[(i + (e.shiftKey ? -1 : 1) + m.subs.length) % m.subs.length][0]; gp.i = 0; renderGP(); } return; }
    const st = { get i() { return gp.i; }, set i(v) { gp.i = v; } };
    if (navigate(e, $('#gpc'), st)) e.preventDefault();
    return;
  }
  if (isShown('#opt')) {
    if (e.code === 'Escape') { e.preventDefault(); closeOption(); return; }
    if (e.code === 'Tab') { e.preventDefault(); opt.sec = opt.sec === 'display' ? 'sound' : 'display'; const s = $('#opt-' + opt.sec); if (s) s.scrollIntoView({ behavior: 'smooth' }); return; }
    const ae = document.activeElement; if (ae && ae.tagName === 'INPUT') ae.blur();
    const st = { get i() { return opt.i; }, set i(v) { opt.i = v; } };
    if (navigate(e, $('#optc'), st)) e.preventDefault();
  }
});

/* ---------- 실시간 미리보기 ---------- */
let pv = null, pvRaf = 0;
function makePreviewState() {
  const K = 4, lanes = Array.from({ length: K }, () => []), rnd = mulberry32(5), notes = []; let last = 1;
  for (let i = 0; i < 16; i++) { let l; do { l = Math.floor(rnd() * K); } while (l === last); last = l; const n = { t: 1400 + i * 420, end: 0, lane: l, hold: false, state: 'pending' }; if (i === 7) { n.hold = true; n.end = n.t + 1000; } notes.push(n); }
  notes.forEach(n => lanes[n.lane].push(n));
  return { K, lanes, notes, drawStart: new Array(K).fill(0), down: Array.from({ length: K }, () => new Set()), flash: new Array(K).fill(-1e9), counts: new Array(12).fill(0), sumPct: 0, done: 0, total: 0, combo: 0, comboT: 0, pop: null, hits: [],
    maxCombo: 0, keymap: null, count: 0, speedPop: -1e9, start: performance.now(), prevIdx: -1, LOOP: 9000 };
}
function startPreview() { stopPreview(); pv = makePreviewState(); const f = () => { pvRaf = requestAnimationFrame(f); drawPreview(); }; pvRaf = requestAnimationFrame(f); }
function stopPreview() { cancelAnimationFrame(pvRaf); pv = null; }
function drawPreview() {
  const cvp = $('#pvc'); if (!cvp || !pv) return;
  const cw = cvp.clientWidth, ch = cvp.clientHeight; if (cw < 10 || ch < 10) return;
  const d = Math.min(window.devicePixelRatio || 1, 2) , pxw = Math.round(cw * d), pxh = Math.round(ch * d);
  if (cvp.width !== pxw || cvp.height !== pxh) { cvp.width = pxw; cvp.height = pxh; }
  const c = cvp.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0);
  const now = performance.now(), t = (now - pv.start) % pv.LOOP;
  const g = pv;
  if (t < (g.lastT || 0)) { g.counts.fill(0); g.sumPct = 0; g.done = 0; g.combo = 0; g.prevIdx = -1; g.hits = []; g.pop = null; }
  g.lastT = t;
  g.down.forEach(s => s.clear());
  let idx = -1;
  g.notes.forEach((n, i) => {
    if (n.hold) { n.state = t >= n.end ? 'hit' : t >= n.t ? 'holding' : 'pending'; if (t >= n.t && t < n.end) g.down[n.lane].add('pv'); }
    else { n.state = t >= n.t ? 'hit' : 'pending'; if (t >= n.t && t < n.t + 110) g.down[n.lane].add('pv'); }
    if (t >= n.t) idx = i;
  });
  if (idx !== g.prevIdx && idx >= 0) {
    const r = ((idx * 37) % 11) / 11, pct = r < 0.6 ? 100 : r < 0.8 ? 90 : r < 0.9 ? 70 : 50, dt = (r < 0.6 ? 6 : (r % 0.2 < 0.1 ? -38 : 41)) + (idx % 3) * 2;
    g.prevIdx = idx; g.combo++; g.comboT = now; g.done++; g.sumPct += pct; g.counts[bucketIdx({ pct, brk: false })]++;
    g.pop = { j: { pct, brk: false }, t: now, dt }; g.hits.push({ dt, t: now, pct }); if (g.hits.length > 14) g.hits.shift(); g.flash[g.notes[idx].lane] = now;
  }
  drawPlayfield(c, cw, ch, g, t, { preview: true });
}
