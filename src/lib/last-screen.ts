const appScreens = ['/inicio', '/lancar', '/parcelas', '/ape', '/previsao', '/casa', '/projetos', '/pessoal'] as const;
export function validScreen(value: string | null): typeof appScreens[number] {
  return appScreens.find((screen) => screen === value) ?? '/inicio';
}
export function lastScreen(userId: string) {
  try { return validScreen(localStorage.getItem(`casa-screen:${userId}`)); } catch { return '/inicio' as const; }
}
export function rememberScreen(userId: string, pathname: string) {
  if (!appScreens.some((screen) => screen === pathname)) return;
  try { localStorage.setItem(`casa-screen:${userId}`, pathname); } catch { /* Navigation still works when storage is unavailable. */ }
}