'use strict';
/* ===== 홈(메인) 화면: SINGLE / MULTI / 내 기록 / 설정 ===== */
function showHome() {
  show('#select', false); show('#result', false); show('#game', false); show('#home');
  previewStop(true);
  renderHome();
}
function homeToSelect() {
  if (S.autoFs && typeof enterFullscreen === 'function') enterFullscreen();    // 버튼 누른 직후라 브라우저가 허용
  show('#home', false); showSelect();
}
function renderHome() {
  const root = $('#home'); if (!root) return;
  const g = typeof curGroup === 'function' ? curGroup() : null;
  setTheme(themeOf(g));
  root.innerHTML = '';
  const menu = h('div', { class: 'hm-menu' },
    h('button', { class: 'hm-btn main', onclick: homeToSelect }, h('b', null, 'SINGLE'), h('small', null, '혼자 플레이 · 곡 선택'), h('i', { class: 'soon beta' }, 'Enter')),
    h('button', { class: 'hm-btn', onclick: openMulti }, h('b', null, 'MULTI'), h('small', null, '친구와 실시간 대결'), h('i', { class: 'soon beta' }, 'BETA')),
    h('div', { class: 'hm-row' },
      h('button', { class: 'hm-btn', onclick: openRecords }, h('b', null, '★ 내 기록'), h('small', null, '최고 점수')),
      h('button', { class: 'hm-btn', onclick: () => openGP('play', null, 'select') }, h('b', null, '⚙︎ 설정'), h('small', null, '속도 · 화면 · 입력'))));
  const foot = h('div', { class: 'hm-foot' },
    h('button', { class: 'tb', id: 'fsBtn', title: '전체화면 켜기/끄기', onclick: () => { toggleFullscreen(); setTimeout(() => { const i = $('#fsBtn i'); if (i) i.textContent = document.fullscreenElement ? '⤡' : '⛶︎'; }, 350); } }, h('i', null, document.fullscreenElement ? '⤡' : '⛶︎'), h('span', { class: 'lb' }, '전체화면')),
    h('button', { class: 'tb', title: '곡 추가', onclick: () => $('#file').click() }, h('i', null, '＋'), h('span', { class: 'lb' }, '곡 추가')),
    h('div', { style: { flex: 1 } }), accountBtn(), h('em', null, '플레이 ' + STATS.plays + '회'));
  root.append(h('div', { class: 'hm-logo' }, h('b', null, 'MAXIA'), h('span', null, 'KEY RHYTHM')), menu, foot);
  root.classList.toggle('hasbg', !!(g && IMG.get(g.gid)));
  if (g) groupImg(g).then(u => { if (u && isShown('#home') && curGroup() === g) { root.style.setProperty('--bgimg', 'url("' + u + '")'); root.classList.add('hasbg'); } });
}
window.addEventListener('keydown', e => {
  if (G || !isShown('#home') || isShown('#gp') || isShown('#opt') || isShown('#rec') || isShown('#mp') || isShown('#ovCal') || isShown('#ovLoad')) return;
  if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); homeToSelect(); }
  else if (e.code === 'F1') { e.preventDefault(); openGP('play', null, 'select'); }
});
