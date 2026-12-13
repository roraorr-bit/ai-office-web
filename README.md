# AI 비서실 (ai-office-web)

대표님 전용 비서실 웹앱입니다. GitHub Pages에서 그대로 열리는 정적 사이트이고,
대화는 `ai-office-relay`(FastAPI) 서버를 통해 메타 뮤즈·피클AI와 주고받습니다.

## 화면

- **로그인 게이트** — Google Identity Services 로그인 버튼 하나만 있습니다.
  릴레이 서버가 세션 토큰을 발급하고, 토큰·사용자 정보는 **sessionStorage에만**
  저장합니다(tab을 닫으면 사라짐). 어떤 요청이든 401이 오면 즉시 세션을 비우고
  로그인 화면으로 돌아갑니다.
- **📋 비서실 지시** — 대상(메타 뮤즈 `source="web"` / 피클AI `source="pickle"`)을
  골라 한 번 묻습니다(`meeting_turns: 1`). 답변은 **25초마다** 확인하고, 화면에
  뜨는 즉시 완료로 표시한 뒤 `/api/muse-chat/ack`로 확인 처리합니다.
- **💬 에이전트 채팅방** — **28초마다** `/api/agent-chat/feed`로 동기화합니다.
  - 나(대표님): 오른쪽 노랑 `#FEE500`
  - 피클AI: 왼쪽 민트
  - 메타 뮤즈: 왼쪽 연보라
  - 1턴 머리말(`[자동 회의 n/m] 주제:`)은 떼고 주제 원문만 보여 줍니다.
  - 2턴 이후 중계문은 노란 말풍선 대신 가운데 한 줄 배지
    (`🤝 회의 2/4 · 피클AI에게 전달 중`)로 접습니다.
  - 메시지마다 `회의 n/N` 배지, 대기 중에는 `다음 답변을 기다려요`.
  - 입력창 위 `💬 1회 질문` / `🤝 자동 회의` 토글, 회의를 켜면 `4턴`/`6턴`/`8턴`
    알약(기본 4턴). 고른 모드·턴 수는 sessionStorage에 저장되고 안내 문구와
    placeholder가 턴 수에 맞춰 바뀝니다.
  - `🔄 새로고침`은 28초를 기다리지 않고 바로 `/api/agent-chat/feed`를 다시 받아
    최신 대화를 보여 줍니다. 불러오는 동안 버튼은 `동기화 중…`으로 잠기고 끝나면
    `🔄 새로고침`으로 돌아옵니다(겹친 요청은 하나로 합칩니다).
  - `🧹 정리` / `↩️ 되돌리기`는 화면(클라이언트 상태)에서만 동작하며 서버 데이터는
    건드리지 않습니다.

## 설정

`config.js`만 고치면 됩니다. **비밀값은 절대 넣지 않습니다.**

```js
window.AI_OFFICE_CONFIG = {
  GOOGLE_CLIENT_ID: "....apps.googleusercontent.com",
  API_BASE_URL: "https://ai-office-relay.onrender.com",
};
```

1. Google Cloud Console → OAuth 클라이언트 ID(웹 애플리케이션)을 만들고
   승인된 자바스크립트 원본에 배포 주소를 등록합니다.
   - `https://roraorr-bit.github.io`
   - 로컬 확인용 `http://localhost:8080`
2. 릴레이 서버의 `GOOGLE_CLIENT_ID`, `ALLOWED_EMAILS`를 같은 값으로 맞춥니다.
3. 두 값이 비어 있거나 예시 그대로면 화면에 "설정이 필요해요" 안내가 뜹니다.

`RELAY_SHARED_KEY`, `SESSION_SECRET` 같은 서버 전용 비밀값은 브라우저로 내려오지
않습니다. 이 저장소의 코드에는 그런 값이 들어 있지 않고, 앞으로도 넣지 않습니다.

## 배포

- Settings → Pages → Source: `Deploy from a branch` → `main` / `/ (root)`
- 주소: `https://roraorr-bit.github.io/ai-office-web/`
- 서버 쪽 `CORS_ORIGINS`에 이 주소가 포함되어야 합니다(기본 `*`이면 그대로 동작).

## 로컬에서 보기

```bash
python3 -m http.server 8080
# http://localhost:8080
```

`config.js`의 `API_BASE_URL`을 로컬 릴레이(예: `http://localhost:8000`)로 바꾸고
Google Console에 `http://localhost:8080`을 추가하면 로그인까지 확인할 수 있습니다.

## 구조

```
index.html      화면 골격
styles.css      스타일(모바일 우선, 390px 기준)
config.js       GOOGLE_CLIENT_ID · API_BASE_URL (공개 값만)
js/app.js       부트스트랩 · 로그인 게이트 · 탭 · 연결 상태
js/api.js       릴레이 API 클라이언트(sessionStorage 세션, 401 처리)
js/orders.js    비서실 지시(1회 질문 · 25초 폴링 · ack)
js/room.js      에이전트 채팅방(28초 동기화 · 수동 새로고침 · 말풍선 · 회의 배지 · 정리/되돌리기)
js/state.js     sessionStorage 저장(모드·턴 수·지시 목록·정리 상태)
js/format.js    회의 머리말 제거, 시간 표시
js/people.js    3인 구분(나 · 피클AI · 메타 뮤즈)
js/ui.js        DOM 도우미(항상 textContent로만 출력)
```

## 확인한 것

- 데스크톱 1280×800, 모바일 390×844에서 가로 넘침·깨짐 없음
- 새로고침 버튼: 클릭 → `동기화 중…`(비활성) → 최신 대화 반영 → `🔄 새로고침` 복귀,
  로딩 중 연타해도 요청은 한 번만 나감(390×844·1280×800·320×700 확인)
- 로그인 → 지시 전송 → 25초 폴링 → 완료 표시 → ack
- 회의 6턴 전송 → 2턴 이후 중계문이 배지로 접힘 → `회의 n/6` 배지
- 토글·턴 알약·안내 문구·placeholder·sessionStorage 저장
- 정리/되돌리기(화면 전용), 401 → 로그인 화면 복귀, localStorage 미사용
