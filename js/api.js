/**
 * 릴레이 API 클라이언트.
 *
 * - 서버 주소·클라이언트 ID는 config.js(window.AI_OFFICE_CONFIG)에서만 읽습니다.
 * - 세션 토큰과 사용자 정보는 sessionStorage 에만 둡니다. (localStorage 사용 안 함)
 * - 어떤 요청이든 401 이 오면 세션 저장소를 비우고 로그인 화면으로 돌립니다.
 */

const SESSION_KEY = "ai-office.session.v1";
const PLACEHOLDER = /^(your[_-]|yours?$|todo$|example$)/i;

function clean(value) {
  return String(value == null ? "" : value).trim();
}

function isPlaceholder(value) {
  if (!value) return true;
  const v = value.trim();
  if (PLACEHOLDER.test(v)) return true;
  if (/YOUR_GOOGLE_CLIENT_ID/i.test(v)) return true;
  if (/-RELAY\./i.test(v) || /YOUR-RELAY/i.test(v)) return true;
  return false;
}

function resolveConfig() {
  const raw = (typeof window !== "undefined" && window.AI_OFFICE_CONFIG) || {};
  const clientId = clean(raw.GOOGLE_CLIENT_ID);
  const apiBase = clean(raw.API_BASE_URL).replace(/\/+$/, "");
  const clientIdReady = !isPlaceholder(clientId);
  const apiBaseReady = !isPlaceholder(apiBase);
  return {
    clientId,
    apiBase,
    clientIdReady,
    apiBaseReady,
    configured: clientIdReady && apiBaseReady,
  };
}

export const CONFIG = resolveConfig();

/* ---------- 오류 ---------- */

export class ApiError extends Error {
  constructor(message, { status = 0, code = "", payload = null } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
}

export class AuthError extends ApiError {
  constructor(message, options = {}) {
    super(message, { status: 401, ...options });
    this.name = "AuthError";
  }
}

/* ---------- 세션 (sessionStorage 전용) ---------- */

let unauthorizedHandler = null;

export function onUnauthorized(handler) {
  unauthorizedHandler = typeof handler === "function" ? handler : null;
}

export function readSession() {
  let raw = null;
  try {
    raw = sessionStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    clearSession();
    return null;
  }
  if (!parsed || typeof parsed.token !== "string" || !parsed.token) {
    clearSession();
    return null;
  }
  if (typeof parsed.expiresAt === "number" && Date.now() >= parsed.expiresAt) {
    clearSession();
    return null;
  }
  return parsed;
}

export function saveSession({ token, email, expiresIn, issuedAt }) {
  const ttlMs = Math.max(0, Number(expiresIn) || 0) * 1000;
  const record = {
    token: String(token || ""),
    email: String(email || ""),
    issuedAt: issuedAt || new Date().toISOString(),
    expiresAt: ttlMs ? Date.now() + ttlMs : 0,
  };
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(record));
  } catch {
    /* 저장할 수 없으면 세션 없이 동작합니다. */
  }
  return record;
}

export function clearSession() {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* noop */
  }
}

export function isSignedIn() {
  return Boolean(readSession());
}

/* ---------- 요청 ---------- */

const DEFAULT_TIMEOUT_MS = 20000;
const AUTH_TIMEOUT_MS = 30000;
const HEALTH_TIMEOUT_MS = 9000;

function messageForFailure(status, payload) {
  const detail = payload && typeof payload === "object" ? payload.detail : null;
  const serverMessage =
    (payload && typeof payload === "object" && (payload.message || payload.error)) ||
    (typeof detail === "string" ? detail : "") ||
    (detail && typeof detail === "object" && (detail.message || detail.error)) ||
    "";

  if (status === 403) return "허용된 계정이 아니에요. 관리자(대표님)의 허용 이메일 목록을 확인해 주세요.";
  if (status === 404) return "서버에서 항목을 찾지 못했어요.";
  if (status === 409) return "같은 회의의 이전 턴이 아직 답변을 기다리고 있어요.";
  if (status === 422) return serverMessage || "보낼 내용을 확인해 주세요.";
  if (status === 429) return "요청이 너무 잦아요. 잠시 뒤 다시 시도해 주세요.";
  if (status >= 500) return "서버에 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.";
  if (status === 0) return "서버에 연결하지 못했어요. 네트워크나 서버 상태를 확인해 주세요.";
  return serverMessage || `요청을 처리하지 못했어요 (HTTP ${status}).`;
}

async function request(path, { method = "GET", body, auth = true, timeout = DEFAULT_TIMEOUT_MS } = {}) {
  if (!CONFIG.apiBaseReady) {
    throw new ApiError("API 주소가 설정되지 않았어요. config.js의 API_BASE_URL을 채워 주세요.");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth) {
    const session = readSession();
    if (session) headers.Authorization = `Bearer ${session.token}`;
  }

  let response;
  try {
    response = await fetch(CONFIG.apiBase + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
      cache: "no-store",
    });
  } catch (error) {
    const aborted = error && error.name === "AbortError";
    throw new ApiError(
      aborted
        ? "서버 응답이 늦어지고 있어요. 잠시 뒤 다시 시도해 주세요."
        : "서버에 연결하지 못했어요. 네트워크나 서버 상태를 확인해 주세요."
    );
  } finally {
    clearTimeout(timer);
  }

  if (response.status === 401) {
    clearSession();
    if (unauthorizedHandler) unauthorizedHandler();
    throw new AuthError("로그인이 만료됐어요. 다시 로그인해 주세요.");
  }

  let payload = null;
  const text = await response.text();
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const code =
      (payload && typeof payload === "object" && (payload.error || (payload.detail && payload.detail.error))) || "";
    throw new ApiError(messageForFailure(response.status, payload), {
      status: response.status,
      code: String(code || ""),
      payload,
    });
  }

  return payload;
}

/* ---------- 엔드포인트 ---------- */

export const api = {
  health() {
    return request("/health", { auth: false, timeout: HEALTH_TIMEOUT_MS });
  },

  loginWithGoogle(credential) {
    return request("/api/auth/google", {
      method: "POST",
      auth: false,
      timeout: AUTH_TIMEOUT_MS,
      body: { credential },
    });
  },

  send({ message, source, meetingTurns = 1, topic }) {
    const body = {
      message,
      source,
      meeting_turns: meetingTurns,
    };
    if (topic) body.topic = topic;
    return request("/api/muse-chat/send", { method: "POST", body, timeout: AUTH_TIMEOUT_MS });
  },

  unackedReplies() {
    return request("/api/muse-chat/replies?unacked_only=true", { timeout: DEFAULT_TIMEOUT_MS });
  },

  ack(id) {
    return request("/api/muse-chat/ack", { method: "POST", body: { id } });
  },

  feed(limit = 100) {
    return request(`/api/agent-chat/feed?limit=${encodeURIComponent(limit)}`);
  },
};
