/**
 * 탭 1 · 비서실 지시
 *
 * 대상(메타 뮤즈 source="web" / 피클AI source="pickle")을 고르고 한 번 묻습니다.
 *   POST /api/muse-chat/send  { meeting_turns: 1 }
 * 답변은 25초마다 확인하고, 화면에 뜨는 즉시 "완료"로 바꾼 뒤 /api/muse-chat/ack 합니다.
 */

import { api, ApiError, AuthError } from "./api.js";
import { loadOrders, saveOrders, loadPrefs, savePrefs } from "./state.js";
import { targetLabel, sourceForTarget } from "./people.js";
import { formatTime, minutesFromNow } from "./format.js";
import { el, clear, toast, setSegmentActive } from "./ui.js";

export const ORDER_POLL_MS = 25000;

const STATUS_TEXT = {
  sending: "보내는 중",
  pending: "대기 중",
  done: "완료",
  acked: "완료",
  error: "실패",
};

export function createOrdersView({ onAuthLost } = {}) {
  const nodes = {
    target: document.getElementById("order-target"),
    input: document.getElementById("order-input"),
    send: document.getElementById("order-send"),
    hint: document.getElementById("order-hint"),
    list: document.getElementById("orders-list"),
    empty: document.getElementById("orders-empty"),
    count: document.getElementById("order-count"),
  };

  const state = {
    orders: loadOrders(),
    prefs: loadPrefs(),
    polling: false,
    timer: null,
    sending: false,
    lastPollAt: null,
  };

  /* ---------- 대상 ---------- */

  function applyTarget(target, { persist = true } = {}) {
    state.prefs.orderTarget = target === "pickle" ? "pickle" : "web";
    if (persist) state.prefs = savePrefs(state.prefs);
    const label = targetLabel(sourceForTarget(state.prefs.orderTarget));
    if (nodes.target) {
      const active = nodes.target.querySelector(`[data-target="${state.prefs.orderTarget}"]`);
      setSegmentActive(nodes.target, active);
    }
    if (nodes.input) nodes.input.placeholder = `${label}에게 지시할 내용을 적어 주세요`;
    if (nodes.hint) nodes.hint.textContent = `보내면 ${label}의 답을 25초마다 확인해요.`;
  }

  nodes.target?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-target]");
    if (!button) return;
    applyTarget(button.dataset.target);
  });

  /* ---------- 상태 표시 ---------- */

  function setBusy(busy) {
    state.sending = busy;
    if (nodes.send) {
      nodes.send.disabled = busy;
      nodes.send.textContent = busy ? "보내는 중…" : "지시 보내기";
    }
  }

  function chip(status) {
    return el("span", {
      class: "chip",
      dataset: { tone: status === "acked" ? "done" : status },
      text: STATUS_TEXT[status] || status,
    });
  }

  function statusLine(order) {
    if (order.status === "error") {
      return el("div", { class: "order-status" }, chip("error"), el("span", { text: order.error || "보내지 못했어요." }));
    }
    if (order.status === "sending") {
      return el("div", { class: "order-status" }, chip("sending"), el("span", { text: "서버에 전달하고 있어요." }));
    }
    if (order.status === "pending") {
      return el(
        "div",
        { class: "order-status" },
        chip("pending"),
        el("span", { class: "spinner", "aria-hidden": "true" }),
        el("span", { text: `답변을 기다려요 · 25초마다 확인 (${minutesFromNow(order.createdAt)} 시작)` })
      );
    }
    return el(
      "div",
      { class: "order-status" },
      chip(order.status),
      el("span", { text: order.status === "acked" ? "답변 확인 완료" : "답변이 도착했어요" }),
      el("span", { text: formatTime(order.repliedAt) })
    );
  }

  function renderOrder(order) {
    const card = el("article", {
      class: `order order--${order.target === "pickle" ? "pickle" : "muse"}`,
      dataset: { orderId: order.id },
    });

    const head = el(
      "div",
      { class: "order-head" },
      el(
        "span",
        { class: "order-who" },
        el("span", { class: `dot dot--${order.target === "pickle" ? "pickle" : "muse"}`, "aria-hidden": "true" }),
        el("span", { text: `→ ${targetLabel(sourceForTarget(order.target))}` })
      ),
      el("span", { text: formatTime(order.createdAt) })
    );

    card.append(head, el("p", { class: "order-question", text: order.question }), statusLine(order));

    if (order.reply) {
      card.append(
        el(
          "div",
          { class: "order-reply" },
          el("span", { class: "order-reply-label", text: `${targetLabel(sourceForTarget(order.target))}의 답변` }),
          el("span", { text: order.reply })
        )
      );
    }
    return card;
  }

  function render() {
    if (!nodes.list) return;
    clear(nodes.list);
    const ordered = [...state.orders].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    for (const order of ordered) nodes.list.append(renderOrder(order));
    if (nodes.empty) nodes.empty.hidden = ordered.length > 0;
    if (nodes.count) nodes.count.textContent = String(ordered.length);
  }

  function persist() {
    saveOrders(state.orders);
  }

  /* ---------- 보내기 ---------- */

  function newId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
    return `local_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;
  }

  async function send() {
    if (state.sending) return;
    const text = (nodes.input?.value || "").trim();
    if (!text) {
      toast("보낼 질문을 먼저 적어 주세요.");
      nodes.input?.focus();
      return;
    }

    const order = {
      id: newId(),
      itemId: "",
      target: state.prefs.orderTarget,
      question: text,
      status: "sending",
      reply: "",
      createdAt: new Date().toISOString(),
      repliedAt: "",
      acked: false,
      error: "",
    };

    state.orders.push(order);
    persist();
    render();
    setBusy(true);

    try {
      const result = await api.send({
        message: text,
        source: sourceForTarget(order.target),
        meetingTurns: 1,
      });
      const item = result && result.item ? result.item : null;
      order.itemId = item && item.id ? String(item.id) : "";
      order.status = order.itemId ? "pending" : "error";
      if (!order.itemId) order.error = "서버가 항목 번호를 돌려주지 않았어요.";
      persist();
      render();
      if (nodes.input) {
        nodes.input.value = "";
      }
      ensurePolling();
      if (order.status === "pending") poll({ manual: true });
    } catch (error) {
      order.status = "error";
      order.error = error instanceof ApiError ? error.message : "보내지 못했어요.";
      persist();
      render();
      if (error instanceof AuthError) onAuthLost?.();
      else toast(order.error, { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  nodes.send?.addEventListener("click", send);
  nodes.input?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      send();
    }
  });

  /* ---------- 25초 폴링 ---------- */

  function ensurePolling() {
    if (state.timer) return;
    state.timer = setInterval(() => {
      if (document.hidden) return;
      poll();
    }, ORDER_POLL_MS);
  }

  async function poll({ manual = false } = {}) {
    const waiting = state.orders.filter((order) => order.status === "pending" && order.itemId);
    if (!waiting.length || state.polling) return;
    state.polling = true;
    try {
      const result = await api.unackedReplies();
      const items = result && Array.isArray(result.items) ? result.items : [];
      let changed = false;

      for (const item of items) {
        const order = state.orders.find((entry) => entry.itemId && entry.itemId === item.id);
        if (!order || order.status !== "pending") continue;
        order.reply = typeof item.reply === "string" ? item.reply : "";
        order.repliedAt = item.replied_at || new Date().toISOString();
        order.status = "done";
        changed = true;
      }

      if (changed) {
        persist();
        render(); // 답변이 화면에 뜨는 즉시 완료 표시
      }

      // 화면에 표시한 답변은 바로 확인 처리
      const toAck = state.orders.filter(
        (order) => order.status === "done" && order.itemId && order.ackTries !== 9
      );
      for (const order of toAck) {
        try {
          await api.ack(order.itemId);
          order.acked = true;
          order.status = "acked";
          persist();
          render();
        } catch (error) {
          if (error instanceof AuthError) {
            onAuthLost?.();
            return;
          }
          order.ackTries = Math.min(9, (order.ackTries || 0) + 1);
          if (order.ackTries >= 3) {
            order.ackTries = 9; // 더 시도하지 않음
            order.acked = false;
            persist();
            render();
          }
        }
      }

      state.lastPollAt = new Date();
    } catch (error) {
      if (error instanceof AuthError) {
        onAuthLost?.();
        return;
      }
      if (manual) toast(error.message || "답변을 확인하지 못했어요.", { tone: "error" });
    } finally {
      state.polling = false;
    }
  }

  /* ---------- 수명주기 ---------- */

  function onShow() {
    if (state.orders.some((order) => order.status === "pending")) {
      ensurePolling();
      poll();
    }
  }

  function init() {
    applyTarget(state.prefs.orderTarget, { persist: false });
    render();
    if (state.orders.some((order) => order.status === "pending" && order.itemId)) {
      ensurePolling();
      poll();
    }
  }

  function stop() {
    if (state.timer) {
      clearInterval(state.timer);
      state.timer = null;
    }
  }

  return { init, onShow, poll, render, stop };
}
