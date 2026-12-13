/**
 * 탭 2 · 에이전트 채팅방
 *
 * - 28초마다 GET /api/agent-chat/feed 로 대화를 동기화합니다.
 * - '🔄 새로고침'은 28초를 기다리지 않고 바로 피드를 다시 받아옵니다
 *   (불러오는 동안 버튼은 '동기화 중…'으로 잠기고, 끝나면 돌아옵니다).
 * - 나(대표님)는 오른쪽 노랑, 피클AI는 왼쪽 민트, 메타 뮤즈는 왼쪽 연보라.
 * - 1턴 머리말([자동 회의 n/m] 주제:)은 떼고 주제만 보여 줍니다.
 * - 2턴 이후 중계문은 노란 말풍선 대신 가운데 한 줄 배지로 접습니다.
 * - '정리·되돌리기'는 화면(클라이언트 상태)에서만 동작합니다.
 */

import { api, ApiError, AuthError } from "./api.js";
import { loadPrefs, savePrefs, loadCleanedIds, saveCleanedIds } from "./state.js";
import { ME, personForSource, targetLabel, sourceForTarget } from "./people.js";
import { meetingInfo, topicText, formatTime, formatClock } from "./format.js";
import { el, clear, toast, setSegmentActive, autoGrow } from "./ui.js";

export const FEED_SYNC_MS = 28000;

function turnPill(meeting) {
  return el("span", { class: "turn-pill", text: `회의 ${meeting.turn}/${meeting.max}` });
}

function bubbleRow(person, text, { meeting = null, time = "" } = {}) {
  const mine = person.key === ME.key;
  return el(
    "div",
    { class: `msg${mine ? " msg--me" : ""}` },
    el("span", { class: `avatar avatar--${person.tone}`, "aria-hidden": "true", text: person.initial }),
    el(
      "div",
      { class: "msg-body" },
      el(
        "span",
        { class: "msg-name" },
        el("span", { text: person.name }),
        meeting ? turnPill(meeting) : null,
        time ? el("span", { text: time }) : null
      ),
      el("div", { class: `bubble bubble--${person.tone}`, text })
    )
  );
}

function relayBadge(item, meeting) {
  return el(
    "div",
    { class: "relay" },
    el("span", {
      class: "relay-badge",
      text: `🤝 회의 ${meeting.turn}/${meeting.max} · ${targetLabel(item.source)}에게 전달 중`,
    })
  );
}

function waitingRow(meeting) {
  return el(
    "div",
    { class: "msg" },
    el(
      "div",
      { class: "msg-body" },
      el(
        "div",
        { class: "waiting" },
        el("span", { class: "spinner", "aria-hidden": "true" }),
        el("span", { text: "다음 답변을 기다려요" }),
        meeting ? turnPill(meeting) : null
      )
    )
  );
}

export function createRoomView({ onAuthLost } = {}) {
  const nodes = {
    feed: document.getElementById("room-feed"),
    empty: document.getElementById("room-empty"),
    sync: document.getElementById("room-sync"),
    refresh: document.getElementById("room-refresh"),
    clean: document.getElementById("room-clean"),
    mode: document.getElementById("room-mode"),
    turns: document.getElementById("room-turns"),
    target: document.getElementById("room-target"),
    hint: document.getElementById("room-hint"),
    input: document.getElementById("room-input"),
    send: document.getElementById("room-send"),
  };

  const state = {
    items: [],
    prefs: loadPrefs(),
    cleaned: new Set(loadCleanedIds()),
    timer: null,
    refreshing: false,
    sending: false,
    lastSyncAt: null,
  };

  /* ---------- 동기화 ---------- */

  // 진행 중인 동기화 요청. 자동 동기화와 새로고침이 겹치면 같은 요청을 함께 기다립니다.
  let inflight = null;

  function sync(options = {}) {
    if (inflight) return inflight;
    inflight = doSync(options).finally(() => {
      inflight = null;
    });
    return inflight;
  }

  function ensureTimer() {
    if (state.timer) return;
    state.timer = setInterval(() => {
      if (document.hidden) return;
      sync();
    }, FEED_SYNC_MS);
  }

  async function doSync({ manual = false, silent = false } = {}) {
    if (!silent && nodes.sync) nodes.sync.textContent = "동기화 중…";
    try {
      const result = await api.feed(100);
      const items = result && Array.isArray(result.items) ? result.items : [];
      state.items = items;
      state.lastSyncAt = new Date();
      render({ keepScroll: !manual });
      if (nodes.sync) {
        nodes.sync.textContent = `마지막 동기화 ${formatClock(state.lastSyncAt)} · 28초마다`;
      }
      return true;
    } catch (error) {
      if (error instanceof AuthError) {
        onAuthLost?.();
        return false;
      }
      if (nodes.sync) nodes.sync.textContent = "동기화 실패 · 28초 뒤 다시 시도";
      if (manual) toast(error.message || "대화를 불러오지 못했어요.", { tone: "error" });
      return false;
    }
  }

  /* ---------- 수동 새로고침 ---------- */

  const REFRESH_MIN_MS = 400; // 응답이 너무 빠를 때도 "동기화 중…"이 눈에 보이도록

  function setRefreshing(busy) {
    state.refreshing = busy;
    if (!nodes.refresh) return;
    nodes.refresh.disabled = busy;
    nodes.refresh.textContent = busy ? "동기화 중…" : "🔄 새로고침";
    if (busy) nodes.refresh.setAttribute("aria-busy", "true");
    else nodes.refresh.removeAttribute("aria-busy");
  }

  async function refresh() {
    if (state.refreshing) return;
    setRefreshing(true);
    try {
      await Promise.all([
        sync({ manual: true }),
        new Promise((resolve) => setTimeout(resolve, REFRESH_MIN_MS)),
      ]);
    } finally {
      setRefreshing(false);
    }
  }

  nodes.refresh?.addEventListener("click", refresh);

  /* ---------- 그리기 ---------- */

  function nearBottom() {
    const node = nodes.feed;
    if (!node) return true;
    return node.scrollHeight - node.scrollTop - node.clientHeight < 96;
  }

  function scrollToBottom() {
    if (!nodes.feed) return;
    nodes.feed.scrollTop = nodes.feed.scrollHeight;
    requestAnimationFrame(() => {
      if (nodes.feed) nodes.feed.scrollTop = nodes.feed.scrollHeight;
    });
  }

  function cleanedBanner() {
    const count = state.cleaned.size;
    return el(
      "div",
      { class: "cleaned" },
      el("p", {}, el("span", { text: `화면을 정리했어요 · 숨긴 대화 ${count}개` }))
    );
  }

  function render({ keepScroll = true } = {}) {
    if (!nodes.feed) return;
    const stick = keepScroll ? nearBottom() : true;
    clear(nodes.feed);

    if (state.cleaned.size) nodes.feed.append(cleanedBanner());

    const visible = state.items.filter((item) => item && item.id && !state.cleaned.has(item.id));

    for (const item of visible) {
      const meeting = meetingInfo(item);
      const relayTurn = Boolean(meeting && meeting.turn >= 2);

      if (relayTurn) {
        nodes.feed.append(relayBadge(item, meeting));
      } else {
        const text = topicText(item.message);
        if (text) {
          nodes.feed.append(bubbleRow(ME, text, { meeting, time: formatTime(item.created_at) }));
        }
      }

      if (item.status === "done" && item.reply) {
        nodes.feed.append(
          bubbleRow(personForSource(item.source), String(item.reply), {
            meeting,
            time: formatTime(item.replied_at),
          })
        );
      }

      if (item.status === "pending") {
        nodes.feed.append(waitingRow(meeting));
      }
    }

    if (nodes.empty) nodes.empty.hidden = visible.length > 0 || state.cleaned.size > 0;
    if (stick) scrollToBottom();
    updateCleanButton();
  }

  function updateCleanButton() {
    if (!nodes.clean) return;
    nodes.clean.textContent = state.cleaned.size ? "↩️ 되돌리기" : "🧹 정리";
    nodes.clean.disabled = !state.cleaned.size && state.items.length === 0;
  }

  /* ---------- 정리 · 되돌리기 (화면 전용) ---------- */

  function clean() {
    if (!state.items.length) {
      toast("정리할 대화가 없어요.");
      return;
    }
    state.cleaned = new Set(state.items.map((item) => item.id).filter(Boolean));
    saveCleanedIds([...state.cleaned]);
    render({ keepScroll: false });
  }

  function undoClean() {
    state.cleaned = new Set();
    saveCleanedIds([]);
    render({ keepScroll: false });
    scrollToBottom();
  }

  function toggleClean() {
    if (state.cleaned.size) undoClean();
    else clean();
  }

  nodes.clean?.addEventListener("click", toggleClean);

  /* ---------- 입력창 토글 · 턴 알약 ---------- */

  function applyPrefs({ persist = true } = {}) {
    if (persist) state.prefs = savePrefs(state.prefs);
    const meetingMode = state.prefs.roomMode === "meeting";

    if (nodes.mode) {
      setSegmentActive(nodes.mode, nodes.mode.querySelector(`[data-mode="${state.prefs.roomMode}"]`));
    }
    if (nodes.turns) {
      nodes.turns.hidden = !meetingMode;
      setSegmentActive(nodes.turns, nodes.turns.querySelector(`[data-turns="${state.prefs.roomTurns}"]`));
    }
    if (nodes.target) {
      nodes.target.hidden = meetingMode;
      setSegmentActive(nodes.target, nodes.target.querySelector(`[data-target="${state.prefs.roomSingleTarget}"]`));
    }

    const turns = state.prefs.roomTurns;
    const who = targetLabel(sourceForTarget(state.prefs.roomSingleTarget));

    if (nodes.hint) {
      nodes.hint.textContent = meetingMode
        ? `메타 뮤즈와 피클AI가 ${turns}턴 주고받아요. 턴마다 답변을 기다려요.`
        : `${who}에게 한 번 묻고 답을 받아요.`;
    }
    if (nodes.input) {
      nodes.input.placeholder = meetingMode
        ? `${turns}턴 회의 주제`
        : `${who}에게 질문`;
      autoGrow(nodes.input);
    }
  }

  nodes.mode?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-mode]");
    if (!button) return;
    state.prefs.roomMode = button.dataset.mode === "meeting" ? "meeting" : "single";
    applyPrefs();
  });

  nodes.turns?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-turns]");
    if (!button) return;
    const turns = Number(button.dataset.turns);
    if (![4, 6, 8].includes(turns)) return;
    state.prefs.roomTurns = turns;
    applyPrefs();
  });

  nodes.target?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-target]");
    if (!button) return;
    state.prefs.roomSingleTarget = button.dataset.target === "pickle" ? "pickle" : "web";
    applyPrefs();
  });

  /* ---------- 보내기 ---------- */

  function setBusy(busy) {
    state.sending = busy;
    if (nodes.send) {
      nodes.send.disabled = busy;
      nodes.send.textContent = busy ? "보내는 중…" : "보내기";
    }
  }

  async function send() {
    if (state.sending) return;
    const text = (nodes.input?.value || "").trim();
    if (!text) {
      toast("보낼 내용을 먼저 적어 주세요.");
      nodes.input?.focus();
      return;
    }

    const meetingMode = state.prefs.roomMode === "meeting";
    const payload = {
      message: text,
      source: meetingMode ? "agent-room" : sourceForTarget(state.prefs.roomSingleTarget),
      meetingTurns: meetingMode ? state.prefs.roomTurns : 1,
      topic: meetingMode ? text : undefined,
    };

    setBusy(true);
    try {
      await api.send(payload);
      if (nodes.input) {
        nodes.input.value = "";
        autoGrow(nodes.input);
      }
      await sync({ manual: true, silent: true });
    } catch (error) {
      if (error instanceof AuthError) {
        onAuthLost?.();
        return;
      }
      toast(error instanceof ApiError ? error.message : "보내지 못했어요.", { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  nodes.send?.addEventListener("click", send);
  nodes.input?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      send();
    }
  });
  nodes.input?.addEventListener("input", () => autoGrow(nodes.input));

  /* ---------- 수명주기 ---------- */

  function onShow() {
    ensureTimer();
    const stale = !state.lastSyncAt || Date.now() - state.lastSyncAt.getTime() > 5000;
    if (stale) sync({ silent: Boolean(state.lastSyncAt) });
  }

  function init() {
    applyPrefs({ persist: false });
    updateCleanButton();
    render({ keepScroll: false });
    ensureTimer();
    sync({ silent: true });
  }

  function stop() {
    if (state.timer) {
      clearInterval(state.timer);
      state.timer = null;
    }
  }

  return { init, onShow, sync, refresh, render, stop };
}
