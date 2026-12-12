/**
 * 3인 구분 — 나(대표님) / 피클AI / 메타 뮤즈.
 *
 * 릴레이의 source 값은 "이 턴이 누구에게 가는지"입니다.
 *   web, agent-room → 메타 뮤즈 쪽
 *   pickle          → 피클AI
 * 그래서 답변(reply)의 주인은 source 로 정해집니다.
 */

export const ME = { key: "me", name: "나 · 대표님", initial: "대", tone: "me" };
export const PICKLE = { key: "pickle", name: "피클AI", initial: "피", tone: "pickle" };
export const MUSE = { key: "muse", name: "메타 뮤즈", initial: "뮤", tone: "muse" };

export function personForSource(source) {
  return source === "pickle" ? PICKLE : MUSE;
}

export function targetLabel(source) {
  return source === "pickle" ? PICKLE.name : MUSE.name;
}

/** 화면의 대상 선택값 → 릴레이 source */
export function sourceForTarget(target) {
  return target === "pickle" ? "pickle" : "web";
}
