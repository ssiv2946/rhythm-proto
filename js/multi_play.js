'use strict';
/* ===== 멀티플레이 2단계: 동시 시작 · 실시간 순위 · 결과 =====
   방 상태(곡·시작 시각·참가자)는 Firestore, 플레이 중 점수는 Realtime Database(1초에 한 번, 바뀔 때만)로 보내요.
   시작 시각은 서버 시계 기준이라 기기 시계가 달라도 같은 순간에 시작해요.
   점수는 '정확도 기준 100만점'이라 난이도·키 수가 달라도 공정하게 비교돼요. */
Object.assign(MP, { rt: null, rtP: null, off: 0, live: {}, round: undefined, phase: 'room', liveUnsub: null, lastPush: 0, lastSig: '', escT: 0, tick: 0, curRound: null });
const mpNow = () => Date.now() + (MP.off || 0);
const MP_COUNTDOWN = 8000, MP_STALE_LIVE = 20000;

/* ---------- Realtime Database ---------- */
function mpRt() {
  if (MP.rt) return Promise.resolve(MP.rt);
  if (window.FAKE_RT) { MP.rt = window.FAKE_RT; return Promise.resolve(MP.rt); }
  if (!MP.rtP) MP.rtP = (async () => {
    const cfg = window.FIREBASE_CONFIG || {}; if (!cfg.databaseURL) throw new Error('실시간 서버 주소(databaseURL)가 설정에 없어요');
    const m = await import('https://www.gstatic.com/firebasejs/' + FB_VER + '/firebase-database.js');
    const db = m.getDatabase(CLOUD.fb.app.getApp(), cfg.databaseURL);
    m.onValue(m.ref(db, '.info/serverTimeOffset'), s => { MP.off = s.val() || 0; });
    MP.rt = { db, ref: m.ref, set: m.set, onValue: m.onValue, remove: m.remove, onDisconnect: m.onDisconnect }; return MP.rt;
  })().catch(e => { MP.rtP = null; throw e; });
  return MP.rtP;
}
const liveRef = (rt, uid) => rt.ref(rt.db, 'live/' + MP.code + (uid ? '/' + uid : ''));
async function mpListenLive() {
  if (MP.liveUnsub) return;
  try { const rt = await mpRt(); if (!MP.code || MP.liveUnsub) return; MP.liveUnsub = rt.onValue(liveRef(rt), s => { MP.live = s.val() || {}; mpLiveChanged(); }); } catch (e) { MP.rtErr = e.message || String(e); mpRender(); }
}
function mpStopLive() { if (MP.liveUnsub) { try { MP.liveUnsub(); } catch (e) {} } MP.liveUnsub = null; MP.live = {}; clearInterval(MP.tick); MP.round = undefined; MP.phase = 'room'; }
/* 내 실시간 점수 지우기 (방 나갈 때) + 연결이 끊기면 서버가 알아서 지우도록 예약 */
function mpClearLive(code, uid) {
  if (!code || !uid || !MP.rt || !MP.rt.remove) return Promise.resolve();
  try { return Promise.resolve(MP.rt.remove(MP.rt.ref(MP.rt.db, 'live/' + code + '/' + uid))).catch(() => {}); } catch (e) { return Promise.resolve(); }
}
function mpArmDisconnect(rt, uid) { try { if (rt.onDisconnect) rt.onDisconnect(liveRef(rt, uid)).remove(); } catch (e) {} }
let liveTimer = 0;
function mpLiveChanged() { if (liveTimer) return; liveTimer = setTimeout(() => { liveTimer = 0; mpHudRender(); if (isShown('#mp')) mpRender(); }, 150); }

/* ---------- 시작 (방장) ---------- */
async function mpStart() {
  const R = MP.room, song = R && R.song, me = mpMe(); if (!song || !me || !me.ready || !mpIsHost()) return;
  try { await mpRt(); } catch (e) { return toast('실시간 서버에 연결하지 못했어요: ' + (e.message || e)); }
  const parts = MP.players.filter(p => mpActive(p) && mpHas(p, song.key) && p.ready && p.chartId).map(p => p.uid);
  try { await fb().fs.updateDoc(rdoc(MP.code), { round: (R.round || 0) + 1, startAt: mpNow() + MP_COUNTDOWN, parts, songKey: song.key, updatedAt: Date.now() }); } catch (e) { toast('시작하지 못했어요'); }
}
/* 방 문서가 바뀔 때마다 multi.js의 mpSync가 호출: 새 라운드가 시작됐는지 확인 */
function mpCheckRound() {
  const R = MP.room; if (!R) return;
  if (MP.round === undefined) { MP.round = R.round || 0; return; }
  if ((R.round || 0) <= MP.round) return;
  MP.round = R.round; MP.curRound = { n: R.round, startAt: R.startAt, parts: R.parts || [], key: R.songKey };
  const uid = CLOUD.user.uid, me = mpMe();
  if (!MP.curRound.parts.includes(uid) || !me) { toast('다른 사람들의 라운드가 시작됐어요 (관전)'); return; }
  const c = mpChartsFor(R.songKey).find(x => x.id === me.chartId);
  if (!c) return toast('내 난이도를 찾지 못했어요');
  mpBeginRound(c);
}
async function mpBeginRound(c) {
  const rt = await mpRt(), cr = MP.curRound, uid = CLOUD.user.uid;
  MP.phase = 'play'; MP.lastSig = ''; MP.lastPush = 0; MP.pick = false;
  fb().fs.updateDoc(pdoc(MP.code, uid), { ready: false }).catch(() => {});      // 결과 화면에 머무는 사람이 다음 라운드에 끌려 들어가지 않게
  rt.set(liveRef(rt, uid), { sc: 0, cb: 0, mc: 0, pg: 0, dn: 0, nm: myName(), lb: chartLabel(c), rd: cr.n, ts: mpNow() }).catch(() => {});
  mpArmDisconnect(rt, uid);
  show('#mp', false); show('#home', false); show('#select', false);
  startSong(c, { mp: { startAt: cr.startAt, round: cr.n, code: MP.code } });
}
function mpGameStarted() { clearInterval(MP.tick); mpHudShow(true); MP.tick = setInterval(mpHudTick, 200); mpHudTick(); }

/* ---------- 플레이 중 ---------- */
function mpPush(g) {
  const now = performance.now(); if (now - MP.lastPush < 1000 || !MP.rt) return;
  const sc = g.total ? Math.round(g.sumPct / g.total * 10000) : 0, pg = g.total ? Math.round(g.done / g.total * 100) : 0, sig = sc + '|' + g.combo + '|' + pg;
  MP.lastPush = now; if (sig === MP.lastSig) return; MP.lastSig = sig;
  const uid = CLOUD.user.uid;
  MP.rt.set(liveRef(MP.rt, uid), { sc, cb: g.combo, mc: g.maxCombo, pg, dn: 0, nm: myName(), lb: chartLabel(g.chart), rd: g.mp.round, ts: mpNow() }).catch(() => {});
}
function mpEscape() {
  const t = performance.now();
  if (t - MP.escT < 1600) { MP.escT = 0; mpForfeitNow(); return; }
  MP.escT = t; toast('멀티 중에는 일시정지가 없어요. 한 번 더 누르면 포기하고 나가요');
}
function mpOnFinish(res, g, forfeit) {
  clearInterval(MP.tick); mpHudShow(false);
  const uid = CLOUD.user.uid;
  mpRt().then(rt => rt.set(liveRef(rt, uid), { sc: res.score, cb: 0, mc: res.maxCombo, pg: 100, dn: 1, ff: forfeit ? 1 : 0, rate: Math.round(res.rate * 100) / 100, gr: res.grade, pf: res.perfect ? 1 : 0, fc: res.full ? 1 : 0, nm: myName(), lb: chartLabel(g.chart), rd: g.mp.round, ts: mpNow() })).catch(() => {});
  MP.phase = 'result'; show('#mp'); mpRender();
}
function mpBackToRoom() { MP.phase = 'room'; mpRender(); }

/* ---------- 실시간 순위 표시 (플레이 화면) ---------- */
function mpRows() {
  const cr = MP.curRound; if (!cr) return [];
  return cr.parts.map(uid => { const l = MP.live[uid], p = MP.players.find(x => x.uid === uid); return { uid, name: (l && l.nm) || (p && p.name) || '?', sc: l && l.rd === cr.n ? l.sc : 0, pg: l && l.rd === cr.n ? l.pg : 0, cb: l && l.rd === cr.n ? l.cb : 0, dn: l && l.rd === cr.n && l.dn, ff: l && l.ff, rate: l && l.rate, gr: l && l.gr, mc: l && l.mc, lb: l && l.lb, ts: l && l.ts, seen: !!(l && l.rd === cr.n) }; })
    .sort((a, b) => b.sc - a.sc);
}
function mpHudShow(on) { show('#mpHud', on); show('#mpCount', false); }
function mpHudRender() {
  const el = $('#mpHud'); if (!el || el.classList.contains('hidden') || !MP.curRound) return;
  const rows = mpRows(), me = CLOUD.user && CLOUD.user.uid; el.innerHTML = '';
  rows.forEach((r, i) => el.append(h('div', { class: 'mh-row' + (r.uid === me ? ' me' : '') + (r.dn ? ' dn' : '') + (i === 0 ? ' first' : '') },
    h('i', null, i + 1),
    h('div', { class: 'mh-nm' }, h('b', null, r.name), h('small', null, r.dn ? (r.ff ? '포기' : '완주') : (r.cb > 1 ? r.cb + ' COMBO' : r.pg + '%'))),
    h('span', null, fmtScore(r.sc)), h('s', { style: 'width:' + r.pg + '%' }))));
}
function mpHudTick() {
  const g = G; if (!g || !g.mp) return clearInterval(MP.tick);
  const left = (g.mp.startAt - mpNow()) / 1000, c = $('#mpCount');
  if (left > 0.05) { c.textContent = Math.ceil(left); c.classList.remove('hidden'); } else c.classList.add('hidden');
  mpHudRender();
}

/* ---------- 결과 화면 ---------- */
function mpResultView() {
  const cr = MP.curRound, rows = mpRows(), me = CLOUD.user.uid, song = MP.room && MP.room.song;
  const stale = r => !r.dn && (!r.seen || mpNow() - (r.ts || 0) > MP_STALE_LIVE);
  const allDone = rows.length && rows.every(r => r.dn || stale(r));
  const GC = { S: '#ffe066', A: '#ff9ad1', B: '#7fd6ff', C: '#a6f0a0', D: '#b9b5c8' };
  const fin = rows.filter(r => r.dn);
  const pod = (r, i) => h('div', { class: 'mr-pod p' + (i + 1) + (r.uid === me ? ' me' : ''), style: '--gc:' + (GC[r.gr] || '#fff') },
    h('div', { class: 'mr-av' }, (r.name || '?').slice(0, 1).toUpperCase(), h('em', null, i + 1)),
    h('b', { class: 'mr-pn' }, r.name), h('span', { class: 'mr-ps' }, fmtScore(r.sc)),
    h('small', null, (r.gr || '') + (r.rate !== undefined ? ' · ' + r.rate.toFixed(2) + '%' : '')), h('div', { class: 'mr-bar' }, h('u', null, i === 0 ? '1ST' : i === 1 ? '2ND' : '3RD')));
  const podium = allDone && fin.length >= 2 ? h('div', { class: 'mr-podium n' + Math.min(3, fin.length) }, [1, 0, 2].filter(i => fin[i]).map(i => pod(fin[i], i))) : null;
  const list = rows.map((r, i) => h('div', { class: 'mr-row' + (r.uid === me ? ' me' : '') + (r.dn ? '' : ' wait'), style: '--gc:' + (GC[r.gr] || 'var(--a2)') },
    h('i', { class: 'rk' }, r.dn ? i + 1 : '–'),
    h('div', { class: 'mr-who' }, h('b', null, r.name), h('small', null, r.lb || '')),
    r.dn ? [
      h('div', { class: 'mr-gr' }, r.gr || '-'),
      h('div', { class: 'mr-sc' }, h('b', null, fmtScore(r.sc)),
        h('div', { class: 'mr-rate' }, h('u', { style: 'width:' + Math.min(100, r.rate || 0) + '%' })),
        h('small', null, (r.rate !== undefined ? r.rate.toFixed(2) + '%' : '') + ' · MAX COMBO ' + (r.mc || 0)), r.ff ? h('em', { class: 'ff' }, '포기') : null)
    ] : h('div', { class: 'mr-wait' }, stale(r) ? '이탈' : '플레이 중', h('div', { class: 'mr-rate' }, h('u', { style: 'width:' + r.pg + '%' })))));
  return h('div', { class: 'mp-screen' },
    mpHead('RESULT', h('div', { class: 'mp-hbtn' }, h('button', { class: 'btn pri', onclick: mpBackToRoom }, '방으로 돌아가기'))),
    h('div', { class: 'mp-wrap top' }, h('div', { class: 'mr-box' },
      h('div', { class: 'mr-song' }, h('small', null, 'ROUND ' + (cr ? cr.n : '')), h('b', null, song ? song.title : '')),
      h('div', { class: 'mp-stat' + (allDone ? ' ok' : '') }, allDone ? '최종 순위 · 정확도 기준 100만점이라 난이도가 달라도 같은 기준이에요' : '다른 사람이 끝나길 기다리는 중…'),
      podium, h('div', { class: 'mr-list' }, list))));
}
