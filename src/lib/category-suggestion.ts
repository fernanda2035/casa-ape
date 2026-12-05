/** Matches an answer to one of the household's existing categories (case and accent insensitive). */
const norm = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase().replace(/^["'.\s]+|["'.\s]+$/g, '');
export function matchCategory(answer: string, categories: string[]): string | null {
  const wanted = norm(answer);
  if (!wanted) return null;
  return categories.find((name) => norm(name) === wanted) ?? null;
}

/** Lowercase, accent-free text with punctuation turned into single spaces. */
const simplify = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const words = (value: string) => new Set(value.split(' ').filter((word) => word.length >= 3));

/**
 * Suggests a category from the household's own past entries, locally and without any network call.
 * Each past entry adds 10 points to its category when the description is the same, otherwise
 * 1 point per shared word of 3+ letters. Returns the best-scoring category, or null if none scored.
 */
export function suggestFromHistory(description: string, history: { description: string; category: string }[]): string | null {
  const text = simplify(description);
  if (!text) return null;
  const wanted = words(text);
  const scores = new Map<string, number>();
  for (const item of history) {
    const other = simplify(item.description);
    let points = 0;
    if (other === text) points = 10;
    else for (const word of words(other)) if (wanted.has(word)) points += 1;
    if (points > 0) scores.set(item.category, (scores.get(item.category) ?? 0) + points);
  }
  let best: string | null = null;
  let bestScore = 0;
  for (const [category, score] of scores) if (score > bestScore) { best = category; bestScore = score; }
  return best;
}
