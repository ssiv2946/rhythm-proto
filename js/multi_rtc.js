'use strict';
/* ===== 멀티: 직접 연결(WebRTC) =====
   점수·판정처럼 자주 오가는 데이터는 플레이어끼리 바로(P2P) 주고받아요.
   연결을 맺는 신호(offer/answer)는 이미 쓰고 있는 Firestore 플레이어 문서에 잠깐 적어요 — 별도 서버·규칙 변경 없음.
   직접 연결이 안 되는 네트워크(학교 등)에서는 자동으로 지금까지 쓰던 Realtime Database 경유로 돌아가요. */
const RTC = { peers: {}, sigOut: {}, tm: 0, ice: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };
const rtcOn = () => S.mpRtc !== false && typeof RTCPeerConnection !== 'undefined';

function rtcWaitIce(pc, ms) {
  return new Promise(res => {
    if (pc.iceGatheringState === 'complete') return res();
    let t = 0; const chk = () => { if (pc.iceGatheringState === 'complete') done(); };
    const done = () => { pc.removeEventListener('icegatheringstatechange', chk); clearTimeout(t); res(); };
    t = setTimeout(done, ms); pc.addEventListener('icegatheringstatechange', chk);
  });
}
function rtcPublish() {
  if (!MP.code || !CLOUD.user) return;
  try { fb().fs.updateDoc(pdoc(MP.code, CLOUD.user.uid), { sig: Object.assign({}, RTC.sigOut) }).catch(() => {}); } catch (e) {}
}
function rtcMk(uid, init, id, tries, joined) {
  const pc = new RTCPeerConnection({ iceServers: RTC.ice });
  const p = { uid, pc, dc: null, id, init, open: false, t0: Date.now(), tries: tries || 0, dead: false, answered: false, joined };
  const bind = dc => {
    p.dc = dc;
    dc.onopen = () => { p.open = true; if (typeof mpLiveChanged === 'function') mpLiveChanged(); if (typeof mpRender === 'function') mpRender(); };
    dc.onclose = () => { p.open = false; };
    dc.onmessage = e => rtcMsg(uid, e.data);
  };
  if (init) bind(pc.createDataChannel('live', { ordered: false, maxRetransmits: 0 })); else pc.ondatachannel = e => bind(e.channel);
  pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') rtcDrop(uid, p); };
  RTC.peers[uid] = p; return p;
}
function rtcDrop(uid, p) { try { p.pc.close(); } catch (e) {} p.open = false; if (!p.dead) { p.dead = true; p.failedAt = Date.now(); } }
function rtcClosePeer(uid) { const p = RTC.peers[uid]; if (p) { try { p.pc.close(); } catch (e) {} delete RTC.peers[uid]; } delete RTC.sigOut[uid]; }
function rtcCloseAll() { clearInterval(RTC.tm); RTC.tm = 0; for (const uid in RTC.peers) { try { RTC.peers[uid].pc.close(); } catch (e) {} } RTC.peers = {}; RTC.sigOut = {}; }

async function rtcOffer(uid, tries, joined) {
  const id = Date.now(), p = rtcMk(uid, true, id, tries, joined);
  try {
    await p.pc.setLocalDescription(await p.pc.createOffer()); await rtcWaitIce(p.pc, 2500);
    if (RTC.peers[uid] !== p) return;
    RTC.sigOut[uid] = { id, o: p.pc.localDescription.sdp }; rtcPublish();
  } catch (e) { rtcDrop(uid, p); }
}
async function rtcAnswer(uid, sig, tries, joined) {
  const old = RTC.peers[uid]; if (old) { try { old.pc.close(); } catch (e) {} }
  const p = rtcMk(uid, false, sig.id, old ? old.tries : tries, joined);
  try {
    await p.pc.setRemoteDescription({ type: 'offer', sdp: sig.o });
    await p.pc.setLocalDescription(await p.pc.createAnswer()); await rtcWaitIce(p.pc, 2500);
    if (RTC.peers[uid] !== p) return;
    RTC.sigOut[uid] = { id: sig.id, a: p.pc.localDescription.sdp }; rtcPublish();
  } catch (e) { rtcDrop(uid, p); }
}
/* 방/플레이어 문서가 바뀔 때마다 (multi.js의 mpSync에서 호출) + 3초마다 */
function rtcSync() {
  if (!rtcOn() || !MP.code || !CLOUD.user) return;
  if (!RTC.tm) RTC.tm = setInterval(rtcSync, 3000);
  const me = CLOUD.user.uid, now = Date.now(), others = MP.players.filter(q => q.uid !== me && mpActive(q));
  for (const q of others) {
    let p = RTC.peers[q.uid]; const init = me < q.uid, rs = q.sig && q.sig[me];
    if (p && p.joined !== q.joinedAt) { rtcClosePeer(q.uid); p = null; }                 // 상대가 나갔다 다시 들어옴 → 새로 연결
    if (init) {
      if (!p) { rtcOffer(q.uid, 1, q.joinedAt); continue; }
      if (p.dead && now - p.failedAt > 5000 && p.tries < 3) { rtcOffer(q.uid, p.tries + 1, q.joinedAt); continue; }
      if (!p.dead && rs && rs.id === p.id && rs.a && !p.answered) { p.answered = true; p.pc.setRemoteDescription({ type: 'answer', sdp: rs.a }).catch(() => rtcDrop(q.uid, p)); }
    } else if (rs && rs.o && (!p || rs.id !== p.id) && (!p || !p.dead || now - p.failedAt > 2000)) { rtcAnswer(q.uid, rs, p ? p.tries : 1, q.joinedAt); continue; }
    if (p && !p.dead && !p.open && now - p.t0 > 15000) rtcDrop(q.uid, p);                // 15초 안에 안 열리면 포기(→ 서버 경유)
  }
  for (const uid in RTC.peers) if (!others.some(q => q.uid === uid)) rtcClosePeer(uid);
}

/* ---------- 주고받기 ---------- */
function rtcMsg(uid, data) {
  let r; try { r = JSON.parse(data); } catch (e) { return; }
  if (r && typeof r === 'object' && typeof mpLiveIn === 'function') mpLiveIn(uid, r);
}
function rtcBroadcast(rec) {
  const s = JSON.stringify(rec);
  for (const uid in RTC.peers) { const p = RTC.peers[uid]; if (p.open && p.dc && p.dc.readyState === 'open') { try { p.dc.send(s); } catch (e) {} } }
}
/* 이번 라운드 참가자 전원과 직접 연결돼 있나 (그럴 때만 서버 경유 전송을 생략) */
function rtcAllOpen() {
  const cr = MP.curRound; if (!rtcOn() || !cr || !CLOUD.user) return false;
  const need = cr.parts.filter(u => u !== CLOUD.user.uid); if (!need.length) return false;
  return need.every(u => { const p = RTC.peers[u]; return p && p.open && p.dc && p.dc.readyState === 'open'; });
}
function rtcCount() { const cr = MP.curRound; if (!cr || !CLOUD.user) return [0, 0]; const need = cr.parts.filter(u => u !== CLOUD.user.uid); return [need.filter(u => RTC.peers[u] && RTC.peers[u].open).length, need.length]; }
