/** Browser storage that never throws (private mode, blocked storage, server rendering). */
type Kind = 'local' | 'session';
const store = (kind: Kind): Storage | null => {
  try { return kind === 'local' ? window.localStorage : window.sessionStorage; } catch { return null; }
};
export function storageGet(kind: Kind, key: string): string | null {
  try { return store(kind)?.getItem(key) ?? null; } catch { return null; }
}
export function storageSet(kind: Kind, key: string, value: string) {
  try { store(kind)?.setItem(key, value); return true; } catch { return false; }
}
export function storageRemove(kind: Kind, key: string) {
  try { store(kind)?.removeItem(key); } catch { /* Nothing to remove when storage is unavailable. */ }
}
