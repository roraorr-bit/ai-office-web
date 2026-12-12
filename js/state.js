/**
 * 화면 상태 저장소 — 모두 sessionStorage.
 * (요구사항: 세션 토큰·사용자 정보는 sessionStorage 에만. localStorage 사용 안 함.)
 */

const PREFS_KEY = "ai-office.prefs.v1";
const ORDERS_KEY = "ai-office.orders.v1";
const CLEANED_KEY = "ai-office.room-cleaned.v1";

const MEETING_TURNS = [4, 6, 8];
const TARGETS = ["web", "pickle"];

export const DEFAULT_PREFS = {
  orderTarget: "web",
  roomMode: "single", // "single" | "meeting"
  roomTurns: 4, // 4 | 6 | 8
  roomSingleTarget: "web", // "web" | "pickle"
};

function read(key) {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/* ---------- 환경설정 (대상 / 모드 / 턴 수) ---------- */

export function loadPrefs() {
  const stored = read(PREFS_KEY) || {};
  const prefs = { ...DEFAULT_PREFS };

  if (TARGETS.includes(stored.orderTarget)) prefs.orderTarget = stored.orderTarget;
  if (TARGETS.includes(stored.roomSingleTarget)) prefs.roomSingleTarget = stored.roomSingleTarget;
  if (stored.roomMode === "meeting" || stored.roomMode === "single") prefs.roomMode = stored.roomMode;
  const turns = Number(stored.roomTurns);
  if (MEETING_TURNS.includes(turns)) prefs.roomTurns = turns;

  return prefs;
}

export function savePrefs(prefs) {
  const next = {
    orderTarget: TARGETS.includes(prefs.orderTarget) ? prefs.orderTarget : DEFAULT_PREFS.orderTarget,
    roomMode: prefs.roomMode === "meeting" ? "meeting" : "single",
    roomTurns: MEETING_TURNS.includes(Number(prefs.roomTurns)) ? Number(prefs.roomTurns) : DEFAULT_PREFS.roomTurns,
    roomSingleTarget: TARGETS.includes(prefs.roomSingleTarget) ? prefs.roomSingleTarget : DEFAULT_PREFS.roomSingleTarget,
  };
  write(PREFS_KEY, next);
  return next;
}

/* ---------- 비서실 지시 목록 ---------- */

const ORDER_STATUS = ["sending", "pending", "done", "acked", "error"];

export function loadOrders() {
  const list = read(ORDERS_KEY);
  if (!Array.isArray(list)) return [];
  return list
    .filter((order) => order && typeof order === "object" && typeof order.question === "string")
    .map((order) => ({
      id: String(order.id || ""),
      itemId: order.itemId ? String(order.itemId) : "",
      target: TARGETS.includes(order.target) ? order.target : "web",
      question: order.question,
      status: ORDER_STATUS.includes(order.status) ? order.status : "pending",
      reply: typeof order.reply === "string" ? order.reply : "",
      createdAt: order.createdAt || new Date().toISOString(),
      repliedAt: order.repliedAt || "",
      acked: Boolean(order.acked),
      error: typeof order.error === "string" ? order.error : "",
    }))
    .filter((order) => order.id);
}

export function saveOrders(orders) {
  write(
    ORDERS_KEY,
    orders.map((order) => ({
      id: order.id,
      itemId: order.itemId || "",
      target: order.target,
      question: order.question,
      status: order.status,
      reply: order.reply || "",
      createdAt: order.createdAt,
      repliedAt: order.repliedAt || "",
      acked: Boolean(order.acked),
      error: order.error || "",
    }))
  );
}

/* ---------- 채팅방 '정리' 상태 (화면 전용) ---------- */

export function loadCleanedIds() {
  const list = read(CLEANED_KEY);
  if (!Array.isArray(list)) return [];
  return list.filter((id) => typeof id === "string" && id);
}

export function saveCleanedIds(ids) {
  write(CLEANED_KEY, Array.from(new Set(ids.filter((id) => typeof id === "string" && id))));
}
