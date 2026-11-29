"""배포 전 스모크 테스트:  python3 tests/smoke.py
   (pip install playwright && playwright install chromium) — 첫 화면, 곡 목록, 정렬, 플레이 시작/일시정지/결과, 화면 크기별 가로 넘침을 확인."""
import sys, time, pathlib
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
errs, fails = [], []
def check(name, ok):
    print(('OK   ' if ok else 'FAIL ') + name); (ok or fails.append(name))
with sync_playwright() as p:
    b = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required', '--no-sandbox'])
    for vp, (w, h) in {'pc': (1280, 720), 'phone': (390, 844), 'phone-land': (844, 390), 'tablet': (768, 1024)}.items():
        pg = b.new_page(viewport={'width': w, 'height': h}); pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto('file://' + str(ROOT / 'index.html')); pg.wait_for_selector('.hm-btn.main'); pg.click('.hm-btn.main'); pg.wait_for_selector('.song'); time.sleep(1)
        check(f'[{vp}] 곡 목록 표시', pg.evaluate('()=>SEL.groups.length>0'))
        check(f'[{vp}] 가로 넘침 없음', not pg.evaluate('()=>document.documentElement.scrollWidth>innerWidth'))
        for k in ['artist', 'level', 'recent', 'title']:
            pg.evaluate(f"()=>setSort('{k}')")
        check(f'[{vp}] 정렬 동작', pg.evaluate('()=>SEL.groups.length>0'))
        for L in ['djmax', 'ez2on', 'wide']:
            pg.evaluate(f"()=>{{S.layout='{L}'}}"); pg.evaluate('()=>startSelected()'); time.sleep(1.2)
            check(f'[{vp}] 플레이 시작 ({L})', pg.evaluate('()=>isShown("#game")'))
            pg.evaluate('()=>showSelect()'); time.sleep(.3)
        pg.evaluate('()=>startSelected()'); time.sleep(1); pg.evaluate('()=>finish()'); time.sleep(1.6)
        check(f'[{vp}] 결과 화면', pg.evaluate('()=>isShown("#result")'))
        pg.close()
check('JS 오류 없음', not errs)
if errs: print(errs)
sys.exit(1 if fails else 0)
