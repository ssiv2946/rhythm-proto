'use strict';
/* ===== 멀티플레이 1단계: 방 만들기 · 입장 · 곡 보유 확인 · 난이도 선택 · 레디 =====
   곡 파일은 절대 올리지 않아요. 방에는 곡 이름과 '음원 지문(해시)' 목록만 올라가고,
   같은 곡인지는 음원 해시로 비교해서 난이도·키 수가 달라도 같은 곡이면 함께 할 수 있어요. */
const MP_SID = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);   // 이 탭/기기만의 번호: 같은 계정이 다른 기기로 들어왔는지 구분
const MP = { code: '', room: null, players: [], unsub: [], hb: 0, lib: null, libP: null, pick: false, prevSong: undefined, lastBeat: 0, pending: '', joining: false };
const MP_MAX = 4, MP_STALE = 240000, MP_BEAT = 90000, MP_TTL = 6 * 3600 * 1000;   // 하트비트 90초(비용 절감), 4분 넘게 소식 없으면 이탈로 간주
try { MP.pending = (new URLSearchParams(location.search).get('room') || '').replace(/\D/g, '').slice(0, 4); } catch (e) {}

/* ---------- 곡 지문 ---------- */
async function songKeyOf(c) {
  if (c.builtin) return 'b:' + c.pid;
  if (!c.pid) return 'demo:' + c.title;
  if (c.audioKey) { try { return 'h:' + await c.audioKey(); } catch (e) {} }
  return 'x:' + c.title + '|' + (c.artist || '');
}
function mpEnsureLib(force) {
  if (force) { MP.lib = null; MP.libP = null; }
  if (MP.lib) return Promise.resolve(MP.lib);
  if (!MP.libP) MP.libP = (async () => {
    const seen = new Map();
    for (const g of buildGroups()) { const k = await songKeyOf(g.charts[0]); if (!seen.has(k)) seen.set(k, { key: k, gid: g.gid, title: g.title, artist: g.artist || '' }); }
    MP.lib = [...seen.values()]; MP.libP = null; mpRender(); return MP.lib;
  })();
  return MP.libP;
}
function mpChartsFor(key) {
  const e = (MP.lib || []).find(x => x.key === key); if (!e) return [];
  const g = buildGroups().find(x => x.gid === e.gid); return g ? g.charts.slice().sort((a, b) => lvKey(a) - lvKey(b) || a.keys - b.keys) : [];
}
const chartLabel = c => c.keys + 'K · ' + (c.version || '') + ' · ' + lvTxt(c);

/* ---------- 상태 보조 ---------- */
const mpActive = p => Date.now() - (p.lastSeen || 0) < MP_STALE;
const mpMe = () => CLOUD.user && MP.players.find(p => p.uid === CLOUD.user.uid);
function mpHostUid() {
  const act = MP.players.filter(mpActive); if (!MP.room) return '';
  if (act.some(p => p.uid === MP.room.hostUid)) return MP.room.hostUid;
  return act.slice().sort((a, b) => a.joinedAt - b.joinedAt)[0]?.uid || '';
}
/* 지금 이 방에서 진행 중인 라운드 (늦게 들어온 사람도 '플레이 중'을 알 수 있게). 실시간 기록이 있으면 그걸로, 없으면 시작 시각+곡 길이로 판단 */
function mpRound() {
  const R = MP.room; if (!R || !R.round || !R.startAt || typeof mpNow !== 'function') return null;
  const now = mpNow(), parts = R.parts || [], len = ((R.song && R.song.len) || 240) * 1000;
  if (now > R.startAt + len + 25000) return null;
  if (now < R.startAt) return { parts, countdown: true, done: 0 };
  // 새로고침해도 맞도록 실시간 기록이 아니라 참가자 문서의 pl(플레이 중) 표시로 판단: 라운드가 시작되면 true, 끝·포기하면 false
  const busy = MP.players.filter(p => mpActive(p) && p.pl && p.plRd === R.round && parts.includes(p.uid));
  if (!busy.length) return null;
  return { parts, countdown: false, done: parts.length - busy.length };
}
const mpIsHost = () => !!CLOUD.user && mpHostUid() === CLOUD.user.uid;
const mpHas = (p, key) => !!key && (p.keys || []).includes(key);
const fb = () => CLOUD.fb, rdoc = code => fb().fs.doc(fb().db, 'rooms', code), pdoc = (code, uid) => fb().fs.doc(fb().db, 'rooms', code, 'players', uid);
const expireAt = () => fb().fs.Timestamp ? fb().fs.Timestamp.fromMillis(Date.now() + MP_TTL) : Date.now() + MP_TTL;   // Firestore TTL 정책용(찌꺼기 방 자동 삭제)
const myName = () => (CLOUD.user.displayName || CLOUD.user.email || '플레이어').slice(0, 14);
const mpLink = () => location.origin + location.pathname + '?room=' + MP.code;

/* ---------- 방 만들기 / 입장 / 나가기 ---------- */
async function mpCreate() {
  if (!CLOUD.user || MP.joining) return; MP.joining = true; mpRender();
  try {
    await mpEnsureLib(); const { fs } = fb(); let code = '';
    for (let t = 0; t < 10 && !code; t++) { const c = String(Math.floor(1000 + Math.random() * 9000)); if (!(await fs.getDoc(rdoc(c))).exists()) code = c; }
    if (!code) throw new Error('빈 방 번호를 찾지 못했어요');
    await fs.setDoc(rdoc(code), { hostUid: CLOUD.user.uid, hostName: myName(), createdAt: Date.now(), updatedAt: Date.now(), expireAt: expireAt(), state: 'lobby', song: null });
    await mpEnter(code);
  } catch (e) { toast('방을 만들지 못했어요 (' + (e.code || e.message || e) + ')'); }
  MP.joining = false; mpRender();
}
async function mpJoin(code) {
  code = String(code || '').replace(/\D/g, '').slice(0, 4);
  if (code.length !== 4) return toast('방 번호 4자리를 입력해 주세요');
  if (!CLOUD.user || MP.joining) return; MP.joining = true; mpRender();
  try {
    await mpEnsureLib(); const { fs } = fb();
    const snap = await fs.getDoc(rdoc(code)); if (!snap.exists()) throw new Error('방을 찾을 수 없어요');
    const ps = await fs.getDocs(fs.collection(fb().db, 'rooms', code, 'players'));
    const act = ps.docs.map(d => d.data()).filter(mpActive);
    if (!act.length) { try { await fs.deleteDoc(rdoc(code)); } catch (e) {} throw new Error('이미 닫힌 방이에요'); }   // 아무도 없는 방(찌꺼기)은 입장 불가 + 정리 시도
    if (act.length >= MP_MAX && !act.some(p => p.uid === CLOUD.user.uid)) throw new Error('방이 가득 찼어요 (' + MP_MAX + '명)');
    const mine = ps.docs.map(d => d.data()).find(p => p.uid === CLOUD.user.uid), R0 = snap.data();
    if (mine && mine.sid && mine.sid !== MP_SID && mine.pl && R0.round && mine.plRd === R0.round && Date.now() - (mine.lastSeen || 0) < MP_BEAT * 1.5) throw new Error('이 계정이 다른 기기에서 지금 플레이 중이에요. 끝난 뒤에 들어와 주세요');
    await mpEnter(code);
  } catch (e) { toast(e.code === 'permission-denied' ? '방에 들어갈 권한이 없어요 (Firestore 규칙 확인)' : (e.message || '입장하지 못했어요')); }
  MP.joining = false; mpRender();
}
async function mpEnter(code) {
  const { fs } = fb(), uid = CLOUD.user.uid;
  await fs.setDoc(pdoc(code, uid), { uid, name: myName(), joinedAt: Date.now(), lastSeen: Date.now(), ready: false, chartId: '', chartLabel: '', sid: MP_SID, expireAt: expireAt(), keys: MP.lib.map(x => x.key) });
  MP.code = code; MP.room = null; MP.players = []; MP.prevSong = undefined; MP.pick = false;
  MP.unsub = [
    fs.onSnapshot(rdoc(code), s => { if (MP.code !== code) return; if (!s.exists()) { mpCleanup(); toast('방이 닫혔어요'); mpRender(); return; } const nr = s.data(); if (MP.room && MP.room.hostUid !== nr.hostUid && CLOUD.user && nr.hostUid === CLOUD.user.uid) toast('이제 내가 방장이에요'); MP.giveArm = ''; MP.room = nr; mpSync(); }),
    fs.onSnapshot(fs.collection(fb().db, 'rooms', code, 'players'), s => { if (MP.code !== code) return; MP.players = s.docs.map(d => d.data()).sort((a, b) => a.joinedAt - b.joinedAt); const m0 = MP.players.find(p => p.uid === uid); if (m0 && m0.sid && m0.sid !== MP_SID) return mpTakenOver(); mpSync(); })
  ];
  clearInterval(MP.hb);
  MP.hb = setInterval(() => { if (!MP.code) return; if (document.hidden && Date.now() - MP.lastBeat < MP_BEAT * 2) return; MP.lastBeat = Date.now(); fs.updateDoc(pdoc(MP.code, uid), { lastSeen: Date.now(), expireAt: expireAt() }).catch(() => {}); if (mpIsHost()) fs.updateDoc(rdoc(MP.code), { updatedAt: Date.now(), expireAt: expireAt() }).catch(() => {}); }, MP_BEAT);
  try { history.replaceState(null, '', location.pathname + '?room=' + code); } catch (e) {}
  mpListenLive();
}
/* 같은 계정이 다른 기기로 이 방에 들어와서 내 자리를 넘겨받음 → 서버 데이터(참가자 문서·실시간 기록)는 건드리지 않고 이 기기만 조용히 빠짐 */
function mpTakenOver() {
  const uid = CLOUD.user && CLOUD.user.uid;
  try { if (MP.rt && MP.rt.onDisconnect && uid) MP.rt.onDisconnect(liveRef(MP.rt, uid)).cancel(); } catch (e) {}
  if (typeof G !== 'undefined' && G && G.mp) { try { teardown(); } catch (e) {} try { mpHudShow(false); } catch (e) {} show('#ovPause', false); show('#game', false); show('#mp'); }
  if (typeof previewStop === 'function') previewStop();
  mpCleanup(); mpRender(); toast('같은 계정이 다른 기기에서 방에 들어와서 이 기기는 방에서 나왔어요');
  if (isShown('#mp')) mpListRooms(true);
}
function mpCleanup() { if (typeof rtcCloseAll === 'function') rtcCloseAll(); if (typeof mpStopLive === 'function') mpStopLive(); MP.unsub.forEach(u => { try { u(); } catch (e) {} }); MP.unsub = []; clearInterval(MP.hb); MP.code = ''; MP.room = null; MP.players = []; MP.pick = false; try { history.replaceState(null, '', location.pathname); } catch (e) {} }
async function mpLeave() {
  const code = MP.code, uid = CLOUD.user && CLOUD.user.uid; if (!code) return;
  const others = MP.players.filter(p => p.uid !== uid && mpActive(p));
  if (typeof previewStop === 'function') previewStop();
  const m0 = mpMe(), stolen = !!(m0 && m0.sid && m0.sid !== MP_SID);   // 이미 다른 기기가 내 자리를 넘겨받았다면 서버 데이터는 건드리지 않음
  mpCleanup(); mpRender();
  if (stolen) { if (isShown('#mp')) mpListRooms(true); return; }
  if (typeof mpClearLive === 'function') mpClearLive(code, uid);
  try { const { fs } = fb(); await fs.deleteDoc(pdoc(code, uid)); if (!others.length) await fs.deleteDoc(rdoc(code)); } catch (e) {}
  if (isShown('#mp')) mpListRooms(true);
}
window.addEventListener('pagehide', () => { const m0 = mpMe(); if (MP.code && CLOUD.user && !(m0 && m0.sid && m0.sid !== MP_SID)) { try { const { fs } = fb(), code = MP.code, uid = CLOUD.user.uid, alone = !MP.players.some(p => p.uid !== uid && mpActive(p)); fs.deleteDoc(pdoc(code, uid)); if (alone) fs.deleteDoc(rdoc(code)); if (typeof mpClearLive === 'function') mpClearLive(code, uid); } catch (e) {} } });

/* 서버 상태가 바뀔 때마다: 방장 승계 · 곡 변경 시 내 상태 초기화 · 내 난이도 자동 선택 */
function mpSync() {
  if (!MP.code || !MP.room || !CLOUD.user) return mpRender();
  if (typeof rtcSync === 'function') rtcSync();
  const { fs } = fb(), uid = CLOUD.user.uid, me = mpMe();
  if (me && mpHostUid() === uid && MP.room.hostUid !== uid) fs.updateDoc(rdoc(MP.code), { hostUid: uid, hostName: myName(), updatedAt: Date.now() }).catch(() => {});
  const sk = MP.room.song ? MP.room.song.key : '';
  if (me && MP.prevSong !== sk) {
    MP.prevSong = sk;
    const cs = sk ? mpChartsFor(sk) : [], c = cs[0];
    fs.updateDoc(pdoc(MP.code, uid), { ready: false, chartId: c ? c.id : '', chartLabel: c ? chartLabel(c) : '' }).catch(() => {});
  }
  if (typeof mpCheckRound === 'function') mpCheckRound();
  mpRender();
}
function mpOnLibraryChanged() {
  if (!MP.lib && !MP.libP && !MP.code) return;
  MP.lib = null; MP.libP = null;
  mpEnsureLib().then(lib => {
    if (!MP.code || !CLOUD.user) return;
    fb().fs.updateDoc(pdoc(MP.code, CLOUD.user.uid), { keys: lib.map(x => x.key) }).catch(() => {});
    MP.prevSong = undefined; mpSync();
  });
}

/* ---------- 행동 ---------- */
async function mpPickSong(e) {
  MP.pick = false; const cs = mpChartsFor(e.key), c = cs[0]; if (!c) return mpRender();
  let len = getLen(c); if (!len) { try { len = c.dur ? await c.dur() : (await c.load()).duration; setLen(c, len); } catch (er) { len = 0; } }
  try { await fb().fs.updateDoc(rdoc(MP.code), { song: { key: e.key, title: e.title, artist: e.artist, len: Math.round(len * 10) / 10 }, updatedAt: Date.now() }); } catch (er) { toast('곡을 바꾸지 못했어요'); }
}
async function mpGiveHost(p) {
  if (!mpIsHost() || !p || p.uid === CLOUD.user.uid) return;
  if (MP.giveArm !== p.uid) { MP.giveArm = p.uid; mpRender(); clearTimeout(MP.giveT); MP.giveT = setTimeout(() => { if (MP.giveArm === p.uid) { MP.giveArm = ''; mpRender(); } }, 4000); return; }
  MP.giveArm = ''; clearTimeout(MP.giveT);
  if (!mpActive(p)) { toast('그 사람은 지금 접속 중이 아니에요'); return mpRender(); }
  try { await fb().fs.updateDoc(rdoc(MP.code), { hostUid: p.uid, hostName: p.name || '', updatedAt: Date.now() }); toast(p.name + ' 님에게 방장을 넘겼어요'); }
  catch (e) { toast('방장을 넘기지 못했어요'); }
  mpRender();
}
function mpSetChart(c) { fb().fs.updateDoc(pdoc(MP.code, CLOUD.user.uid), { chartId: c.id, chartLabel: chartLabel(c), ready: false }).catch(() => {}); }
function mpToggleReady() { const me = mpMe(); if (!me || !me.chartId) return; fb().fs.updateDoc(pdoc(MP.code, CLOUD.user.uid), { ready: !me.ready }).catch(() => {}); }
function mpCopyLink() { const u = mpLink(); (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => toast('초대 링크를 복사했어요'), () => toast(u)); }

/* ---------- 화면 ---------- */
function openMulti() { show('#mp'); mpEnsureLib(); mpRender(); mpListRooms(true); }
function closeMulti() { if (typeof previewStop === 'function') previewStop(); show('#mp', false); if (!G && !isShown('#select')) show('#home'); }
function mpAuthChanged() {
  if (isShown('#mp')) { mpRender(); if (CLOUD.user && !MP.code) mpListRooms(true); }
  if (MP.pending && CLOUD.user && !MP.code) { const c = MP.pending; MP.pending = ''; openMulti(); mpJoin(c); }
  else if (MP.pending && !CLOUD.user && CLOUD.on && !isShown('#mp')) openMulti();
}
function mpSig() {
  const R = MP.room || {}, u = CLOUD.user;
  return JSON.stringify([MP.code, MP.phase, MP.pick, MP.joining, MP.listing, MP.roomsErr, MP.rtErr, MP.giveArm, MP.pvOff, !!(MP.lib), (MP.lib || []).length,
    u && u.uid, CLOUD.on, S.preview, R.hostUid, R.song, R.startAt, R.state,
    MP.players.map(p => [p.uid, p.name, p.ready, p.chartId, p.chartLabel, (p.keys || []).length, mpActive(p), !!p.pl, p.plRd]), (() => { const r = mpRound(); return r ? [1, r.countdown, r.done] : 0; })(), R.round,
    (MP.rooms || []).map(r => [r.code, r.n, r.R.song && r.R.song.key, r.R.startAt])]);
}
function mpRender(force) {
  const root = $('#mp'); if (!root || !isShown('#mp')) return;
  // 하트비트·RTC 같은 잡음으로 같은 내용을 다시 그리면 표지가 깜빡이고 스크롤이 튀어서, 바뀐 게 없으면 건너뛴다
  const sig = MP.phase === 'result' ? '' : mpSig();
  if (!force && sig && sig === MP.sig && root.firstChild) return;
  MP.sig = sig;
  const view = MP.code && MP.room ? (MP.phase === 'result' ? mpResultView() : mpRoomView()) : mpEntryView();
  const sc = $$('.mp-plist, .mp-rooms, .mp-body', root).map(e => e.scrollTop);
  root.innerHTML = ''; root.append(view);
  mpPaintJackets(root);
  $$('.mp-plist, .mp-rooms, .mp-body', root).forEach((e, i) => { if (sc[i]) e.scrollTop = sc[i]; });
}
function mpHead(title, right) {
  return h('header', { class: 'opt-head mp-head' }, h('div', { class: 'gp-title' }, h('span', { class: 'gi' }, '◈'), title), h('div', { style: { flex: 1 } }), right);
}
/* ---------- 열린 방 목록 (한 번 읽기 · 새로고침 버튼 — 읽기 횟수 절약) ---------- */
async function mpListRooms(force) {
  if (!CLOUD.user || !CLOUD.on || MP.code || MP.listing) return;
  if (!force && MP.roomsAt && Date.now() - MP.roomsAt < 5000) return;
  MP.listing = true; MP.roomsErr = ''; if (isShown('#mp')) mpRender();
  try {
    const { fs } = fb(), db = fb().db;
    const qs = await fs.getDocs(fs.query(fs.collection(db, 'rooms'), fs.where('updatedAt', '>', Date.now() - MP_STALE), fs.orderBy('updatedAt', 'desc'), fs.limit(12)));
    const out = await Promise.all(qs.docs.map(async d => {
      const R = d.data(), ps = await fs.getDocs(fs.collection(db, 'rooms', d.id, 'players')), act = ps.docs.map(x => x.data()).filter(mpActive);
      return act.length ? { code: d.id, R, n: act.length, names: act.map(p => p.name), pl: act.some(p => p.pl && p.plRd === R.round) } : null;
    }));
    MP.rooms = out.filter(Boolean).sort((a, b) => (b.R.updatedAt || 0) - (a.R.updatedAt || 0));
  } catch (e) { MP.rooms = MP.rooms || []; MP.roomsErr = e.code === 'permission-denied' ? '방 목록을 볼 권한이 없어요 (Firestore 규칙)' : '방 목록을 불러오지 못했어요'; }
  MP.listing = false; MP.roomsAt = Date.now(); if (isShown('#mp') && !MP.code) mpRender();
}
const mpPlaying = R => !!(R.startAt && Date.now() - R.startAt < ((R.song && R.song.len) || 240) * 1000 + 25000);
function mpRoomList() {
  const rooms = MP.rooms || [], gm = rooms.length ? _gm() : null;
  const cards = rooms.map(({ code, R, n, pl }) => {
    const song = R.song, full = n >= MP_MAX, g = song ? mpGroupOf(song.key) : null, play = !!pl && mpPlaying(R);
    const st = full ? ['×', 'FULL'] : play ? ['P', 'PLAYING'] : ['F', 'OPEN'];
    return h('button', { class: 'mp-rm' + (full ? ' full' : '') + (play ? ' play' : ''), style: '--rh:' + mpHue(code), disabled: MP.joining || full, onclick: () => mpJoin(code) },
      h('div', { class: 'rm-jbg', 'data-jg': g ? g.gid : '' }),
      h('div', { class: 'rm-ic' }, h('b', null, st[0]), h('small', null, st[1])),
      h('div', { class: 'rm-i' },
        h('div', { class: 'rm-t' }, h('b', null, song ? song.title : '곡 선택 중')),
        h('div', { class: 'rm-sub' }, h('em', null, R.hostName || '방장'), song && song.artist ? h('em', null, song.artist) : null, h('em', null, '#' + code), song && !g ? h('em', { class: 'no' }, '곡 없음') : null)),
      h('div', { class: 'rm-cnt' }, h('b', null, n), h('span', null, '/' + MP_MAX)));
  });
  return h('div', { class: 'mp-rooms' },
    h('div', { class: 'rm-h' }, h('b', null, '열린 방'), h('button', { class: 'btn', disabled: MP.listing, onclick: () => mpListRooms(true) }, MP.listing ? '불러오는 중…' : '↻ 새로고침')),
    MP.roomsErr ? h('div', { class: 'rm-empty' }, MP.roomsErr) : !cards.length ? h('div', { class: 'rm-empty' }, MP.listing ? '불러오는 중…' : MP.rooms ? '열려 있는 방이 없어요. 방을 만들어 보세요!' : '') : h('div', { class: 'rm-list' }, cards));
}
function mpEntryView() {
  const ready = !!MP.lib, wrap = h('div', { class: 'mp-wrap' });
  let body;
  if (!CLOUD.on) body = h('div', { class: 'mp-msg' }, '멀티플레이는 로그인 설정이 켜진 배포 주소에서만 쓸 수 있어요.');
  else if (!CLOUD.user) body = h('div', { class: 'mp-msg' }, MP.pending ? '방 ' + MP.pending + '에 들어가려면 로그인이 필요해요.' : '멀티플레이는 Google 로그인이 필요해요.', h('button', { class: 'btn pri', onclick: cloudLogin }, 'Google 로그인'));
  else {
    const inp = h('input', { class: 'mp-code', inputmode: 'numeric', maxlength: 4, placeholder: '방 번호 4자리', value: MP.pending || '' });
    inp.addEventListener('input', () => { inp.value = inp.value.replace(/\D/g, '').slice(0, 4); });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') mpJoin(inp.value); e.stopPropagation(); });
    body = h('div', { class: 'mp-box' },
      h('button', { class: 'mp-big', disabled: MP.joining || !ready, onclick: mpCreate }, h('b', null, '방 만들기'), h('small', null, '내가 방장이 돼요')),
      h('div', { class: 'mp-or' }, '또는'),
      h('div', { class: 'mp-join' }, inp, h('button', { class: 'btn pri', disabled: MP.joining || !ready, onclick: () => mpJoin(inp.value) }, '입장')),
      h('div', { class: 'mp-lib' }, ready ? '내 곡 ' + MP.lib.length + '개 확인됨 (곡 파일은 올라가지 않아요)' : '내 곡 목록 확인 중…'));
  }
  wrap.append(CLOUD.on && CLOUD.user ? h('div', { class: 'mp-entry' }, body, mpRoomList()) : body); if (CLOUD.user) setTimeout(() => mpPaintJackets(wrap), 0);
  return h('div', { class: 'mp-screen' }, mpHead('MULTIPLAYER', h('button', { class: 'gp-exit', onclick: closeMulti }, h('kbd', null, 'ESC'), ' EXIT')), wrap);
}
/* ---------- 로비 보조: 표지 · 미리듣기 ---------- */
const _gm = () => new Map(buildGroups().map(g => [g.gid, g]));
function mpGroupOf(key) { const e = (MP.lib || []).find(x => x.key === key); return e ? (_gm().get(e.gid) || null) : null; }
function mpPaintJackets(root) {
  const gm = _gm(), one = el => { const g = gm.get(el.dataset.jg); if (g) groupImg(g).then(u => paintImg(el, u)); };
  // 이미 읽어 둔 표지는 바로 칠해서 다시 그려도 깜빡이지 않게 (나머지만 보일 때 비동기로)
  const todo = [];
  $$('[data-jg]', root).forEach(el => { const k = el.dataset.jg; if (!k) return; if (IMG.has(k)) paintImg(el, IMG.get(k)); else todo.push(el); });
  if (!todo.length) return;
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); one(e.target); } }), { root: null, rootMargin: '200px' }) : null;
  todo.forEach(el => { if (io) io.observe(el); else one(el); });
}
function mpSetBg(grp) {
  const root = $('#mp'); if (!root) return;
  if (!grp) { root.classList.remove('hasbg'); return; }
  const put = u => { if (u) { const v = 'url("' + u + '")'; if (root.style.getPropertyValue('--bgimg') !== v) root.style.setProperty('--bgimg', v); root.classList.add('hasbg'); } else root.classList.remove('hasbg'); };
  if (IMG.has(grp.gid)) put(IMG.get(grp.gid)); else groupImg(grp).then(put);
}
function mpPvToggle(g) { if (PV.playing && PV.gid === g.gid) { previewStop(); MP.pvOff = g.gid; } else { MP.pvOff = ''; previewForce(g); } }
const mpCrown = () => { const e = h('span', { class: 'ic' }); e.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/></svg>'; return e; };
const mpHue = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };

function mpRoomView() {
  const R = MP.room, host = mpHostUid(), me = mpMe(), song = R.song, isHost = mpIsHost();
  const act = MP.players.filter(mpActive), round = mpRound();
  clearTimeout(MP.rndT); if (round) MP.rndT = setTimeout(() => mpRender(), 3000);   // 진행 중인 동안은 끝났는지 주기적으로 확인
  const rows = act.map((p, i) => {
    const has = song ? mpHas(p, song.key) : null, hostP = p.uid === host, busy = !!round && !!p.pl && p.plRd === R.round, rd = !busy && !!p.ready && has !== false;
    return h('div', { class: 'mp-pl' + (p.uid === CLOUD.user.uid ? ' me' : '') + (rd ? ' rdy' : '') + (busy ? ' busy' : '') + (has === false ? ' miss' : '') + (hostP ? ' host' : ''), style: '--ph:' + mpHue(p.uid) },
      h('span', { class: 'pl-no' }, 'P' + (i + 1)),
      hostP ? h('i', { class: 'crown' }, mpCrown(), '방장') : null,
      h('div', { class: 'av' }, (p.name || '?').slice(0, 1).toUpperCase()),
      h('b', { class: 'pl-nm' }, p.name),
      h('small', { class: 'pl-ch' }, !song ? '곡 선택 대기' : has ? (p.chartLabel || '난이도 선택 중') : '이 곡이 없어요'),
      h('div', { class: 'st' }, h('em', { class: busy ? 'pl' : rd ? 'rd' : has === false ? 'no' : '' }, busy ? '● PLAYING' : has === false ? '곡 없음' : p.ready ? 'READY' : '대기'),
        isHost && p.uid !== CLOUD.user.uid ? h('button', { class: 'mp-give' + (MP.giveArm === p.uid ? ' arm' : ''), onclick: () => mpGiveHost(p) }, MP.giveArm === p.uid ? '정말 넘길까요?' : '방장 넘기기') : null));
  });
  for (let i = act.length; i < MP_MAX; i++) rows.push(h('div', { class: 'mp-pl empty' }, h('span', { class: 'pl-no' }, 'P' + (i + 1)), h('div', { class: 'av' }, '＋'), h('b', { class: 'pl-nm' }, '비어 있음'), h('small', { class: 'pl-ch' }, '초대 링크로 친구를 불러요')));
  const grp = song ? mpGroupOf(song.key) : null;
  mpSetBg(grp);
  if (grp && S.preview && MP.pvOff !== grp.gid && MP.phase === 'room' && !MP.pick) previewFor(grp); else if (!grp && PV.playing) previewStop();
  const hero = h('div', { class: 'mp-hero' + (song ? '' : ' empty') },
    h('div', { class: 'mp-hj jacket', 'data-jg': grp ? grp.gid : '' }, h('span', null, song ? song.title.slice(0, 1).toUpperCase() : '♪')),
    h('div', { class: 'mp-hi' }, h('small', null, 'SONG'),
      song ? [h('h2', null, song.title), h('p', null, song.artist || '—')] : h('h2', { class: 'none' }, isHost ? '곡을 골라 주세요' : '방장이 곡을 고르는 중…'),
      song ? h('div', { class: 'mp-chips' }, song.len ? h('em', null, '♪ ' + fmtLen(song.len)) : null, grp && grp.bpm ? h('em', null, 'BPM ' + Math.round(grp.bpm)) : null, grp ? h('em', null, groupKeys(grp).map(k => k + 'K').join(' · ')) : null) : null,
      h('div', { class: 'mp-hbtns' },
        isHost ? h('button', { class: 'btn pri', onclick: () => { MP.pick = true; mpRender(); } }, song ? '곡 변경' : '곡 선택') : null,
        grp ? h('button', { class: 'btn mp-pvbtn', onclick: () => mpPvToggle(grp) }, PV.playing ? '■ 미리듣기 끄기' : '♪ 미리듣기') : null)));
  let mine = null;
  if (song && me) {
    if (mpHas(me, song.key)) {
      const cs = mpChartsFor(song.key);
      mine = h('div', { class: 'mp-mine' }, h('small', null, '내 난이도 (곡만 같으면 서로 달라도 돼요)'),
        h('div', { class: 'mp-diffs' }, cs.map(c => h('button', { class: 'df' + (me.chartId === c.id ? ' on' : ''), onclick: () => mpSetChart(c) }, h('small', null, c.keys + 'K · ' + (c.version || '')), h('b', null, lvTxt(c))))),
        h('button', { class: 'mp-ready' + (me.ready ? ' on' : ''), disabled: !me.chartId, onclick: mpToggleReady }, me.ready ? '준비 취소' : '준비 완료'));
    } else mine = h('div', { class: 'mp-mine miss' }, h('b', null, '이 곡이 내 기기에 없어요'), h('p', null, '"' + song.title + '"' + (song.artist ? ' — ' + song.artist : '') + (song.len ? ' (' + fmtLen(song.len) + ')' : '') + ' 의 같은 .osz 파일을 불러오면 자동으로 참가할 수 있어요.'),
      h('button', { class: 'btn pri', onclick: () => $('#file').click() }, '＋ .osz 불러오기'));
  }
  const holders = song ? act.filter(p => mpHas(p, song.key)) : [], allReady = !!song && holders.length >= 1 && holders.every(p => p.ready);
  const canStart = allReady && !!(me && me.ready) && !MP.rtErr && !round;
  const foot = h('div', { class: 'mp-foot' },
    h('span', { class: 'mp-stat' + (allReady ? ' ok' : '') }, MP.rtErr ? '실시간 서버 오류: ' + MP.rtErr : round ? (round.countdown ? '곧 라운드가 시작돼요' : '다른 사람들이 플레이 중이에요. 끝나면 시작할 수 있어요') : !song ? '곡이 정해지면 시작할 수 있어요' : allReady ? (isHost ? '전원 준비 완료! START를 눌러요' : '전원 준비 완료! 방장이 시작해요') : '곡을 가진 사람이 모두 준비하면 시작할 수 있어요'),
    isHost ? h('button', { class: 'btn pri', disabled: !canStart, onclick: mpStart }, 'START') : null);
  const view = h('div', { class: 'mp-screen' },
    mpHead('ROOM ' + MP.code, h('div', { class: 'mp-hbtn' }, h('button', { class: 'btn', onclick: mpCopyLink }, '초대 링크 복사'), h('button', { class: 'gp-exit', onclick: mpLeave }, '나가기'))),
    h('div', { class: 'mp-body' },
      hero,
      h('div', { class: 'mp-players' }, round ? h('div', { class: 'mp-live' }, h('i', null), h('b', null, round.countdown ? '곧 시작' : '플레이 중'), h('span', null, round.parts.includes(CLOUD.user.uid) ? '' : '이번 라운드가 끝나면 같이 할 수 있어요 (' + round.done + '/' + round.parts.length + ' 완료)')) : null, h('h3', null, 'PLAYERS ', h('b', null, act.length + '/' + MP_MAX)), h('div', { class: 'mp-plg' }, rows)),
      h('div', { class: 'mp-side' }, mine, foot)));
  if (MP.pick) view.append(mpPicker(act));
  setTimeout(() => mpPaintJackets(view), 0);
  return view;
}
function mpPicker(act) {
  const gm = _gm();
  const items = (MP.lib || []).map(e => ({ e, g: gm.get(e.gid), miss: act.filter(p => !mpHas(p, e.key)).length })).sort((a, b) => a.miss - b.miss || a.e.title.localeCompare(b.e.title, 'ko'));
  const q = h('input', { class: 'mp-code', placeholder: '곡 검색', style: { width: '100%' } });
  const cur = MP.room && MP.room.song && MP.room.song.key;
  const list = h('div', { class: 'mp-plist' }, items.map(({ e, g, miss }) => {
    const len = g && g.charts[0] ? getLen(g.charts[0]) : 0;
    return h('div', { class: 'mp-pi' + (cur === e.key ? ' cur' : ''), 'data-q': (e.title + ' ' + e.artist).toLowerCase(), onclick: () => mpPickSong(e) },
      h('div', { class: 'jk', 'data-jg': e.gid, style: '--sh:' + mpHue(e.title) }, h('span', null, e.title.slice(0, 1).toUpperCase())),
      h('div', { class: 'pick' }, h('b', null, e.title), h('small', null, (e.artist || '—') + (len ? ' · ♪ ' + fmtLen(len) : ''))),
      h('em', { class: miss ? 'no' : 'ok' }, miss ? miss + '명 없음' : '전원 보유'),
      g ? h('button', { class: 'pvb', title: '미리듣기', onclick: ev => { ev.stopPropagation(); mpPvToggle(g); } }, '♪') : null);
  }));
  q.addEventListener('input', () => { const v = q.value.trim().toLowerCase(); $$('.mp-pi', list).forEach(b => b.classList.toggle('hidden', !!v && !b.dataset.q.includes(v))); });
  q.addEventListener('keydown', e => e.stopPropagation());
  const close = () => { MP.pick = false; mpRender(); };
  return h('div', { class: 'overlay mp-pick', onclick: e => { if (e.target === e.currentTarget) close(); } }, h('div', { class: 'box' }, h('div', { class: 'mp-ph' }, h('b', null, '곡 선택'), h('button', { class: 'btn', onclick: close }, '닫기')), q, list));
}
window.addEventListener('keydown', e => {
  if (G || !isShown('#mp') || isShown('#gp') || isShown('#opt') || isShown('#rec')) return;
  if (e.code === 'Escape') { e.preventDefault(); if (MP.pick) { MP.pick = false; mpRender(); } else if (!MP.code) closeMulti(); }
});
