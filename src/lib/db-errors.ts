/**
 * Database errors shown on screen. The text comes from the error code only, never from
 * the database message (which can expose table, column or policy names).
 */
export type DbError = { code?: string | null } | null | undefined;

const common: Record<string, string> = {
  '42501': 'Você não tem permissão para isso. Se o autenticador estiver ativado, confirme o código.',
  '40001': 'Os dados mudaram enquanto você salvava. Atualize a página e tente de novo.',
  '40P01': 'Os dados mudaram enquanto você salvava. Atualize a página e tente de novo.',
  '55P03': 'Os dados estão ocupados agora. Nada foi alterado; tente de novo.',
  '57014': 'A operação demorou demais. Nada foi alterado; tente de novo.',
  '23503': 'Algo ligado a este registro não existe mais. Atualize a página.',
  '23505': 'Esse registro já existe.',
  '23514': 'Algum valor está fora do permitido. Confira os campos.',
  '22023': 'Algum valor está fora do permitido. Confira os campos.',
  '22P02': 'Algum valor está em formato inválido. Confira os campos.',
  '22007': 'Alguma data está inválida. Confira os campos.',
  '22008': 'Alguma data está inválida. Confira os campos.',
  P0002: 'Registro não encontrado. Atualize a página.',
  PGRST116: 'Registro não encontrado. Atualize a página.',
};

/** Message for a failed database call: per-call text for a code, then the common text, then `fallback`. */
export function dbMessage(error: DbError, fallback: string, byCode: Record<string, string> = {}) {
  const code = error?.code ?? '';
  return byCode[code] ?? common[code] ?? fallback;
}
export function dbError(error: DbError, fallback: string, byCode: Record<string, string> = {}) {
  return new Error(dbMessage(error, fallback, byCode));
}
