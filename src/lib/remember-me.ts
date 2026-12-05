/** "Lembrar de mim": when off, the sign-in lasts only until the browser is closed. Stores only flags, never credentials. */
const KEEP_KEY = 'casa-remember-me';
const ALIVE_KEY = 'casa-session-alive';

export function setRememberMe(keep: boolean) {
  try {
    localStorage.setItem(KEEP_KEY, keep ? '1' : '0');
    sessionStorage.setItem(ALIVE_KEY, '1');
  } catch { /* Storage can be unavailable. */ }
}
export function getRememberMe() {
  try { return localStorage.getItem(KEEP_KEY) !== '0'; } catch { return true; }
}
/** True when the user chose not to be remembered and this is a new browser session. */
export function shouldEndForgottenSession() {
  try { return localStorage.getItem(KEEP_KEY) === '0' && sessionStorage.getItem(ALIVE_KEY) !== '1'; } catch { return false; }
}
