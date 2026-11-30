'use strict';
/* ===== Google 로그인 + Firebase(Firestore) 기록 동기화 =====
   firebase-config.js가 비어 있으면 아무 것도 하지 않아요. (곡 파일은 절대 올리지 않고 점수 기록만 저장) */
const CLOUD = { on: false, user: null, records: {}, busy: false, err: '', fb: null };
const FB_VER = '10.14.1';

function chartKey(c) {
  if (c.key) return c.key;
  const n = c.notes ? c.notes.length : c.noteCount;   // 내장 채보는 노트를 늦게 읽으므로 목록(manifest)의 노트 수로 대신함
  if (!n) return '';
  const s = [c.title, c.artist || '', c.version, c.keys, n].join('|');
  let a = 5381, b = 52711;
  for (let i = 0; i < s.length; i++) { const k = s.charCodeAt(i); a = (a * 33) ^ k; b = (b * 31 + k) | 0; }
  const key = 'c' + (a >>> 0).toString(36) + (b >>> 0).toString(36);
  if (c.notes) c.key = key;
  return key;
}

async function cloudInit() {
  const cfg = window.FIREBASE_CONFIG;
  if (!cfg || !cfg.apiKey || !cfg.projectId) return;
  try {
    const base = 'https://www.gstatic.com/firebasejs/' + FB_VER + '/';
    const [app, auth, fs] = await Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-firestore.js')]);
    const a = app.initializeApp(cfg), au = auth.getAuth(a), db = fs.getFirestore(a);
    CLOUD.fb = { app, auth, fs, au, db }; CLOUD.on = true;
    auth.onAuthStateChanged(au, async u => {
      if (CLOUD.unsub) { try { CLOUD.unsub(); } catch (e) {} CLOUD.unsub = null; }
      CLOUD.user = u || null; CLOUD.records = {};
      if (u) { await cloudLoad(); cloudWatch(); }
      if (typeof onAuthChanged === 'function') onAuthChanged();
    });
    if (typeof onAuthChanged === 'function') onAuthChanged();
  } catch (e) { CLOUD.on = false; CLOUD.err = String(e && e.message || e); }
}

async function cloudLogin() {
  if (!CLOUD.on) return toast('로그인 설정이 아직 없어요');
  const { auth, au } = CLOUD.fb, p = new auth.GoogleAuthProvider();
  try { await auth.signInWithPopup(au, p); }
  catch (e) {
    const c = e && e.code || '';
    if (c === 'auth/popup-blocked') { try { await auth.signInWithRedirect(au, p); } catch (e2) { toast('로그인에 실패했어요'); } }
    else if (c !== 'auth/popup-closed-by-user' && c !== 'auth/cancelled-popup-request') toast('로그인에 실패했어요 (' + c + ')');
  }
}
async function cloudLogout() { if (CLOUD.on) { try { await CLOUD.fb.auth.signOut(CLOUD.fb.au); toast('로그아웃했어요'); } catch (e) {} } }

/* 로그인 직후: 서버 기록 ↔︎ 이 기기 기록 합치기 (더 높은 점수 우선) */
async function cloudLoad() {
  const { fs, db } = CLOUD.fb, uid = CLOUD.user.uid;
  try {
    const snap = await fs.getDocs(fs.collection(db, 'users', uid, 'records'));
    snap.forEach(d => { CLOUD.records[d.id] = d.data(); });
    cloudApplyRecords();   // 서버 → 기기
    // 기기 → 서버 (서버에 없거나 더 높은 기록)
    const ups = [];
    for (const [id, l] of Object.entries(BEST)) {
      if (!l.key || !l.title) continue;
      const r = CLOUD.records[l.key];
      if (!r || l.score > r.score) ups.push(cloudPut(l.key, l, r ? 0 : (l.plays || 0)));
    }
    await Promise.all(ups); saveBest();
  } catch (e) { CLOUD.err = String(e && e.message || e); toast('기록을 불러오지 못했어요'); }
}

/* 서버 기록을 이 기기의 채보 기록(BEST)에 반영: 더 높은 점수·더 많은 플레이 횟수가 이김. 바뀐 게 있으면 true
   (이 기기에 없는 곡의 기록은 CLOUD.records에만 남고, 나중에 그 곡을 불러오면 반영됨) */
function cloudApplyRecords() {
  if (!CLOUD.user) return false;
  const byKey = new Map(); for (const c of [...demoCharts, ...builtinCharts, ...userCharts]) { const k = chartKey(c); if (k) byKey.set(k, c); }
  let changed = false;
  for (const [k, r] of Object.entries(CLOUD.records)) {
    const c = byKey.get(k); if (!c || !r || typeof r.score !== 'number') continue;
    const l = BEST[c.id];
    if (!l || r.score > l.score) { BEST[c.id] = Object.assign({}, l, r, { key: k, plays: Math.max((l && l.plays) || 0, r.plays || 0) }); changed = true; }
    else if ((r.plays || 0) > (l.plays || 0)) { l.plays = r.plays; changed = true; }
  }
  if (changed) saveBest();
  return changed;
}
let _crT = 0;
function cloudRefreshUI() {   // 플레이 중에는 건드리지 않고(화면이 숨겨져 있음), 목록 화면만 다시 그림
  clearTimeout(_crT);
  _crT = setTimeout(() => {
    if (isShown('#select')) { refreshGroups(); renderSelect(); }
    if (isShown('#home')) renderHome();
    if (isShown('#rec')) renderRecords();
  }, 250);
}
/* 다른 기기에서 플레이해 서버 기록이 바뀌면 바로 이 기기에도 반영 (실시간) */
function cloudWatch() {
  const { fs, db } = CLOUD.fb, uid = CLOUD.user.uid; let first = true;
  try {
    CLOUD.unsub = fs.onSnapshot(fs.collection(db, 'users', uid, 'records'), snap => {
      if (!CLOUD.user || CLOUD.user.uid !== uid) return;
      if (first) { first = false; return; }          // 처음 한 번은 cloudLoad가 이미 읽은 내용
      let any = false;
      snap.docChanges().forEach(ch => {
        if (ch.type === 'removed') { delete CLOUD.records[ch.doc.id]; any = true; return; }
        if (ch.doc.metadata.hasPendingWrites) return; // 내가 방금 쓴 것(아직 서버 확정 전)은 이미 반영됨
        CLOUD.records[ch.doc.id] = ch.doc.data(); any = true;
      });
      if (any) { cloudApplyRecords(); cloudRefreshUI(); }
    }, () => {});
  } catch (e) {}
}

/* plays만큼 플레이 횟수를 더하고, rec가 있으면 최고 기록으로 덮어쓰기 */
async function cloudPut(key, rec, plays) {
  if (!CLOUD.on || !CLOUD.user) return;
  const { fs, db } = CLOUD.fb, ref = fs.doc(db, 'users', CLOUD.user.uid, 'records', key);
  const body = { updatedAt: fs.serverTimestamp() };
  if (plays) body.plays = fs.increment(plays);
  if (rec) Object.assign(body, { score: rec.score, rate: rec.rate, grade: rec.grade, combo: rec.combo, perfect: !!rec.perfect, full: !!rec.full,
    title: rec.title, artist: rec.artist || '', version: rec.version, keys: rec.keys, level: rec.level, lvTxt: rec.lvTxt || '', at: rec.at || Date.now() });
  await fs.setDoc(ref, body, { merge: true });
  const cur = CLOUD.records[key] || {};
  CLOUD.records[key] = Object.assign({}, cur, rec || {}, { plays: (cur.plays || 0) + (plays || 0) });
}
async function cloudSaveResult(res, isNew) {
  if (!CLOUD.on || !CLOUD.user) return;
  const ch = res.chart, key = chartKey(ch), b = BEST[ch.id];
  try { await cloudPut(key, isNew ? b : null, 1); } catch (e) { toast('서버에 기록을 저장하지 못했어요 (이 기기에는 저장됨)'); }
}
