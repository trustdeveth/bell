"use client";

/** Opens the shell's search dialog by dispatching the same shortcut the shell listens for. */
export function HomeSearchButton() {
  return (
    <button
      type="button"
      className="dh-btn dh-search"
      onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true }))}
    >
      <svg width="14" height="14" viewBox="0 0 18 18" aria-hidden="true"><circle cx="7.5" cy="7.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="m12 12 4.5 4.5" stroke="currentColor" strokeWidth="1.8" /></svg>
      Search
      <kbd>/</kbd>
    </button>
  );
}
