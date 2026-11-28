'use strict';
/* ===== 시작 ===== */
document.body.classList.toggle('padmode', !!S.padMode);
resize();
showSelect();
Promise.all([loadBuiltinCharts(), loadUserCharts()]).then(() => {
  if (isShown('#select')) { refreshGroups(); renderSelect(); }
  cloudInit();
  fillBuiltinLevels();
});

$('#file').addEventListener('change', e => { importFiles(e.target.files); e.target.value = ''; });
['dragover', 'drop'].forEach(ev => window.addEventListener(ev, e => {
  e.preventDefault();
  if (ev === 'drop' && e.dataTransfer && e.dataTransfer.files.length && isShown('#select')) importFiles(e.dataTransfer.files);
}));
document.addEventListener('fullscreenchange', () => { resize(); { const i = document.querySelector('#fsBtn i'); if (i) i.textContent = document.fullscreenElement ? '⤡' : '⛶'; } if (isShown('#opt')) renderOption(); });
document.addEventListener('contextmenu', e => { if (G) e.preventDefault(); });
