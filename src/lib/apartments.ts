import type { Row, Snapshot } from './casa-types';

/** Tables whose rows belong to one apartment plan (apartment_id). */
export const apartmentTables = ['property_plan', 'property_commitments', 'property_series', 'property_series_payments', 'works_progress', 'apartment_fund_entries'] as const;
export const DELETE_APARTMENT_WARNING = 'Isso apaga contrato, parcelas e obra deste planejamento. Se já houver pagamentos ou movimentos na caixinha, arquive em vez de excluir.';
export const ARCHIVE_APARTMENT_WARNING = 'Arquivar esconde este planejamento do seletor. Os pagamentos já registrados continuam contando no saldo, e dá para restaurar em Projetos.';

const byAge = (a: Row<'apartments'>, b: Row<'apartments'>) => a.created_at.localeCompare(b.created_at) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
/** The household's active apartment plans, oldest first (the first one is the default). Archived plans are left out. */
export function householdApartments(snapshot: Snapshot, householdId: string): Row<'apartments'>[] {
  return snapshot.apartments.filter((apartment) => apartment.household_id === householdId && !apartment.archived_at).sort(byAge);
}
/** Archived plans of the household, oldest first: listed in Projetos to be restored. */
export function archivedApartments(snapshot: Snapshot, householdId: string): Row<'apartments'>[] {
  return snapshot.apartments.filter((apartment) => apartment.household_id === householdId && apartment.archived_at).sort(byAge);
}

/** The URL choice wins, then the last apartment seen, then the first one; ids from another household are ignored. */
export function pickApartment(apartments: Pick<Row<'apartments'>, 'id'>[], fromUrl?: string | null, remembered?: string | null): string | null {
  for (const id of [fromUrl, remembered]) if (id && apartments.some((apartment) => apartment.id === id)) return id;
  return apartments[0]?.id ?? null;
}

/**
 * The snapshot seen through one apartment: its contract, schedule, works and fund only.
 * Payments on another active apartment's items leave too, so Início, Apê and Previsão count one plan.
 * Payments already made on archived plans stay: that money has left the account, so the balance keeps it.
 */
export function forApartment(snapshot: Snapshot, apartmentId: string | null): Snapshot {
  const mine = <T extends { apartment_id: string }>(rows: T[]) => rows.filter((row) => row.apartment_id === apartmentId);
  const commitments = mine(snapshot.property_commitments);
  const series = mine(snapshot.property_series);
  const archived = new Set(snapshot.apartments.filter((apartment) => apartment.archived_at).map((apartment) => apartment.id));
  const counted = <T extends { id: string; apartment_id: string }>(rows: T[]) => new Set(rows.filter((row) => row.apartment_id === apartmentId || archived.has(row.apartment_id)).map((row) => row.id));
  const commitmentIds = counted(snapshot.property_commitments);
  const seriesIds = counted(snapshot.property_series);
  return {
    ...snapshot,
    property_plan: mine(snapshot.property_plan),
    property_commitments: commitments,
    property_series: series,
    property_series_payments: mine(snapshot.property_series_payments),
    works_progress: mine(snapshot.works_progress),
    apartment_fund_entries: mine(snapshot.apartment_fund_entries),
    financial_payments: snapshot.financial_payments.filter((payment) =>
      payment.commitment_id ? commitmentIds.has(payment.commitment_id) : payment.series_id ? seriesIds.has(payment.series_id) : true),
  };
}

// Only the id of the last apartment seen, per user. Never names or values.
const storageKey = (userId: string) => `casa-apartment:${userId}`;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function lastApartment(userId: string): string | null {
  try {
    const value = localStorage.getItem(storageKey(userId));
    return value && uuid.test(value) ? value : null;
  } catch { return null; }
}
export function rememberApartment(userId: string, apartmentId: string | null) {
  try {
    if (apartmentId && uuid.test(apartmentId)) localStorage.setItem(storageKey(userId), apartmentId);
    else localStorage.removeItem(storageKey(userId));
  } catch { /* Choosing still works when storage is unavailable. */ }
}
