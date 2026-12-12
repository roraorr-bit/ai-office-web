/**
 * 텍스트·시간 표시 도우미.
 */

/** "[자동 회의 2/4] 주제: …" 머리말 */
const MEETING_HEADER = /^\[자동\s*회의\s*(\d+)\s*\/\s*(\d+)\]\s*(?:주제\s*[:：]\s*)?/;

/** 중계문에 붙는 "직전 답변:" 블록 시작 */
const RELAY_BLOCK = /\n\s*직전\s*답변\s*[:：]/;

export function parseMeetingHeader(text) {
  const match = String(text == null ? "" : text).match(MEETING_HEADER);
  if (!match) return null;
  return { turn: Number(match[1]), max: Number(match[2]) };
}

/**
 * 1턴 머리말([자동 회의 n/m] 주제:)을 떼고 주제 원문만 돌려줍니다.
 * 2턴 이후 중계문은 "직전 답변:" 앞의 주제까지만 남깁니다.
 */
export function topicText(text) {
  const raw = String(text == null ? "" : text);
  const header = raw.match(MEETING_HEADER);
  if (!header) {
    const relayAt = raw.search(RELAY_BLOCK);
    return (relayAt >= 0 ? raw.slice(0, relayAt) : raw).trim();
  }
  let rest = raw.slice(header[0].length);
  const relayAt = rest.search(RELAY_BLOCK);
  if (relayAt >= 0) rest = rest.slice(0, relayAt);
  return rest.trim();
}

/** 화면에 그릴 회의 정보 (아이템 필드 우선, 없으면 본문 머리말에서) */
export function meetingInfo(item) {
  const parsed = parseMeetingHeader(item && item.message);
  const max = Number(item && item.max_turns) || (parsed && parsed.max) || 0;
  const turn = Number(item && item.turn_index) || (parsed && parsed.turn) || 0;
  const isMeeting = Boolean(
    (item && item.meeting_id) || (max >= 2 && turn >= 1) || (parsed && parsed.max >= 2)
  );
  if (!isMeeting || !max || !turn) return null;
  return { turn, max };
}

export function formatTime(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("ko-KR", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(date);
  } catch {
    return "";
  }
}

export function formatClock(date = new Date()) {
  try {
    return new Intl.DateTimeFormat("ko-KR", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(date);
  } catch {
    return "";
  }
}

export function minutesFromNow(iso) {
  if (!iso) return "";
  const started = new Date(iso).getTime();
  if (Number.isNaN(started)) return "";
  const minutes = Math.max(0, Math.round((Date.now() - started) / 60000));
  if (minutes < 1) return "방금 전";
  return `${minutes}분 전`;
}
