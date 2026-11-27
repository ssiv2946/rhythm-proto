'use strict';
/* ===== 곡 그림 색을 따라가는 테마 =====
   곡 그림에서 대표 색(색상·채도)을 뽑아 화면 전체의 포인트 색으로 쓴다.
   그림이 없는 곡은 제목으로 정한 색을 쓰고, 데모 곡은 기본 시안 톤이다. */
const THEME = new Map();            // gid → { h, s }
const TH = { h: 195, s: 0.9, ac: '#33c8ff', acL: '#9fe6ff', acD: '#0a6f8f', ac2: '#6a7bff' };
const DEFAULT_TH = { h: 195, s: 0.9 };

const hsl = (h, s, l, a) => 'hsl(' + Math.round(((h % 360) + 360) % 360) + ' ' + Math.round(clamp(s, 0, 1) * 100) + '% ' + l + '%' + (a !== undefined ? ' / ' + a : '') + ')';
function setTheme(t) {
  t = t || DEFAULT_TH; const h = t.h, s = clamp(t.s, 0.3, 1), r = document.documentElement.style, set = (k, v) => r.setProperty(k, v);
  TH.h = h; TH.s = s;
  TH.ac = hsl(h, s, 62); TH.acL = hsl(h, s, 80); TH.acD = hsl(h, s, 35); TH.ac2 = hsl(h + 40, s * 0.9, 62);
  TH.rgb = hslRgb(h, s, 0.62);
  set('--th', Math.round(h));
  set('--a1', hsl(h, s, 45)); set('--a2', hsl(h, s, 60)); set('--a3', hsl(h, s * 0.95, 68)); set('--a4', hsl(h, s * 0.9, 78));
  set('--a5', hsl(h + 40, s * 0.85, 55)); set('--a6', hsl(h + 40, s * 0.8, 38));
  set('--l1', hsl(h, s * 0.55, 31)); set('--l2', hsl(h, s * 0.65, 17)); set('--d1', hsl(h, s * 0.7, 19)); set('--d2', hsl(h, s * 0.7, 11));
  set('--d3', hsl(h, s * 0.6, 8)); set('--d4', hsl(h, s * 0.55, 6)); set('--d5', hsl(h, s * 0.5, 4));
  set('--t1', hsl(h, s * 0.4, 76)); set('--t2', hsl(h, s * 0.35, 66)); set('--dk', hsl(h, s * 0.8, 8));
  set('--g1', hsl(h, s * 0.8, 22)); set('--g2', hsl(h + 40, s * 0.7, 16));
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = hsl(h, s * 0.55, 6);
}
function hslRgb(h, s, l) {
  const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)].join(',');
}
function hashHue(str) { let hs = 0; for (const ch of str) hs = (hs * 31 + ch.charCodeAt(0)) % 360; return hs; }
function fallbackTheme(g) { return g && g.pid ? { h: hashHue(g.title), s: 0.8 } : DEFAULT_TH; }
function themeOf(g) { return g ? (THEME.get(g.gid) || fallbackTheme(g)) : DEFAULT_TH; }

/* 그림에서 대표 색 뽑기: 채도·명도가 적당한 픽셀의 색상을 가중 평균 */
function extractTheme(url) {
  return new Promise(res => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => {
      try {
        const N = 36, cv = document.createElement('canvas'); cv.width = cv.height = N;
        const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(im, 0, 0, N, N);
        const d = cx.getImageData(0, 0, N, N).data; let x = 0, y = 0, w = 0, sw = 0, all = 0, use = 0;
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, c = mx - mn;
          all++; if (c < 0.12 || l < 0.12 || l > 0.92) continue;
          use++; const s = c / (1 - Math.abs(2 * l - 1)); let hh = mx === r ? ((g - b) / c) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4; hh *= 60;
          const wt = s * c * (1 - Math.abs(2 * l - 1) * 0.6); x += Math.cos(hh * Math.PI / 180) * wt; y += Math.sin(hh * Math.PI / 180) * wt; w += wt; sw += s * wt;
        }
        if (use / all < 0.012) return res({ h: 215, s: 0.35 });          // 흑백에 가까운 그림
        const h = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
        res({ h, s: clamp(0.55 + (sw / w) * 0.45, 0.55, 0.95) * (use / all < 0.08 ? 0.85 : 1) });
      } catch (e) { res(null); }
    };
    im.onerror = () => res(null); im.src = url;
  });
}
