// Scoped styles for PySandbox (class prefix `pysb-`). Uses the app's CSS custom properties from
// styles.css with fallbacks, so the component also renders sensibly in isolation.
export const PYSANDBOX_CSS = `
.pysb { display: flex; flex-direction: column; gap: 12px; color: var(--text, #e8edf3); }
.pysb-panel { background: var(--surface, #121821); border: 1px solid var(--line, #263142); border-radius: var(--radius, 14px); padding: 12px; }
.pysb-h { margin: 0 0 8px; font-size: 13px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: var(--muted, #8c99ab); }
.pysb-pseudo { margin: 0; padding: 0; list-style: none; counter-reset: pysb; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 14px; line-height: 1.55; }
.pysb-pseudo li { counter-increment: pysb; display: grid; grid-template-columns: 2.2em 1fr; white-space: pre-wrap; overflow-wrap: anywhere; }
.pysb-pseudo li::before { content: counter(pysb); color: var(--muted, #8c99ab); text-align: right; padding-right: .8em; user-select: none; }
.pysb-editor { width: 100%; box-sizing: border-box; min-height: 180px; resize: vertical; background: var(--bg, #0b0f14); color: var(--text, #e8edf3);
  border: 1px solid var(--line, #263142); border-radius: 10px; padding: 10px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 16px; line-height: 1.5; tab-size: 4; white-space: pre; overflow-x: auto; }
.pysb-editor:focus-visible, .pysb-btn:focus-visible { outline: 2px solid var(--blue, #3b82f6); outline-offset: 2px; }
.pysb-meta { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-top: 6px; font-size: 12px; color: var(--muted, #8c99ab); }
.pysb-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.pysb-btn { min-height: var(--tap, 44px); min-width: var(--tap, 44px); padding: 0 14px; border-radius: 10px; border: 1px solid var(--line, #263142);
  background: var(--surface-2, #1a2230); color: var(--text, #e8edf3); font: inherit; font-size: 15px; cursor: pointer; }
.pysb-btn[disabled] { opacity: .55; cursor: not-allowed; }
.pysb-btn-primary { flex: 1 1 100%; min-height: var(--primary-h, 56px); background: var(--blue, #3b82f6); border-color: transparent; color: #fff; font-weight: 600; font-size: 16px; }
@media (min-width: 560px) { .pysb-btn-primary { flex: 1 1 auto; } }
.pysb-status { font-size: 14px; color: var(--muted, #8c99ab); }
.pysb-error { border-color: var(--red, #ef4444); }
.pysb-error p { margin: 0 0 10px; }
.pysb-results { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 6px; }
.pysb-row { display: grid; grid-template-columns: 24px 1fr; gap: 8px; align-items: start; font-size: 14px; }
.pysb-icon { font-weight: 700; text-align: center; }
.pysb-pass .pysb-icon { color: var(--green, #22c55e); }
.pysb-fail .pysb-icon { color: var(--red, #ef4444); }
.pysb-pending .pysb-icon { color: var(--muted, #8c99ab); }
.pysb-msg { display: block; margin-top: 2px; color: var(--muted, #8c99ab); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 13px; overflow-wrap: anywhere; white-space: pre-wrap; }
.pysb-summary { margin: 10px 0 0; font-weight: 600; }
.pysb-allpass { color: var(--green, #22c55e); }
.pysb-out { margin: 8px 0 0; padding: 8px; background: var(--bg, #0b0f14); border-radius: 8px; font-size: 13px; white-space: pre-wrap; overflow-wrap: anywhere; }
.pysb-hints { margin: 8px 0 0; padding-left: 1.2em; }
.pysb-solution { margin: 0 0 8px; padding: 10px; background: var(--bg, #0b0f14); border-radius: 8px; font-size: 14px; white-space: pre; overflow-x: auto; }
@media (prefers-reduced-motion: no-preference) { .pysb-btn { transition: background-color .15s ease, opacity .15s ease; } }
`;
