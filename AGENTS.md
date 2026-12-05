<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Application rules
- Keep optional MFA enrollment in account settings; only verified factors require a challenge, enforced by the shared client predicate and database assurance helper. This preserves password-only access without bypassing an enabled second factor.
- Define Snapshot from the explicit dataTables allowlist, not every public table; audit and invitation tables are not part of the financial snapshot.
- Nullable RPC payment parameters use SQL defaults and omitted client keys; generated RPC types do not represent nullable arguments.
- Keep every navigation destination as a real TanStack file route; profile/security and transaction entry screens belong under the protected app layout.
- Store apartment price, discounts and key date in property_plan.assumptions and payment schedules in existing commitments/series; this preserves their owner-only write policies.
- Record income as transactions linked to income categories; monthly summaries and forecasts then share the same source.
- Persist only an allowlisted, user-scoped last screen in browser storage; financial values remain in authenticated Cloud reads and writes.
- Keep partial payments in the authenticated financial_payments ledger and subtract them from obligations; count cash on its payment date to avoid double counting.
- Edit plan schedules atomically through the invoker RPC, preserving past or paid installments; stable installment numbers keep apartment payments attached when dates change.

- Suggest expense categories with the AI Gateway default text model, accepting only existing household categories; suggestions never create categories.
- Household invite codes are short, hashed, single-use, 7-day invites (email "*"); household size is unlimited by product decision.
- Remember only the last sign-in email in browser storage (casa-last-email) for convenience; never passwords or financial data.
- The apartment contract lives in property_plan.assumptions.contract (fields mirror the Premissas sheet); saving it rebuilds commitments/series via stable contract_ids, keeping items with payments. Works interest and Caixa installments are computed in the flow, not stored.
- "Lembrar de mim" stores only a keep/forget flag (casa-remember-me) plus a sessionStorage marker; when off, the root signs out on a new browser session. Never store passwords.
- Recurring incomes live in recurring_incomes (first month saved as a real transaction); forecasts project them only for later months without a matching lançamento, to avoid double counting.
- households.opening_balance_cents (owner-edited in Perfil e casa) seeds every accumulated balance via openingBalance().
- Monthly and accumulated balances come only from monthlyLedger (src/lib/monthly-ledger.ts) for Início, Apê and Previsão; a negative month = its own result < 0, counted through Dec 2029, so all screens agree.
- Show full dates as dd/mm/aaaa through formatDate() in casa-types; month-only labels keep monthLabel().
- The apartment fund (caixinha) lives in apartment_fund_entries: deposits/expenses with owner_user_id and purpose; it is separate money and stays out of monthlyLedger.
- Portable backups use an explicit field specification shared by Zod and the SQL validator, with anonymous ownership and local references; this prevents identity/secrets leakage and preserves financial links.
- Backup replacement must use the owner-checked atomic RPC after a synchronous safety download and destination revision check; this avoids partial restoration and overwriting concurrent edits without a matching backup.
- Backup v1 replacement is restricted to single-member households and uses household advisory/row locks, not global table locks; this protects other members' data and allows unrelated households to keep working.
- The privileged backup importer uses static SQL and explicit column lists; backup keys and values must never construct executable commands.
- Household member profile previews use a name/avatar/role projection of the authenticated snapshot, scoped to the current household; existing RLS and avatar storage policies remain the authority and account controls remain self-only.
- Personal-only onboarding uses the existing owner workspace with optional house/apartment flags; enabling either preserves the same financial rows and membership, and existing workspaces retain both areas.
- Investment projects and their signed deposit/withdrawal/yield ledger are private to their creator and separate from monthlyLedger; portable backup v1 remains its original allowlist and investment screens disclose this exclusion.
