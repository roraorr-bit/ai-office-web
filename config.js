/**
 * AI 비서실 — 프런트엔드 설정
 *
 * 여기에는 공개해도 되는 값만 둡니다. 서버의 공용 키나 세션 시크릿처럼
 * 감춰야 하는 값은 이 파일에 넣지 않습니다. (브라우저에서 내려받는 파일이라
 * 누구나 읽을 수 있습니다.)
 *
 * 1) GOOGLE_CLIENT_ID
 *    Google Cloud Console → 사용자 인증 정보 → OAuth 클라이언트 ID (웹 애플리케이션).
 *    "승인된 자바스크립트 원본"에 이 앱이 열리는 주소를 등록하세요.
 *      - GitHub Pages: https://roraorr-bit.github.io
 *      - 로컬 확인용:  http://localhost:8080
 *
 * 2) API_BASE_URL
 *    ai-office-relay 서버 주소. 끝의 / 는 빼고 적습니다.
 *      예) https://ai-office-relay.onrender.com
 *
 * 두 값이 비어 있거나 예시 그대로면 화면에 "설정이 필요해요" 안내가 뜹니다.
 */
window.AI_OFFICE_CONFIG = {
  GOOGLE_CLIENT_ID: "845372610592-25knc4m5rq0mijde261fm4vt6n0parb8.apps.googleusercontent.com",
  API_BASE_URL: "https://ai-office-relay-lnqc.onrender.com",
};
