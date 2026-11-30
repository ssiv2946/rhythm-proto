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
  try { const rt = await mpRt(); if (!MP.code || MP.liveUnsub) return; MP.liveUnsub = rt.onValue(liveRef(rt), s => { const v = s.val() || {}; for (const u in v) mpLiveIn(u, v[u], true); mpLiveChanged(); }); } catch (e) { MP.rtErr = e.message || String(e); mpRender(); }
}
/* 서버(RTDB)와 직접 연결(WebRTC) 양쪽에서 들어오는 실시간 기록을 하나로 합침 — 더 새 것만 채택 */
function mpLiveIn(uid, r, quiet) {
  if (!r || typeof r !== 'object') return; const c = MP.live[uid];
  if (c && (c.rd > r.rd || (c.rd === r.rd && (c.ts || 0) > (r.ts || 0)))) return;
  MP.live[uid] = r; if (!quiet) mpLiveChanged();
}
function mpStopLive() { if (MP.liveUnsub) { try { MP.liveUnsub(); } catch (e) {} } MP.liveUnsub = null; MP.live = {}; clearInterval(MP.tick); MP.round = undefined; MP.phase = 'room'; }
/* 내 실시간 점수 지우기 (방 나갈 때) + 연결이 끊기면 서버가 알아서 지우도록 예약 */
function mpClearLive(code, uid) {
  if (!code || !uid || !MP.rt || !MP.rt.remove) return Promise.resolve();
  try { return Promise.resolve(MP.rt.remove(MP.rt.ref(MP.rt.db, 'live/' + code + '/' + uid))).catch(() => {}); } catch (e) { return Promise.resolve(); }
}
function mpArmDisconnect(rt, uid) { try { if (rt.onDisconnect) rt.onDisconnect(liveRef(rt, uid)).remove(); } catch (e) {} }
let liveTimer = 0;
function mpLiveChanged() { if (liveTimer) return; liveTimer = setTimeout(() => { liveTimer = 0; if (typeof mpOppIngest === 'function') mpOppIngest(); mpHudRender(); if (isShown('#mp')) mpRender(); }, 150); }

/* ---------- 시작 (방장) ---------- */
async function mpStart() {
  const R = MP.room, song = R && R.song, me = mpMe(); if (!song || !me || !me.ready || !mpIsHost()) return; if (mpRound()) return toast('아직 플레이 중인 사람이 있어요');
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
  fb().fs.updateDoc(pdoc(MP.code, uid), { ready: false, pl: true, plRd: cr.n }).catch(() => {});      // 결과 화면에 머무는 사람이 다음 라운드에 끌려 들어가지 않게 + 플레이 중 표시
  const rec0 = { sc: 0, cb: 0, mc: 0, pg: 0, dn: 0, nm: myName(), lb: chartLabel(c), rd: cr.n, rn: S.random || 'none', ev: '', ts: mpNow() };
  rt.set(liveRef(rt, uid), rec0).catch(() => {}); mpLiveIn(uid, rec0); rtcBroadcast(rec0);
  mpArmDisconnect(rt, uid);
  show('#mp', false); show('#home', false); show('#select', false);
  startSong(c, { mp: { startAt: cr.startAt, round: cr.n, code: MP.code } });
}
function mpGameStarted() { MP.hudMeasured = undefined; clearInterval(MP.tick); mpHudShow(true); MP.tick = setInterval(mpHudTick, 200); mpHudTick(); }

/* ---------- 플레이 중 ---------- */
const MP_OPP_DELAY_P2P = 380;   // 직접 연결일 때는 지연이 짧아서 더 바짝 따라가도 됨
const MP_OPP_DELAY = 900;      // 상대 패널은 이만큼(ms) 늦춰 보여줘서, 상대 판정 데이터가 도착한 뒤에 노트가 판정선을 지나게 함
function mpEvents(g, t) {          // 최근 4초 안에 처리된 내 노트를 "시간.레인.판정" 문자열로 (받는 쪽은 같은 노트에 덮어쓰기만 하므로 중복·유실에 안전)
  if (!g.mpN) { g.mpN = g.notes.slice().sort((a, b) => a.t - b.t); g.mpI = 0; }
  const a = g.mpN; while (g.mpI < a.length && a[g.mpI].t < t - 4200) g.mpI++;
  const out = [];
  for (let i = g.mpI; i < a.length && a[i].t < t + 400; i++) {
    const n = a[i]; if (n.state === 'pending') continue;
    const pc = n.state === 'missed' || n.state === 'broken' ? 0 : Math.round((n.pc === undefined ? 100 : n.pc) / 10);
    out.push(Math.round(n.t).toString(36) + '.' + n.lane + '.' + pc.toString(36));
  }
  return out.join(',');
}
function mpPush(g, ts) {
  const now = performance.now(), direct = rtcAllOpen();
  if (now - MP.lastPush < (direct ? 120 : 500) || !MP.rt) return;     // 직접 연결이면 빠르게(0.12초), 서버 경유면 0.5초마다
  const sc = g.total ? Math.round(g.sumPct / g.total * 10000) : 0, pg = g.total ? Math.round(g.done / g.total * 100) : 0;
  const ev = g.paused ? '' : mpEvents(g, nowT()), sig = sc + '|' + g.combo + '|' + pg + '|' + ev;
  MP.lastPush = now; if (sig === MP.lastSig) return; MP.lastSig = sig;
  const alone = !MP.curRound || !MP.curRound.parts.some(u => u !== CLOUD.user.uid);   // 같이 하는 사람이 없으면(멀티 방에서 혼자 플레이) 실시간 서버 전송은 필요 없음
  const rec = { sc, cb: g.combo, mc: g.maxCombo, pg, dn: 0, nm: myName(), lb: chartLabel(g.chart), rd: g.mp.round, rn: S.random || 'none', ev, sp: Math.round(nowT()), ts: mpNow() };
  mpLiveIn(CLOUD.user.uid, rec);                                       // 내 기록은 서버를 거치지 않고 바로 내 화면에 반영
  rtcBroadcast(rec);                                                   // 열려 있는 직접 연결로는 항상 전송
  if (!direct && !alone) MP.rt.set(liveRef(MP.rt, CLOUD.user.uid), rec).catch(() => {});   // 전원과 직접 연결이 아니면 서버(RTDB)로도
}
function mpEscape() {
  const t = performance.now();
  if (t - MP.escT < 1600) { MP.escT = 0; mpForfeitNow(); return; }
  MP.escT = t; toast('멀티 중에는 일시정지가 없어요. 한 번 더 누르면 포기하고 나가요');
}
function mpOnFinish(res, g, forfeit) {
  if (typeof previewStop === 'function') previewStop(true);
  clearInterval(MP.tick); mpHudShow(false);
  const uid = CLOUD.user.uid;
  const recF = { sc: res.score, cb: 0, mc: res.maxCombo, pg: 100, dn: 1, ff: forfeit ? 1 : 0, rate: Math.round(res.rate * 100) / 100, gr: res.grade, cn: res.total, pf: !forfeit && res.perfect ? 1 : 0, fc: !forfeit && res.full ? 1 : 0, nm: myName(), lb: chartLabel(g.chart), rd: g.mp.round, ts: mpNow() };
  mpLiveIn(uid, recF, true); rtcBroadcast(recF); mpRt().then(rt => rt.set(liveRef(rt, uid), recF)).catch(() => {});   // 결과는 서버에도 반드시 남김
  try { fb().fs.updateDoc(pdoc(MP.code, uid), { pl: false }).catch(() => {}); } catch (e) {}      // 플레이 끝 (방 목록·로비의 '플레이 중' 해제)
  MP.phase = 'result'; show('#mp'); mpRender();
}
function mpBackToRoom() { MP.phase = 'room'; mpRender(); }

/* ---------- 실시간 순위 표시 (플레이 화면) ---------- */
/* 플레이 화면에 표시되는 정확도와 같은 값: 지금까지 판정된 노트의 평균 (점수는 전체 노트 기준이라 따로) */
const mpRun = r => r.pg > 0 ? Math.min(100, r.sc / 100 / r.pg) : 100;
function mpRows() {
  const cr = MP.curRound; if (!cr) return [];
  return cr.parts.map(uid => {
    const l0 = MP.live[uid], p = MP.players.find(x => x.uid === uid), l = l0 && l0.rd === cr.n ? l0 : null;   // 지난 라운드 기록이 섞이지 않게 라운드가 같을 때만 씀
    return { uid, name: (l && l.nm) || (p && p.name) || '?', sc: l ? l.sc : 0, pg: l ? l.pg : 0, cb: l ? l.cb : 0, dn: l && l.dn, ff: l && l.ff, rate: l && l.rate, gr: l && l.gr, mc: l ? l.mc : 0, cn: l && l.cn, pf: l && l.pf, fc: l && l.fc, lb: l && l.lb, ts: l && l.ts, seen: !!l };
  }).sort((a, b) => b.sc - a.sc);
}
function mpHudShow(on) { show('#mpHud', on); show('#mpCount', false); if (on) { mpHudLayout(); mpOppStart(); } else mpOppStop(); }
function mpHudRender() {
  const el = $('#mpHud'); if (!el || el.classList.contains('hidden') || !MP.curRound) return;
  const rows = mpRows(), me = CLOUD.user && CLOUD.user.uid; el.innerHTML = '';
  mpOppTexts(rows);
  rows.forEach((r, i) => el.append(h('div', { class: 'mh-row' + (r.uid === me ? ' me' : '') + (r.dn ? ' dn' : '') + (i === 0 ? ' first' : '') },
    h('i', null, i + 1),
    h('div', { class: 'mh-nm' }, h('b', null, r.name), h('small', null, r.dn ? (r.ff ? '포기' : '완주') : (r.cb > 1 ? r.cb + ' COMBO' : r.pg + '%'))),
    h('span', null, fmtScore(r.sc)), h('s', { style: 'width:' + r.pg + '%' }))));
  if (rows.length > 1) { const [o, n] = rtcCount(); el.append(h('div', { class: 'mh-net' + (o === n ? ' ok' : '') }, o === n ? '● 직접 연결' : '○ 서버 경유' + (n ? ' (' + o + '/' + n + ')' : ''))); }
}
function mpHudTick() {
  if (MP.hudMeasured === undefined) MP.hudMeasured = setTimeout(() => { if (MP.oppRun && G && G.mp) { mpHudLayout(); mpOppStart(true); } }, 450);   // 순위표 실제 높이를 잰 뒤 상대 패널 위치를 한 번 더 맞춤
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
    h('small', null, (r.gr || '') + (r.rate !== undefined ? ' · ' + fmtAcc(r.rate) : '')), r.pf ? h('em', { class: 'mr-tag pf' }, 'PERFECT PLAY') : r.fc ? h('em', { class: 'mr-tag fc' }, 'FULL COMBO') : null, h('div', { class: 'mr-bar' }, h('u', null, i === 0 ? '1ST' : i === 1 ? '2ND' : '3RD')));
  const win = allDone && fin.length >= 2 && !fin[0].ff ? h('div', { class: 'mr-win' }, mpCrown(), h('small', null, 'WINNER'), h('b', null, fin[0].name)) : null;
  const podium = allDone && fin.length >= 2 ? h('div', { class: 'mr-podium n' + Math.min(3, fin.length) }, [1, 0, 2].filter(i => fin[i]).map(i => pod(fin[i], i))) : null;
  const list = rows.map((r, i) => h('div', { class: 'mr-row' + (r.uid === me ? ' me' : '') + (r.dn ? '' : ' wait'), style: '--gc:' + (GC[r.gr] || 'var(--a2)') },
    h('i', { class: 'rk' }, r.dn ? i + 1 : '–'),
    h('div', { class: 'mr-who' }, h('b', null, r.name, r.pf ? h('em', { class: 'mr-tag pf' }, 'PP') : r.fc ? h('em', { class: 'mr-tag fc' }, 'FC') : null), h('small', null, r.lb || '')),
    r.dn ? [
      h('div', { class: 'mr-gr' }, r.gr || '-'),
      h('div', { class: 'mr-sc' }, h('b', null, fmtScore(r.sc)),
        h('div', { class: 'mr-rate' }, h('u', { style: 'width:' + Math.min(100, r.rate || 0) + '%' })),
        h('small', null, (r.rate !== undefined ? fmtAcc(r.rate) : '') + ' · MAX COMBO ' + (r.mc || 0) + (r.cn ? ' / ' + r.cn : '')), r.ff ? h('em', { class: 'ff' }, '포기') : null)
    ] : h('div', { class: 'mr-wait' }, stale(r) ? '이탈' : '플레이 중', h('div', { class: 'mr-rate' }, h('u', { style: 'width:' + r.pg + '%' })))));
  return h('div', { class: 'mp-screen' },
    mpHead('RESULT', h('div', { class: 'mp-hbtn' }, h('button', { class: 'btn pri', onclick: mpBackToRoom }, '방으로 돌아가기'))),
    h('div', { class: 'mp-wrap top' }, h('div', { class: 'mr-box' },
      h('div', { class: 'mr-song' }, h('small', null, 'ROUND ' + (cr ? cr.n : '')), h('b', null, song ? song.title : '')),
      h('div', { class: 'mp-stat' + (allDone ? ' ok' : '') }, allDone ? '최종 순위 · 정확도 기준 100만점이라 난이도가 달라도 같은 기준이에요' : '다른 사람이 끝나길 기다리는 중…'),
      win, podium, h('div', { class: 'mr-list' }, list))));
}


/* ---------- 순위표 / 상대 패널 배치 ---------- */
function mpOppWanted() { return S.mpOpp === 'on' || (S.mpOpp === 'auto' && innerWidth >= 800 && innerHeight >= 340); }
/* 순위표·상대 패널 자리: 내 레인판 위치(가운데/왼쪽/오른쪽 정렬, 레인 폭 배율)에 따라 양옆 빈 공간을 계산해서 정한다.
   자동: 순위표는 왼쪽 공간, 상대 패널은 반대쪽. 한쪽만 넓으면 그쪽에 순위표 아래로 이어 붙임. 둘 다 좁으면 null → 작은 패널(기존 방식) */
function mpPlace() {
  const cr = MP.curRound, n = cr ? Math.max(1, cr.parts.length - 1) : 1, K = (G && G.K) || 4, L = calcLayout(Wd, Hd, K), gap = 10;
  const E = 8, EO = Math.round(clamp(Math.min(Wd, Hd * 1.6) * 0.022, 14, 30)), free = { left: L.left - E - gap, right: Wd - (L.left + L.pw) - gap - E };   // EO: 상대 패널만 화면 모서리에서 띄우는 여백      // 패널은 화면 좌우 끝에 붙이고, 내 레인판과 gap 만큼은 비워 둠
  const pb = $('#pauseBtn'), pr = pb && pb.offsetParent !== null ? pb.getBoundingClientRect() : null, tops = { left: 48, right: pr && pr.bottom > 60 ? Math.round(pr.bottom + 8) : 72 };   // 오른쪽은 점수·일시정지 버튼 아래부터
  const ok = sd => free[sd] >= 120, oth = sd => sd === 'left' ? 'right' : 'left', zoom = (S.mpRankScale || 100) / 100;
  const pick = (v, d) => { let sd = v === 'left' || v === 'right' ? v : d; if (!ok(sd)) sd = ok(oth(sd)) ? oth(sd) : null; return sd; };
  const hs = S.mpRank ? pick(S.mpRankPos, ok('left') ? 'left' : 'right') : null;
  const os = pick(S.mpOppPos, hs && ok(oth(hs)) ? oth(hs) : (hs || (ok('right') ? 'right' : 'left')));
  const hud = $('#mpHud'), hudH = ((hud && hud.offsetHeight) || (n + 1) * 57 + 24) * zoom;
  const place = { L, gap, free, hud: null, opp: null };
  if (hs) { const w = Math.min(250 * zoom, free[hs]) / zoom; place.hud = { side: hs, w, top: tops[hs], x: hs === 'right' ? Wd - E - w * zoom : E, h: hudH }; }
  if (os && S.mpOppNotes && Hd >= 340) {
    const fit = (w, top) => {
      const areaH = Hd - top - EO, maxW = 250 * (S.mpOppScale || 100) / 100;
      const mk = cols => { const rows = Math.ceil(n / cols), cw = Math.floor(Math.min(maxW, (w - gap * (cols - 1)) / cols)), ch = Math.floor(Math.min(640, (areaH - gap * (rows - 1)) / rows)); return { cols, cw, ch, gap, top, cvW: cw - 16, cvH: ch - 92, bw: cols * cw + gap * (cols - 1) }; };
      let r = mk(1);                                       // 넓은 세로 패널을 먼저, 높이가 모자랄 때만 2열
      if (n > 1 && r.cvH < 130 && w >= 2 * 150 + gap) { const r2 = mk(2); if (r2.cvH > r.cvH) r = r2; }
      return r.cw >= 110 && r.cvH >= 80 ? r : null;
    };
    const stacked = place.hud && place.hud.side === os, base = tops[os] + (os === 'left' ? 4 : 0);
    let f = fit(free[os] - (EO - E), base + (stacked ? place.hud.h + 8 : EO - 4)), x = null;
    if (f) x = os === 'right' ? Wd - EO - f.bw : EO;
    else if (stacked) {      // 순위표 아래에 안 들어가면 순위표 옆(레인판 쪽)으로 나란히
      const hw = place.hud.w * zoom + gap; f = fit(free[os] - hw, base);
      if (f) x = os === 'right' ? Wd - E - hw - f.bw : E + hw;
    }
    if (f) place.opp = Object.assign({ side: os, x }, f);
  }
  return place;
}
function mpHudLayout() {
  const hud = $('#mpHud'), op = $('#mpOpp'), L = $('#mpL'), R = $('#mpR'); if (!hud || !op) return;
  const pl = mpPlace(), zoom = (S.mpRankScale || 100) / 100;
  if (pl.hud) {      // 내 레인판 바로 옆에 붙여서 (zoom을 쓰므로 좌표는 배율로 나눔)
    L.append(hud); hud.style.cssText = 'position:fixed;left:' + pl.hud.x / zoom + 'px;top:' + pl.hud.top / zoom + 'px;width:' + pl.hud.w + 'px;zoom:' + zoom + ';';
  } else {           // 양옆이 모두 좁으면 예전처럼 구석 열에
    (S.mpRankPos === 'right' ? R : L).append(hud); hud.style.cssText = 'zoom:' + zoom + ';';
  }
  hud.style.display = S.mpRank ? '' : 'none';
  if (!pl.opp) (S.mpOppPos === 'right' ? R : L).append(op); else L.append(op);
  op.style.display = mpOppWanted() ? '' : 'none'; op.style.opacity = (S.mpOppAlpha || 85) / 100;
}
function mpOppStart(keep) {
  const old = keep ? MP.opp : null; mpOppStop(); const cr = MP.curRound, box = $('#mpOpp'); if (!cr || !box) return;
  const me = CLOUD.user.uid; box.innerHTML = ''; MP.opp = {};
  if (!mpOppWanted()) return;
  const ids = cr.parts.filter(u => u !== me), pl = mpPlace(), big = S.mpOppNotes ? pl.opp : null, dpr = Math.min(2, window.devicePixelRatio || 1);
  if (big) { box.className = 'big'; box.style.cssText = 'position:fixed;left:' + big.x + 'px;top:' + big.top + 'px;display:grid;grid-template-columns:repeat(' + big.cols + ',' + big.cw + 'px);gap:' + big.gap + 'px;align-items:start;max-width:none;'; }
  else { box.className = ''; box.style.cssText = pl.hud ? 'position:fixed;left:' + pl.hud.x + 'px;top:' + (pl.hud.top + pl.hud.h + 8) + 'px;' : ''; }   // 작은 패널은 순위표가 놓인 자리 바로 아래로
  const sc = (S.mpOppScale || 100) / 100 * (innerHeight < 500 ? 0.75 : 1), W = big ? big.cvW : Math.round(124 * sc), H = big ? big.cvH : Math.round(176 * sc);
  if (!big) box.style.maxWidth = ((W + 16) * 2 + 8) + 'px';
  ids.forEach(uid => {
    const o = MP.opp[uid] = { uid, ev: {}, chart: null, notes: null, label: '', rn: 'none', w: W, h: H, dpr, i0: 0, cb: 0, hue: mpHue(uid), flash: {} };
    const ol = old && old[uid]; if (ol) Object.assign(o, { ev: ol.ev, chart: ol.chart, notes: ol.notes, label: ol.label, rn: ol.rn, K: ol.K, cb: ol.cb, d: ol.d });
    o.cv = h('canvas', { class: 'mo-cv' }); o.cv.width = W * dpr; o.cv.height = H * dpr; o.cv.style.width = W + 'px'; o.cv.style.height = H + 'px'; o.cx = o.cv.getContext('2d');
    o.nm = h('b'); o.rk = h('i'); o.sc = h('span'); o.ft = h('div', { class: 'mo-f' }); o.tg = h('em'); o.ss = h('b'); o.df = h('u'); o.sx = h('div', { class: 'mo-x' }, o.tg, h('small', null, 'SCORE'), o.ss, o.df);
    o.el = h('div', { class: 'mo' + (S.mpOppNotes ? '' : ' txt') + (big ? ' big' : '') + (W < 150 ? ' narrow' : ''), style: 'width:' + (W + 16) + 'px;--ph:' + o.hue }, h('div', { class: 'mo-h' }, o.rk, o.nm, o.sc), S.mpOppNotes ? o.cv : null, o.ft, S.mpOppNotes ? o.sx : null);
    box.append(o.el);
  });
  MP.oppRun = true; MP.oppT = 0; mpOppLoop();
}
window.addEventListener('resize', () => { if (MP.oppRun) { clearTimeout(MP.oppRz); MP.oppRz = setTimeout(() => { if (MP.oppRun && G && G.mp) { mpHudLayout(); mpOppStart(true); } }, 250); } });
function mpOppStop() { MP.oppRun = false; if (MP.oppRaf) cancelAnimationFrame(MP.oppRaf); MP.oppRaf = 0; MP.opp = null; const b = $('#mpOpp'); if (b) b.innerHTML = ''; }
function mpOppResolve(o, cr) {
  const c = mpChartsFor(cr.key).find(x => chartLabel(x) === o.label) || null; o.chart = c; o.notes = null; if (!c) return;
  Promise.resolve(c.loadNotes ? c.loadNotes() : null).then(() => { if (o.chart !== c || !c.notes) return; o.K = c.keys; o.i0 = 0; o.notes = c.notes.map(n => ({ t: n.t, end: n.end || 0, lane: n.lane })).sort((a, b) => a.t - b.t); }).catch(() => {});
}
function mpOppIngest() {
  const cr = MP.curRound; if (!cr || !MP.opp) return;
  for (const uid in MP.opp) {
    const o = MP.opp[uid], l = MP.live[uid]; if (!l || l.rd !== cr.n) continue;
    if (l.lb && l.lb !== o.label) { o.label = l.lb; mpOppResolve(o, cr); }
    if (l.ts) { const lat = clamp(mpNow() - l.ts, 0, 3000); o.lat = o.lat === undefined ? lat : Math.max(lat, o.lat * 0.97 + lat * 0.03); }   // 상대 데이터가 도착하는 데 걸리는 시간(느린 쪽 위주)
    o.rn = l.rn || 'none'; o.cb = l.cb || 0;
    // 상대 곡 진행 위치(sp)를 받은 시각만큼 보정해 '지금 상대의 시간'을 알아내고, 내 시간과의 차이를 기억해 패널을 상대 기준으로 그림
    if (l.sp !== undefined && l.ts && G && G.mp) { const d = l.sp + (mpNow() - l.ts) - nowT(); if (Math.abs(d) < 2500) o.d = o.d === undefined ? d : o.d * 0.7 + d * 0.3; }
    if (l.ev) { const tn = performance.now(); (o.evT = o.evT || {}); l.ev.split(',').forEach(tok => { const p = tok.split('.'); if (p.length === 3) { const k = parseInt(p[0], 36) + '.' + p[1], v = parseInt(p[2], 36); if (o.ev[k] !== v) { o.ev[k] = v; o.evT[k] = tn; } } }); }
  }
}
function mpOppTexts(rows) {
  if (!MP.opp) return;
  rows.forEach((r, i) => { const o = MP.opp[r.uid]; if (!o) return;
    o.rk.textContent = i + 1; o.nm.textContent = r.name; o.sc.textContent = fmtAcc(mpRun(r));
    o.ss.textContent = fmtScore(r.sc); { const mm = rows.find(x => x.uid === CLOUD.user.uid), dd = mm ? r.sc - mm.sc : 0; o.df.textContent = mm ? (dd > 0 ? '+' : dd < 0 ? '-' : '±') + Math.abs(dd) : ''; o.df.className = dd > 0 ? 'up' : dd < 0 ? 'dn' : ''; } o.tg.textContent = o.K ? o.K + 'B' : ''; o.ft.style.setProperty('--pg', (r.dn ? 100 : r.pg) + '%'); o.ft.textContent = r.dn ? (r.ff ? '포기' : '완주') : (o.el.classList.contains('txt') ? (r.cb > 1 ? r.cb + ' COMBO' : r.pg + '%') : ''); o.el.classList.toggle('dn', !!r.dn); });
}
function mpOppLoop() {
  if (!MP.oppRun) return; MP.oppRaf = requestAnimationFrame(mpOppLoop);
  const now = performance.now(); if (now - MP.oppT < 33 || !G || !G.mp || G.paused || !S.mpOppNotes) return; MP.oppT = now;
  const base = nowT();
  for (const uid in MP.opp) {
    const o = MP.opp[uid];
    // 판정에 맞춤: 상대 데이터가 도착하는 데 걸리는 시간(측정값)만큼만 늦춰서, 노트가 판정선에 닿을 때 상대 판정이 같이 도착하게 함 (직접 연결이면 거의 0)
    const dl = S.mpOppSync === false ? 0 : clamp((o.lat !== undefined ? o.lat : (rtcAllOpen() ? MP_OPP_DELAY_P2P : MP_OPP_DELAY)) + 40, 0, 1500);
    mpOppDraw(o, base - dl + (o.d || 0));
  }
}
function mpOppDraw(o, t) {
  const c = o.cx, W = o.w, H = o.h, hue = o.hue || 200; c.setTransform(o.dpr, 0, 0, o.dpr, 0, 0); c.clearRect(0, 0, W, H);
  const bg = c.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, 'rgba(4,7,13,.94)'); bg.addColorStop(1, 'hsla(' + hue + ',55%,16%,.92)'); c.fillStyle = bg; c.fillRect(0, 0, W, H);
  const hide = o.rn && o.rn !== 'none' && o.rn !== 'mirror';
  if (!o.notes || hide) { c.fillStyle = 'rgba(255,255,255,.45)'; c.font = '700 11px ' + FF; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(hide ? '랜덤 사용 중' : o.label ? '채보 없음' : '대기 중', W / 2, H / 2); return; }
  const K = o.K, lw = W / K, jy = H * 0.84, win = Math.max(700, Math.min(2200, typeof approachMs === 'function' ? approachMs() : 1100)), pm = jy / win, nh = Math.max(4, lw * 0.28), mir = o.rn === 'mirror';
  for (let k = 0; k < K; k++) { if (k % 2) { c.fillStyle = 'rgba(255,255,255,.035)'; c.fillRect(k * lw, 0, lw, H); } }
  c.strokeStyle = 'rgba(255,255,255,.08)'; c.lineWidth = 1; for (let k = 1; k < K; k++) { c.beginPath(); c.moveTo(k * lw, 0); c.lineTo(k * lw, H); c.stroke(); }
  const grace = clamp((o.lat || 200) + 450, 650, 2200), pnow = performance.now();   // 판정선을 지난 뒤에도 상대 판정이 늦게 도착할 수 있어서 그만큼은 노트를 남겨 둠
  const arr = o.notes; while (o.i0 < arr.length && (arr[o.i0].end || arr[o.i0].t) < t - grace) o.i0++;
  const flashes = [];
  for (let i = o.i0; i < arr.length; i++) {
    const n = arr[i]; if (n.t > t + win + 60) break;
    const L = mir ? K - 1 - n.lane : n.lane, x = L * lw, y = jy - (n.t - t) * pm;
    const ek = Math.round(n.t) + '.' + L; let pc = o.ev[ek]; if (pc !== undefined && t < n.t - 12) pc = undefined;   // 판정 정보가 먼저 와도 노트가 판정선에 닿기 전엔 평범한 노트로 계속 내려오게
    if (pc === undefined) {
      const late = t > n.t + 12;     // 판정선을 지났는데 아직 상대 판정이 안 온 노트는 흐리게 (곧 도착하면 그 자리에서 판정 표시)
      if (late) c.globalAlpha = Math.max(0.12, 0.5 * (1 - (t - n.t) / grace));
      if (n.end) { const y2 = jy - (n.end - t) * pm; c.fillStyle = 'rgba(110,170,255,.45)'; c.fillRect(x + lw * .28, y2, lw * .44, y - y2); }
      c.fillStyle = L % 2 ? '#6ab7ff' : '#ffffff'; c.fillRect(x + 1.5, y - nh, lw - 3, nh); c.globalAlpha = 1;
    } else if (pc === 0) { c.fillStyle = 'rgba(255,70,90,.4)'; c.fillRect(x + 1.5, y - nh, lw - 3, nh); }
    else {
      const col = judgeColor({ pct: pc * 10, brk: false });
      if (n.end && t < n.end) { const y2 = jy - (n.end - t) * pm; c.fillStyle = col; c.globalAlpha = .55; c.fillRect(x + lw * .28, Math.max(0, y2), lw * .44, jy - Math.max(0, y2)); c.globalAlpha = 1; flashes.push([x, col, .5]); }
      const age = Math.min(t - n.t, pnow - ((o.evT && o.evT[ek]) || 0)); if (age >= 0 && age < 280) { c.globalAlpha = 1 - age / 280; c.fillStyle = col; c.fillRect(x + 1, jy - nh * 2.2 - age * 0.04, lw - 2, nh * 2.2); c.globalAlpha = 1; flashes.push([x, col, 1 - age / 280]); }
    }
  }
  flashes.forEach(([x, col, a]) => { const g = c.createLinearGradient(0, jy - H * .38, 0, jy); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, col); c.globalAlpha = .38 * a; c.fillStyle = g; c.fillRect(x, jy - H * .38, lw, H * .38); c.globalAlpha = 1; });
  // 콤보 (가운데 위)
  if (o.cb > 1) { c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = 'rgba(255,255,255,.55)'; c.font = '800 8px ' + FF; c.fillText('COMBO', W / 2, H * .25 - 16); c.fillStyle = 'rgba(255,255,255,.92)'; c.font = '900 ' + Math.round(W * .2) + 'px ' + FF; c.fillText(String(o.cb), W / 2, H * .25 + 6); }
  c.fillStyle = 'hsl(' + hue + ',85%,68%)'; c.shadowColor = 'hsl(' + hue + ',90%,60%)'; c.shadowBlur = 8; c.fillRect(0, jy, W, 2); c.shadowBlur = 0;
}
