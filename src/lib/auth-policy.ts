export function requiresAuthenticator(currentLevel: string | null, nextLevel: string | null) {
  return nextLevel === 'aal2' && currentLevel !== 'aal2';
}