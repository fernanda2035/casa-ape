/** How a person prefers the app to refer to them (profiles.pronoun). */
export const pronouns = ['feminino', 'masculino', 'neutro'] as const;
export type Pronoun = typeof pronouns[number];
export const pronounLabels: Record<Pronoun, string> = { feminino: 'Feminino', masculino: 'Masculino', neutro: 'Neutro' };
/** Any stored value outside the three options counts as neutral. */
export const asPronoun = (value: unknown): Pronoun => (pronouns as readonly unknown[]).includes(value) ? value as Pronoun : 'neutro';

/**
 * Picks the wording for a person's pronoun. Use only where no neutral sentence exists:
 * the app always prefers a sentence that does not depend on gender.
 */
export function byPronoun<T>(pronoun: unknown, words: Record<Pronoun, T>): T {
  return words[asPronoun(pronoun)];
}

/** Role names shown on screen; the database values (owner, partner) stay the same. */
export function roleLabel(role: string | null | undefined) {
  return role === 'owner' ? 'Responsável pela casa' : 'Membro';
}
