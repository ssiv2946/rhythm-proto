/* Firebase 웹 앱 설정값 (공개돼도 괜찮은 값이에요. 접근 제어는 Firestore 규칙이 해요) */
window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyDzGpu7k59ynGU5sK0xjFTzksogoGatzFw",
  authDomain: "rhythm-proto.firebaseapp.com",
  projectId: "rhythm-proto",
  appId: "1:441316337628:web:f70d8b8ee87754bc0c5119"
};

/* 기본 내장 채보 경로: 로컬은 'charts/', Cloudflare R2 배포 시 'https://<R2퍼블릭도메인>/charts/' 로 변경 */
window.CHART_BASE = "https://rhythm-proto-charts.yeonwo090406.workers.dev/";
