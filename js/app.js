/**
 * AI 비서실 — 부트스트랩
 *
 * Google 로그인 게이트를 통과해야 앱이 열립니다.
 *  - Google Identity Services 버튼(accounts.google.com/gsi/client)
 *  - POST {API_BASE_URL}/api/auth/google → 받은 세션 토큰은 sessionStorage 에만 저장
 *  - 어떤 API 요청이든 401 이면 sessionStorage 를 비우고 로그인 화면으로 전환
 */

import {
  CONFIG,
  api,
  ApiError,
  readSession,
  saveSession,
  clearSession,
  onUnauthorized,
} from "./api.js";
import { createOrdersView } from "./orders.js";
import { createRoomView } from "./room.js";
import { el, clear, toast } from "./ui.js";

const GIS_SRC = "https://accounts.google.com/gsi/client";
const HEALTH_MS = 60000;

const nodes = {
  login: document.getElementById("login-screen"),
  app: document.getElementById("app-screen"),
  gsi: document.getElementById("gsi-button"),
  loginStatus: document.getElementById("login-status"),
  loginHelp: document.getElementById("login-help"),
  email: document.getElementById("user-email"),
  conn: document.getElementById("conn-pill"),
  logout: document.getElementById("logout-btn"),
  tabOrders: document.getElementById("tab-orders"),
  tabRoom: document.getElementById("tab-room"),
  panelOrders: document.getElementById("panel-orders"),
  panelRoom: document.getElementById("panel-room"),
};

let ordersView = null;
let roomView = null;
let healthTimer = null;
let gisReady = false;
let activeTab = "orders";

/* ---------- 화면 전환 ---------- */

function setLoginStatus(message, tone = "") {
  if (!nodes.loginStatus) return;
  nodes.loginStatus.textContent = message || "";
  nodes.loginStatus.dataset.tone = tone;
}

function showLogin(message = "", tone = "") {
  stopHealth();
  ordersView?.stop?.();
  roomView?.stop?.();
  ordersView = null;
  roomView = null;

  if (nodes.app) nodes.app.hidden = true;
  if (nodes.login) nodes.login.hidden = false;
  if (nodes.email) nodes.email.textContent = "";
  setLoginStatus(message, tone);
  ensureGoogleButton();
}

function showApp(session) {
  if (nodes.login) nodes.login.hidden = true;
  if (nodes.app) nodes.app.hidden = false;
  if (nodes.email) nodes.email.textContent = session?.email || "";

  ordersView = createOrdersView({ onAuthLost: handleAuthLost });
  roomView = createRoomView({ onAuthLost: handleAuthLost });
  ordersView.init();
  roomView.init();

  selectTab(activeTab === "room" ? "room" : "orders", { focus: false });
  checkHealth();
  startHealth();
}

function handleAuthLost() {
  toast("로그인이 만료됐어요. 다시 로그인해 주세요.", { tone: "error" });
  showLogin("로그인이 만료됐어요. 다시 로그인해 주세요.", "error");
}

/* ---------- 탭 ---------- */

function selectTab(name, { focus = true } = {}) {
  const target = name === "room" ? "room" : "orders";
  activeTab = target;

  const isOrders = target === "orders";
  if (nodes.tabOrders) {
    nodes.tabOrders.classList.toggle("is-active", isOrders);
    nodes.tabOrders.setAttribute("aria-selected", isOrders ? "true" : "false");
    nodes.tabOrders.tabIndex = isOrders ? 0 : -1;
  }
  if (nodes.tabRoom) {
    nodes.tabRoom.classList.toggle("is-active", !isOrders);
    nodes.tabRoom.setAttribute("aria-selected", isOrders ? "false" : "true");
    nodes.tabRoom.tabIndex = isOrders ? -1 : 0;
  }
  if (nodes.panelOrders) nodes.panelOrders.hidden = !isOrders;
  if (nodes.panelRoom) nodes.panelRoom.hidden = isOrders;

  if (isOrders) ordersView?.onShow?.();
  else roomView?.onShow?.();

  if (focus) {
    (isOrders ? nodes.tabOrders : nodes.tabRoom)?.focus({ preventScroll: true });
  }
}

nodes.tabOrders?.addEventListener("click", () => selectTab("orders"));
nodes.tabRoom?.addEventListener("click", () => selectTab("room"));

/* ---------- 서버 연결 표시 ---------- */

function setConn(state, label) {
  if (!nodes.conn) return;
  nodes.conn.dataset.state = state;
  nodes.conn.textContent = label;
}

async function checkHealth() {
  if (!CONFIG.apiBaseReady) {
    setConn("down", "서버 설정 필요");
    return;
  }
  setConn("checking", "연결 확인 중");
  try {
    const result = await api.health();
    if (result && result.status === "ok") setConn("ok", "서버 연결됨");
    else setConn("ok", "서버 연결됨");
  } catch {
    setConn("down", "서버 연결 안 됨");
  }
}

function startHealth() {
  stopHealth();
  healthTimer = setInterval(() => {
    if (document.hidden) return;
    checkHealth();
  }, HEALTH_MS);
}

function stopHealth() {
  if (healthTimer) {
    clearInterval(healthTimer);
    healthTimer = null;
  }
}

/* ---------- Google 로그인 ---------- */

function loadGisScript() {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SRC}"]`);
    if (existing) {
      if (window.google?.accounts?.id) resolve();
      else {
        existing.addEventListener("load", () => resolve(), { once: true });
        existing.addEventListener("error", () => reject(new Error("gis load failed")), { once: true });
      }
      return;
    }
    const script = document.createElement("script");
    script.src = GIS_SRC;
    script.async = true;
    script.defer = true;
    script.addEventListener("load", () => resolve(), { once: true });
    script.addEventListener("error", () => reject(new Error("gis load failed")), { once: true });
    document.head.append(script);
  });
}

function showSetupNotice(message) {
  if (nodes.loginHelp) nodes.loginHelp.hidden = false;
  setLoginStatus(message, "error");
}

function showRetry(message) {
  if (!nodes.gsi) return;
  clear(nodes.gsi);
  nodes.gsi.append(
    el("button", {
      class: "retry-btn",
      type: "button",
      text: "Google 로그인 다시 불러오기",
      onclick: () => {
        gisReady = false;
        setLoginStatus("다시 불러오는 중…");
        ensureGoogleButton();
      },
    })
  );
  setLoginStatus(message, "error");
}

async function renderGoogleButton() {
  if (!window.google?.accounts?.id) return;
  const slot = nodes.gsi;
  if (!slot) return;
  clear(slot);
  const width = Math.max(220, Math.min(320, Math.round(slot.clientWidth || 300)));
  try {
    window.google.accounts.id.renderButton(slot, {
      type: "standard",
      theme: "outline",
      size: "large",
      text: "signin_with",
      shape: "pill",
      logo_alignment: "left",
      locale: "ko",
      width,
    });
  } catch {
    showRetry("Google 로그인 버튼을 그리지 못했어요. 다시 시도해 주세요.");
  }
}

async function ensureGoogleButton() {
  if (gisReady) return;
  if (!CONFIG.configured) {
    const missing = [];
    if (!CONFIG.clientIdReady) missing.push("GOOGLE_CLIENT_ID");
    if (!CONFIG.apiBaseReady) missing.push("API_BASE_URL");
    showSetupNotice(`설정이 필요해요: config.js의 ${missing.join(", ")}`);
    if (nodes.gsi) clear(nodes.gsi);
    return;
  }

  try {
    if (!window.google?.accounts?.id) await loadGisScript();
  } catch {
    showRetry("Google 로그인 스크립트를 불러오지 못했어요. 네트워크를 확인해 주세요.");
    return;
  }

  const gsi = window.google?.accounts?.id;
  if (!gsi) {
    showRetry("Google 로그인 스크립트를 사용할 수 없어요. 다시 시도해 주세요.");
    return;
  }

  gsi.initialize({
    client_id: CONFIG.clientId,
    callback: handleCredential,
    ux_mode: "popup",
    auto_select: false,
    cancel_on_tap_outside: true,
    itp_support: true,
  });
  gisReady = true;
  setLoginStatus("");
  await renderGoogleButton();
}

async function handleCredential(response) {
  const credential = response && response.credential;
  if (!credential) {
    setLoginStatus("Google 인증 값을 받지 못했어요. 다시 시도해 주세요.", "error");
    return;
  }
  setLoginStatus("로그인 확인 중…");
  try {
    const result = await api.loginWithGoogle(credential);
    const token = result && (result.session_token || result.token);
    if (!token) throw new ApiError("세션 토큰을 받지 못했어요.");
    const session = saveSession({
      token,
      email: result.email || "",
      expiresIn: result.expires_in,
      issuedAt: result.issued_at,
    });
    setLoginStatus("");
    showApp(session);
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) {
      setLoginStatus("허용되지 않은 계정이에요. 대표님의 허용 이메일 목록(ALLOWED_EMAILS)을 확인해 주세요.", "error");
    } else if (error instanceof ApiError) {
      setLoginStatus(error.message, "error");
    } else {
      setLoginStatus("로그인하지 못했어요. 다시 시도해 주세요.", "error");
    }
  }
}

/* ---------- 로그아웃 ---------- */

nodes.logout?.addEventListener("click", () => {
  clearSession();
  try {
    sessionStorage.removeItem("ai-office.orders.v1");
    sessionStorage.removeItem("ai-office.room-cleaned.v1");
    window.google?.accounts?.id?.disableAutoSelect?.();
  } catch {
    /* noop */
  }
  showLogin("로그아웃했어요.");
});

/* ---------- 시작 ---------- */

function boot() {
  onUnauthorized(() => {
    showLogin("로그인이 만료됐어요. 다시 로그인해 주세요.", "error");
  });

  const session = readSession();
  if (session) showApp(session);
  else showLogin();
}

boot();
