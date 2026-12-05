export const fundPurposes = { pagamento: 'Pagamento do apê', moveis: 'Móveis', eletro: 'Eletrodomésticos', conserto: 'Conserto / reforma', outro: 'Outro' } as const;
export type FundPurpose = keyof typeof fundPurposes;
type Entry = { kind: string; purpose: string; amount_cents: number; owner_user_id: string };

/** Apartment fund ("caixinha"): deposits minus expenses, for my money only or everyone's, with expenses split by purpose. */
export function fundSummary(entries: Entry[], userId: string, onlyMine: boolean) {
  const list = onlyMine ? entries.filter((e) => e.owner_user_id === userId) : entries;
  const deposits = list.filter((e) => e.kind === 'deposit').reduce((s, e) => s + e.amount_cents, 0);
  const expenses = list.filter((e) => e.kind === 'expense');
  const spent = expenses.reduce((s, e) => s + e.amount_cents, 0);
  const byPurpose = (Object.keys(fundPurposes) as FundPurpose[]).map((key) => ({ key, label: fundPurposes[key], cents: expenses.filter((e) => e.purpose === key).reduce((s, e) => s + e.amount_cents, 0) })).filter((p) => p.cents > 0);
  return { deposits, spent, balance: deposits - spent, byPurpose };
}
