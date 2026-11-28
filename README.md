# MAXIA — 배포 가이드

곡 파일은 올리지 않아요. 점수 기록만 Firebase에 저장돼요. 곡은 각자 자기 기기에서 .osz로 불러와요.

## 1. Firebase 만들기
1. https://console.firebase.google.com 에서 **프로젝트 추가**
2. **빌드 → Authentication → 시작하기 → Google** 사용 설정 (지원 이메일 선택)
3. **빌드 → Firestore Database → 데이터베이스 만들기** (프로덕션 모드, 가까운 지역)
4. Firestore **규칙** 탭에 `firestore.rules` 내용을 붙여 넣고 **게시**
5. **프로젝트 설정(톱니바퀴) → 일반 → 내 앱 → 웹(</>)** 앱 등록 → 나오는 `firebaseConfig` 값 복사

## 2. 설정값 넣기
`firebase-config.js`의 apiKey / authDomain / projectId / appId를 복사한 값으로 바꿔요.

## 3. GitHub Pages로 올리기
1. GitHub에서 새 저장소를 만들고 이 폴더의 모든 파일을 올려요 (index.html, css/, js/, firebase-config.js …)
2. 저장소 **Settings → Pages → Branch: main / (root)** 저장
3. 주소가 `https://<아이디>.github.io/<저장소>/` 로 나와요

## 4. 로그인 허용 도메인 추가 (중요)
Firebase **Authentication → 설정 → 승인된 도메인**에 `<아이디>.github.io` 를 추가해요.
이걸 안 하면 로그인 창에서 오류가 나요.

## 내장 채보 추가 (manifest 자동 생성)

`charts/<곡ID>/` 폴더에 `.osu`(osu!mania), 오디오, 배경 그림을 넣고 아래를 실행하면 `charts/manifest.json`이 갱신돼요.

```
node tools/build-manifest.mjs            # 기본 ./charts
```

- 제목·아티스트·키 수·BPM·미리듣기 위치·노트 수·배경·오디오 파일은 `.osu`에서 읽어요.
- 난이도를 직접 정하려면 곡 폴더에 `meta.json`을 두세요: `{ "title": "...", "artist": "...", "levels": { "4K Hard": "★7.5", "Easy": 3 } }`
  (키는 `.osu`의 난이도 이름). 생략하면 앱이 ★ 표기나 추정 별점으로 채워요.
- 다시 실행해도 기존 manifest의 난이도 값은 유지돼요.

### 곡 파일은 GitHub에 올리지 않고 따로 배포하기 (권장)

앱(코드)은 지금처럼 GitHub로 배포하고, 곡은 **별도 Cloudflare Pages 프로젝트**(Direct Upload)에 올려요. `.osz` 원본은 내 컴퓨터에만 있고 GitHub에는 올라가지 않아요 (`.gitignore`가 막아 줘요).

1. 내 컴퓨터의 `incoming/`에 `.osz`를 넣어요.
2. 변환: `node tools/build-manifest.mjs dist-charts --osz incoming --cors`
   → `dist-charts/`에 풀린 곡 + `manifest.json` + CORS 헤더 파일이 만들어져요.
3. 업로드 (처음 한 번 `npx wrangler login`): `npx wrangler pages deploy dist-charts --project-name maxia-charts`
4. `firebase-config.js`의 `window.CHART_BASE`에 `https://maxia-charts.pages.dev/`를 넣고 push. (기존 주소와 함께 쓰려면 `["주소1/", "주소2/"]` 배열)
- 곡을 추가할 때는 2~3번만 다시 하면 돼요. 이미 풀린 곡은 건너뛰어요.
- Pages 정적 요청은 무제한이라 하루 요청 한도 걱정이 없어요. 파일 1개당 25MiB 제한은 있어요.
- 직접 만든 오리지널이나 라이선스가 있는 곡만 올려 주세요.

## Cloudflare Pages 설정 요약
- 저장소 연결(Connect to Git), Framework preset 없음, Output directory `/`
- 앱은 코드만 올려요 (Build command 없음). 곡은 위의 별도 프로젝트로 올려요.
- 앱은 `charts/`(이 사이트에 함께 배포된 곡)와 `window.CHART_BASE`(원격 주소, 선택, 문자열/배열)의 곡을 합쳐서 보여줘요. 한쪽이 실패해도 다른 쪽은 계속 동작해요.
- 배포 전 점검: `python3 tests/smoke.py` (화면 크기별 표시·정렬·플레이·결과·JS 오류)
- `_headers`: 코드(js/css/html)는 항상 최신 확인, `charts/`는 1일 캐시, manifest는 5분 캐시.
