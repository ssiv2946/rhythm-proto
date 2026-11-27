# 리듬 프로토타입 v2 — 배포 가이드 (GitHub Pages + Firebase)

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
