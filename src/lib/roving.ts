/**
 * Arrow-key movement for tabs and radio groups (roving tabindex): the next index for a key,
 * wrapping at the ends, or null when the key does not move the selection.
 */
export function arrowIndex(key: string, index: number, length: number): number | null {
  if (length <= 0) return null;
  if (key === 'ArrowRight' || key === 'ArrowDown') return (index + 1) % length;
  if (key === 'ArrowLeft' || key === 'ArrowUp') return (index - 1 + length) % length;
  if (key === 'Home') return 0;
  if (key === 'End') return length - 1;
  return null;
}

/** Moves focus to the option at `index` inside the same group (the element with the given role). */
export function focusSibling(from: HTMLElement, role: string, index: number) {
  const group = from.closest(role === 'tab' ? '[role="tablist"]' : '[role="radiogroup"]');
  group?.querySelectorAll<HTMLElement>(`[role="${role}"]`)[index]?.focus();
}
