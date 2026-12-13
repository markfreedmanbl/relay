import React from "react";
export function Count({ n }) {
  return (
    <strong aria-label={String(n)}>
      {String(n)
        .split("")
        .map((d, i) => (
          <span
            aria-hidden
            key={i + d}
            style={{ animationDelay: i * 55 + "ms" }}
          >
            {d}
          </span>
        ))}
    </strong>
  );
}
export function Loading({ n = 1 }) {
  return (
    <div aria-label="Loading" role="status">
      {Array.from({ length: n }, (_, i) => (
        <div className="skeleton" key={i}>
          <div />
          <span />
        </div>
      ))}
    </div>
  );
}
export function tilt(e) {
  if (
    e.pointerType !== "mouse" ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  const node = e.currentTarget,
    r = node.getBoundingClientRect();
  node.style.transform =
    "perspective(700px) rotateX(" +
    (0.5 - (e.clientY - r.top) / r.height) * 8 +
    "deg) rotateY(" +
    ((e.clientX - r.left) / r.width - 0.5) * 9 +
    "deg)";
}
export function dissolve(node) {
  if (!node || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const ghost = node.cloneNode();
  ghost.value = node.value;
  ghost.tabIndex = -1;
  const { top, left, width, height } = node.getBoundingClientRect();
  Object.assign(ghost.style, {
    position: "fixed",
    top: top + "px",
    left: left + "px",
    width: width + "px",
    height: height + "px",
    pointerEvents: "none",
    zIndex: 10,
  });
  document.body.append(ghost);
  ghost.animate([{ opacity: 1 }, { opacity: 0, filter: "blur(5px)" }], {
    duration: 200,
  }).onfinish = () => ghost.remove();
}
export function Flash({ message }) {
  return (
    <div role="status" className="flash">
      <svg viewBox="0 0 20 20">
        <path d="M2 10L8 16L18 4" />
      </svg>
      {message}
    </div>
  );
}
export function swap(fn) {
  if (
    document.startViewTransition &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    document.startViewTransition(fn).ready.catch(() => {});
  else fn();
}
