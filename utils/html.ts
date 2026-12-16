/**
 * General-purpose helpers for working with HTML and the DOM. Non-specific for gradescope
 */

/**
 * Escapes characters that have special meaning in HTML so text can be safely
 * placed inside `innerHTML`.
 *
 * Use this for any user-typed or page-supplied text (e.g. group names) before
 * putting it in an HTML string. Otherwise text like `<b>` would be parsed as
 * markup instead of shown as text.
 *
 * @param s - The raw text to escape.
 * @returns The text with `& < > " '` replaced by their HTML entities.
 *
 * @example
 * escapeHtml('Tom & "Jerry"'); // 'Tom &amp; &quot;Jerry&quot;'
 */
function escapeHtml(s: string): string {
  const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  } as const;
  return s.replace(/[&<>"']/g, (c) => map[c as keyof typeof map]);
}

/**
 * Checks whether an event target is somewhere the user can type text.
 *
 * Keyboard shortcuts should call this first and return early when it is true,
 * so they don't hijack keys (like space) while someone is typing.
 *
 * @param target - Usually `event.target` from a keyboard event.
 * @returns `true` if the target is, or is inside, an `input`, `textarea`,
 *   `select`, or `contenteditable` element; `false` otherwise (including for
 *   `null` or non-element targets).
 *
 * @example
 * if (isTypingTarget(e.target)) return;
 */
function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest('input, textarea, select, [contenteditable="true"]') !== null
  );
}

export { escapeHtml, isTypingTarget };