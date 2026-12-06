## Infraestrutura

- Banco, login (com autenticador TOTP opcional) e arquivos rodam no Supabase local (Docker), via `npx supabase start`. Nenhum serviço externo é necessário.
- Mudanças de banco: crie um arquivo NOVO em `supabase/migrations/` (nunca edite migrações já aplicadas) e teste com `npx supabase db reset`.
- `drizzle/` é histórico das migrações antigas: não use mais (só os testes leem de lá).
- `src/integrations/supabase/types.ts` é gerado: regenere com `npx supabase gen types typescript --local > src/integrations/supabase/types.ts`.
- Dados reais para popular o banco ficam em `supabase/seed.sql` (fora do Git). O modelo é `supabase/seed.example.sql`.
- Segredos ficam em `.env` (fora do Git). Só chaves `VITE_*` públicas podem ir ao navegador.

## Application rules
- Keep optional MFA enrollment in account settings; only verified factors require a challenge, enforced by the shared client predicate and database assurance helper. This preserves password-only access without bypassing an enabled second factor.
- Define Snapshot from the explicit dataTables allowlist, not every public table; audit and invitation tables are not part of the financial snapshot.
- Nullable RPC payment parameters use SQL defaults and omitted client keys; generated RPC types do not represent nullable arguments.
- Keep every navigation destination as a real TanStack file route; profile/security and transaction entry screens belong under the protected app layout.
- Store apartment price, discounts and key date in property_plan.assumptions and payment schedules in existing commitments/series; this preserves their owner-only write policies.
- Record income as transactions linked to income categories; monthly summaries and forecasts then share the same source.
- Persist only an allowlisted, user-scoped last screen in browser storage; financial values remain in authenticated Cloud reads and writes. The same applies to the last apartment plan seen (casa-apartment:<user>, id only).
- Keep partial payments in the authenticated financial_payments ledger and subtract them from obligations; count cash on its payment date to avoid double counting.
- Edit plan schedules atomically through the invoker RPC, preserving past or paid installments; stable installment numbers keep apartment payments attached when dates change.

- Suggest expense categories locally from the household's own past transactions; no AI or external service, and suggestions never create categories.
- Household invite codes are short, hashed, single-use, 7-day invites (email "*"); household size is unlimited by product decision.
- Remember only the last sign-in email in browser storage (casa-last-email) for convenience; never passwords or financial data.
- Each apartment plan (apartments row) has its own contract in property_plan.assumptions.contract (one property_plan row per apartment_id) (fields mirror the Premissas sheet); saving it goes through the save_contract RPC (one transaction), which rebuilds commitments/series via stable contract_ids (fixed parts by name, intermediates and extras by their own id) and never deletes items with payments; leftover cents of the down-payment rest go on its last installment. Works interest and Caixa installments are computed in the flow, not stored.
- A household can hold several apartment plans (apartments). property_plan, property_commitments, property_series, property_series_payments, works_progress and apartment_fund_entries carry apartment_id with a composite (household_id, apartment_id) foreign key and ON DELETE CASCADE; members read, only the owner creates, renames or deletes plans. /ape takes ?apto=<id>, otherwise the last plan seen, otherwise the first.
- Portable backup is schema_version 2 (apartments plus apartment_id). Version 1 files are still accepted: both Zod and the SQL importer turn them into one apartment, "Meu apê", holding every apartment row.
- "Lembrar de mim" stores only a keep/forget flag (casa-remember-me) plus a sessionStorage marker; when off, the root signs out on a new browser session. Never store passwords.
- Recurring incomes live in recurring_incomes (first month saved as a real transaction through the idempotent create_income RPC); lançamentos point to their recurrence by transactions.recurring_income_id, and forecasts project a recurrence only for later months without a linked lançamento, to avoid double counting.
- households.opening_balance_cents (owner-edited in Perfil e casa) seeds every accumulated balance via openingBalance().
- Monthly and accumulated balances come only from monthlyLedger (src/lib/monthly-ledger.ts) for Início, Apê and Previsão; a negative month = its own result < 0, counted through ledgerEnd() (today + 5 years, or the last scheduled item if later), so all screens agree. Income and expenses count house rows plus the person's own (paid_by_user_id); payments on lançamentos the person cannot see are ignored. They count only the chosen apartment plan: the app context scopes the snapshot with forApartment.
- Show full dates as dd/mm/aaaa through formatDate() in casa-types; month-only labels keep monthLabel().
- The apartment fund (caixinha) lives in apartment_fund_entries: deposits/expenses with owner_user_id and purpose; it is separate money and stays out of monthlyLedger.
- Portable backups use an explicit field specification shared by Zod and the SQL validator, with anonymous ownership and local references; this prevents identity/secrets leakage and preserves financial links.
- Backup replacement must use the owner-checked atomic RPC after a synchronous safety download and destination revision check; this avoids partial restoration and overwriting concurrent edits without a matching backup.
- Backup replacement is restricted to single-member households and uses household advisory/row locks, not global table locks; this protects other members' data and allows unrelated households to keep working.
- The privileged backup importer uses static SQL and explicit column lists; backup keys and values must never construct executable commands.
- Household member profile previews use a name/avatar/role projection of the authenticated snapshot, scoped to the current household; existing RLS and avatar storage policies remain the authority and account controls remain self-only.
- Personal-only onboarding uses the existing owner workspace with optional house/apartment flags; enabling either preserves the same financial rows and membership, and existing workspaces retain both areas.
- Investment projects and their signed deposit/withdrawal/yield ledger are private to their creator and separate from monthlyLedger; portable backups keep their explicit allowlist (no investments) and investment screens disclose this exclusion.
- Personal rows (scope='personal') belong only to whoever is logged in: created_by and paid_by_user_id/owner_user_id must equal auth.uid(); house rows need a payer/owner who is a household member. created_by and household_id never change on UPDATE (keep_row_owner trigger).
- financial_payments are readable, insertable and removable only when the target row is visible to the caller (EXISTS under the caller's RLS); apartment commitment/series payments are owner-only.
- Plans are ended through the delete_financial_plan RPC (future unpaid installments removed, end_month set, history kept); transactions → plans is ON DELETE RESTRICT, so never delete a plan directly.
- Database error messages are in correct, neutral Portuguese ("pessoa responsável pela casa", never "dona").
- Show database errors by error.code through dbError() (src/lib/db-errors.ts); never pass the Postgres error.message to the screen.
- Changing an expense's due day for the whole series goes through set_entry_due_day, which finds the series by plan_id.
