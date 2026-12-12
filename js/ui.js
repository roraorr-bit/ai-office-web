/**
 * DOM 도우미 — 외부에서 온 문자열은 항상 textContent 로만 넣습니다.
 */

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value == null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "dataset") Object.assign(node.dataset, value);
    else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (value === true) node.setAttribute(key, "");
    else node.setAttribute(key, String(value));
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function clear(node) {
  if (!node) return;
  while (node.firstChild) node.removeChild(node.firstChild);
}

let toastTimer = null;

export function toast(message, { tone = "info", ms = 3200 } = {}) {
  const node = document.getElementById("toast");
  if (!node) return;
  node.textContent = message;
  node.dataset.tone = tone;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    node.hidden = true;
  }, ms);
}

export function setSegmentActive(container, activeButton) {
  if (!container) return;
  for (const button of container.querySelectorAll("button")) {
    const active = button === activeButton;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-checked", active ? "true" : "false");
  }
}

export function autoGrow(textarea, maxPx = 132) {
  if (!textarea) return;
  textarea.style.height = "auto";
  const next = Math.min(textarea.scrollHeight, maxPx);
  textarea.style.height = `${next}px`;
  textarea.style.overflowY = textarea.scrollHeight > maxPx ? "auto" : "hidden";
}
