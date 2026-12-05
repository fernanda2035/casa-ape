/** Matches the model's answer to one of the household's existing categories (case and accent insensitive). */
const norm = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/^["'.\s]+|["'.\s]+$/g, '');
export function matchCategory(answer: string, categories: string[]): string | null {
  const wanted = norm(answer);
  if (!wanted) return null;
  return categories.find((name) => norm(name) === wanted) ?? null;
}
