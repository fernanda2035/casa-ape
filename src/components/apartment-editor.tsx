import { useMemo, useState } from 'react';
import { Spinner } from '@/components/spinner';
import { useServerFn } from '@tanstack/react-start';
import { Plus, Save, Trash2 } from 'lucide-react';
import { useCasa } from './app-shell';
import { apartmentPlan } from '@/lib/apartment-calculations';
import { Button } from './ui/button';
import { saveContract } from '@/lib/casa.functions';
import { parseMoney } from '@/lib/finance-inputs';
import { money, monthLabel } from '@/lib/casa-types';
import { monthlyLedger } from '@/lib/monthly-ledger';
import { contractSummary, emptyContract, newContractItemId, readContract, withItemIds, type Contract } from '@/lib/apartment-contract';

type Kind = 'money' | 'int' | 'date' | 'pct';
type Field = { key: keyof Contract; label: string; kind: Kind; hint?: string };
const groups: { title: string; fields: Field[] }[] = [
  { title: 'Valor e entrada', fields: [
    { key: 'price', label: 'Valor do imóvel', kind: 'money' }, { key: 'down_total', label: 'Entrada / sinal (total)', kind: 'money' },
    { key: 'down_now', label: 'Parte da entrada paga de uma vez', kind: 'money' }, { key: 'down_now_date', label: 'Data da entrada', kind: 'date' },
    { key: 'down_rest_qty', label: 'Restante da entrada: nº de parcelas', kind: 'int' }, { key: 'down_rest_start', label: 'Restante da entrada: 1º mês', kind: 'date' },
    { key: 'subsidy', label: 'Subsídio (MCMV)', kind: 'money' }, { key: 'fgts_balance', label: 'Saldo de FGTS', kind: 'money', hint: 'Abate as intermediárias, da 1ª para a última' },
  ] },
  { title: 'Parcelas à construtora', fields: [
    { key: 'm1_value', label: 'Mensais 01 (obra)', kind: 'money' }, { key: 'm1_qty', label: 'Quantidade — mensais 01', kind: 'int' }, { key: 'm1_start', label: '1º vencimento — mensais 01', kind: 'date' },
    { key: 'm2_value', label: 'Mensais 02 (pós-chaves)', kind: 'money' }, { key: 'm2_qty', label: 'Quantidade — mensais 02', kind: 'int' }, { key: 'm2_start', label: '1º vencimento — mensais 02', kind: 'date' },
    { key: 'correction_rate', label: 'Correção anual das parcelas (%)', kind: 'pct', hint: 'INCC estimado, contado desde a entrada' },
  ] },
  { title: 'Financiamento Caixa e obra', fields: [
    { key: 'financed', label: 'Valor financiado pela Caixa', kind: 'money' }, { key: 'annual_rate', label: 'Juros efetivos ao ano (%)', kind: 'pct' },
    { key: 'term_months', label: 'Prazo do financiamento (meses)', kind: 'int' }, { key: 'caixa_first', label: 'Parcela Caixa após as chaves (1ª)', kind: 'money' },
    { key: 'caixa_signing', label: 'Assinatura do contrato com a Caixa', kind: 'date' }, { key: 'works_start', label: 'Início da obra', kind: 'date' },
    { key: 'works_end', label: 'Fim da obra', kind: 'date' }, { key: 'keys', label: 'Entrega das chaves', kind: 'date' },
    { key: 'admin_fee', label: 'Taxa de administração na obra (por mês)', kind: 'money' }, { key: 'insurance', label: 'Seguros MIP + DFI na obra (por mês)', kind: 'money' },
  ] },
  { title: 'Documentação (custas)', fields: [
    { key: 'fees_total', label: 'Total das custas (financiado)', kind: 'money' }, { key: 'fees_installment', label: 'Parcela das custas', kind: 'money' },
    { key: 'fees_qty', label: 'Quantidade de parcelas das custas', kind: 'int' }, { key: 'fees_start', label: '1º mês das custas', kind: 'date' },
  ] },
  { title: 'Renda e pós-chaves', fields: [
    { key: 'proposal_income', label: 'Renda da proposta (Caixa e construtora)', kind: 'money', hint: 'Base do limite de 50%' }, { key: 'monthly_income', label: 'Sua renda mensal', kind: 'money' },
    { key: 'condo', label: 'Condomínio estimado', kind: 'money' }, { key: 'iptu', label: 'IPTU mensal estimado', kind: 'money' },
  ] },
];

const showMoney = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');
const showPct = (rate: number) => String(Math.round(rate * 10000) / 100).replace('.', ',');
const pct = (rate: number) => `${(rate * 100).toFixed(1).replace('.', ',')}%`;
/** Form values for a contract; a new contract leaves zeros blank instead of pre-filling them. */
function toForm(c: Contract, blankZeros: boolean) {
  const values: Record<string, string> = {};
  for (const group of groups) for (const field of group.fields) {
    const v = c[field.key];
    if (blankZeros && (v === 0 || v === '')) { values[field.key] = ''; continue; }
    values[field.key] = field.kind === 'money' ? showMoney(Number(v)) : field.kind === 'pct' ? showPct(Number(v)) : String(v);
  }
  return values;
}
function parsePct(value: string) { if (!value.trim()) return 0; const n = Number(value.trim().replace(',', '.')); if (!Number.isFinite(n) || n < 0 || n > 100) throw new Error('Informe porcentagens entre 0 e 100.'); return n / 100; }

export function ApartmentEditor({ view, extraCards }: { view: 'details' | 'form'; extraCards?: { label: string; value: string; note?: string | undefined }[] }) {
  const { snapshot, household, apartment, role, refresh, userId } = useCasa();
  const ledger = useMemo(() => monthlyLedger(snapshot, userId), [snapshot, userId]);
  const plan = apartmentPlan(snapshot, apartment?.id);
  const raw = plan?.assumptions;
  const stored = readContract(raw);
  const base = stored ?? emptyContract;
  const discountStored = raw && typeof raw === 'object' && !Array.isArray(raw) && typeof raw['discount_cents'] === 'number' ? raw['discount_cents'] : 0;
  const [initialValues] = useState(() => toForm(base, !stored));
  const [values, setValues] = useState(initialValues);
  const [useFgts, setUseFgts] = useState(base.use_fgts);
  const [ints, setInts] = useState(() => base.intermediates.map((item) => ({ id: item.id ?? newContractItemId(), value: showMoney(item.value), date: item.date })));
  const [extras, setExtras] = useState(() => base.extras.map((item) => ({ id: item.id ?? newContractItemId(), name: item.name, amount: showMoney(item.amount), date: item.date })));
  const [saved, setSaved] = useState(showMoney(plan?.saved_today_cents ?? 0));
  const [discount, setDiscount] = useState(showMoney(discountStored));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const save = useServerFn(saveContract);
  const owner = role === 'owner';
  const progress = useMemo(() => Object.fromEntries(snapshot.works_progress.map((row) => [row.month, Number(row.measured_pct ?? row.estimated_pct)])), [snapshot.works_progress]);

  function build(): Contract {
    const c = { ...base, use_fgts: useFgts } as Record<string, unknown>;
    for (const group of groups) for (const field of group.fields) {
      const v = values[field.key] ?? '';
      if (field.kind === 'money') c[field.key] = v.trim() ? parseMoney(v) : 0;
      else if (field.kind === 'pct') c[field.key] = parsePct(v);
      else if (field.kind === 'int') { const n = Number(v.trim() || '0'); if (!Number.isInteger(n) || n < 0) throw new Error('Quantidades precisam ser números inteiros.'); c[field.key] = n; }
      else { if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error('Preencha todas as datas.'); c[field.key] = v; }
    }
    c['intermediates'] = ints.map((item) => ({ id: item.id, value: parseMoney(item.value), date: item.date }));
    c['extras'] = extras.map((item) => ({ id: item.id, name: item.name.trim() || 'Outro custo', amount: parseMoney(item.amount), date: item.date }));
    return c as Contract;
  }
  let preview: Contract = base; let previewError = '';
  try { preview = build(); } catch (cause) { previewError = cause instanceof Error ? cause.message : ''; }
  // A brand-new contract starts blank: no error and no "plan closes" line until something is filled in.
  const pristine = !stored && values === initialValues && ints.length === 0 && extras.length === 0;
  if (pristine) previewError = '';
  const showClosing = Boolean(stored) || (!previewError && preview.price > 0);
  const summary = contractSummary(preview, progress);

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      if (!apartment) throw new Error('Escolha um planejamento do apê.');
      await save({ data: { household_id: household.id, apartment_id: apartment.id, contract: withItemIds(build()), saved_today_cents: parseMoney(saved), discount_cents: parseMoney(discount) } });
      await refresh(); setMessage('Contrato salvo. As parcelas do apê foram atualizadas.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.'); }
    finally { setBusy(false); }
  }

  const card = (label: string, value: string, note?: string, tone?: 'bad' | 'ok') => <article className="panel p-4"><p className="text-xs text-muted-foreground">{label}</p><p className={`mt-1 font-display text-lg font-semibold ${tone === 'bad' ? 'text-destructive' : tone === 'ok' ? 'text-success' : ''}`}>{value}</p>{note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}</article>;

  if (view === 'details') return <details className="panel mt-6 p-5">
    <summary className="cursor-pointer text-lg font-semibold">Detalhes do contrato</summary>
    <div className="mt-4">
    <div className="mb-4"><h2 className="text-lg font-semibold">Resumo do contrato</h2><p className="text-sm text-muted-foreground">{stored ? 'Calculado a partir do contrato salvo.' : 'Contrato ainda não salvo. Salve o contrato para criar as parcelas.'} Muda na hora enquanto você edita.</p></div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      {extraCards?.map((item) => <div key={item.label}>{card(item.label, item.value, item.note)}</div>)}
      {card('Entrada', money(summary.totals.down))}
      {card('Parcelas à construtora', money(summary.totals.builder), 'Mensais e intermediárias, com correção')}
      {card('Evolução de obra', money(summary.totals.works), 'Juros e taxas da Caixa na obra')}
      {card('Documentação', money(summary.totals.documents), 'Custas e itens à parte')}
      {card('Parcelas Caixa no período', money(summary.totals.caixa), `Até ${monthLabel(summary.flow.at(-1)?.month ?? preview.keys)}`)}
      {card('Maior mês do apê', summary.peak ? money(summary.peak.total + summary.peak.condo) : '—', summary.peak ? monthLabel(summary.peak.month) : undefined)}
      {card('Média mensal na obra', money(summary.avgBuilding), 'Sem intermediárias')}
      {card('Média nos 2 anos pós-chaves', money(summary.avgAfterKeys), 'Caixa, mensais 02, condomínio e IPTU')}
      {card('Pior mês ÷ renda da proposta', summary.worstRatio ? pct(summary.worstRatio.ratio) : '—', summary.monthsOverLimit ? `${summary.monthsOverLimit} meses acima de 50% · passa ${money(summary.overLimitCents)}` : 'Dentro do limite de 50%', summary.monthsOverLimit ? 'bad' : 'ok')}
      {card('Pro soluto', pct(summary.proSoluto), `Pós-chaves ${pct(summary.proSolutoAfterKeys)} · limite 20% (22% com diretor)`, summary.proSoluto > 0.2 ? 'bad' : 'ok')}
    </div>
    <p className={`mt-3 text-sm ${summary.closingGap === 0 ? 'text-success' : 'text-destructive'}`}>{summary.closingGap === 0 ? 'O plano fecha no valor do imóvel.' : `O plano não fecha: ${summary.closingGap > 0 ? 'sobram' : 'faltam'} ${money(Math.abs(summary.closingGap))} (entrada + mensais + intermediárias + subsídio + financiamento).`} {ledger.negativeMonths ? `${ledger.negativeMonths} de ${ledger.rows.length} meses no negativo até ${monthLabel(`${ledger.end}-01`)} (mesma conta do Início e da Previsão).` : ''}</p>

    <details className="mt-4"><summary className="cursor-pointer text-sm font-medium">Ver fluxo mês a mês</summary>
      <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[900px] text-sm"><thead><tr className="text-left text-xs text-muted-foreground">{['Mês', 'Fase', 'Entrada', 'Construtora', 'Intermediárias', 'Custas e docs', 'Evolução obra', 'Caixa', 'Cond. + IPTU', 'Total', '% renda', 'Sobra'].map((h) => <th key={h} className="px-2 py-1 font-medium">{h}</th>)}</tr></thead>
        <tbody>{summary.flow.map((row) => <tr key={row.month} className={`border-t ${row.leftover < 0 ? 'text-destructive' : ''}`}><td className="px-2 py-1">{monthLabel(row.month)}</td><td className="px-2 py-1">{row.phase}</td>{[row.down, row.builder, row.intermediate, row.fees + row.extras, row.works, row.caixa, row.condo, row.total + row.condo].map((v, i) => <td key={i} className="px-2 py-1 tabular-nums">{v ? money(v) : '—'}</td>)}<td className="px-2 py-1">{pct(row.ratio)}</td><td className="px-2 py-1 tabular-nums">{money(row.leftover)}</td></tr>)}</tbody></table></div>
    </details>

    </div>
  </details>;
  return <section className="mt-6">
    {showClosing && <p className={`mt-3 text-sm ${summary.closingGap === 0 ? 'text-success' : 'text-destructive'}`}>{summary.closingGap === 0 ? 'O plano fecha no valor do imóvel.' : `O plano não fecha: ${summary.closingGap > 0 ? 'sobram' : 'faltam'} ${money(Math.abs(summary.closingGap))} (entrada + mensais + intermediárias + subsídio + financiamento).`} {ledger.negativeMonths ? `${ledger.negativeMonths} de ${ledger.rows.length} meses no negativo até ${monthLabel(`${ledger.end}-01`)} (mesma conta do Início e da Previsão).` : ''}</p>}
    <form onSubmit={submit} className="mt-7">
      <div className="mb-4"><h2 className="text-lg font-semibold">Contrato do apartamento</h2><p className="text-sm text-muted-foreground">{owner ? 'Se o contrato mudar, altere aqui e salve: as parcelas do apê são refeitas, mantendo as que já têm pagamento.' : 'Só a pessoa responsável pela casa pode alterar o contrato.'}</p></div>
      <fieldset disabled={!owner} className="space-y-6">
        {groups.map((group) => <div key={group.title}><h3 className="mb-3 text-sm font-semibold">{group.title}</h3><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {group.fields.map((field) => <label key={field.key}>{field.label}{field.kind === 'money' ? ' (R$)' : ''}<input type={field.kind === 'date' ? 'date' : 'text'} inputMode={field.kind === 'date' ? undefined : 'decimal'} value={values[field.key] ?? ''} placeholder={field.kind === 'money' ? '0,00' : field.kind === 'date' ? undefined : '0'} onChange={(event) => setValues({ ...values, [field.key]: event.target.value })} required={field.kind === 'date'} />{field.hint && <span className="mt-1 block text-xs text-muted-foreground">{field.hint}</span>}</label>)}
          {group.title === 'Valor e entrada' && <label className="flex items-center gap-2 self-end"><input type="checkbox" className="size-4" checked={useFgts} onChange={(event) => setUseFgts(event.target.checked)} />Usar FGTS nas intermediárias</label>}
        </div></div>)}
        <div><h3 className="mb-3 text-sm font-semibold">Intermediárias</h3><div className="space-y-3">{ints.map((item, i) => <div key={item.id} className="grid grid-cols-2 items-end gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:border-0 sm:p-0"><label className="min-w-0">Intermediária {i + 1} (R$)<input inputMode="decimal" value={item.value} onChange={(event) => setInts(ints.map((x, j) => j === i ? { ...x, value: event.target.value } : x))} required /></label><label className="min-w-0">Data<input type="date" className="w-full min-w-0" value={item.date} onChange={(event) => setInts(ints.map((x, j) => j === i ? { ...x, date: event.target.value } : x))} required /></label><Button type="button" variant="ghost" size="icon" className="col-span-2 justify-self-end sm:col-span-1" aria-label={`Remover intermediária ${i + 1}`} onClick={() => setInts(ints.filter((_, j) => j !== i))}><Trash2 /></Button></div>)}
          <Button type="button" variant="outline" size="sm" onClick={() => setInts([...ints, { id: newContractItemId(), value: '0,00', date: preview.keys }])}><Plus />Adicionar intermediária</Button></div></div>
        <div><h3 className="mb-3 text-sm font-semibold">Outros custos pagos à parte</h3><div className="space-y-3">{extras.map((item, i) => <div key={item.id} className="grid grid-cols-2 items-end gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:border-0 sm:p-0"><label className="col-span-2 min-w-0 sm:col-span-1">Nome<input value={item.name} onChange={(event) => setExtras(extras.map((x, j) => j === i ? { ...x, name: event.target.value } : x))} required /></label><label className="min-w-0">Valor (R$)<input inputMode="decimal" value={item.amount} onChange={(event) => setExtras(extras.map((x, j) => j === i ? { ...x, amount: event.target.value } : x))} required /></label><label className="min-w-0">Data<input type="date" className="w-full min-w-0" value={item.date} onChange={(event) => setExtras(extras.map((x, j) => j === i ? { ...x, date: event.target.value } : x))} required /></label><Button type="button" variant="ghost" size="icon" className="col-span-2 justify-self-end sm:col-span-1" aria-label={`Remover ${item.name}`} onClick={() => setExtras(extras.filter((_, j) => j !== i))}><Trash2 /></Button></div>)}
          <Button type="button" variant="outline" size="sm" onClick={() => setExtras([...extras, { id: newContractItemId(), name: '', amount: '0,00', date: preview.keys }])}><Plus />Adicionar custo</Button></div></div>
        <div><h3 className="mb-3 text-sm font-semibold">Meta</h3><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><label>Guardado hoje (R$)<input inputMode="decimal" value={saved} onChange={(event) => setSaved(event.target.value)} required /></label><label>Descontos negociados (R$)<input inputMode="decimal" value={discount} onChange={(event) => setDiscount(event.target.value)} required /></label></div></div>
      </fieldset>
      {owner && <div className="mt-5">{(error || previewError) && <p role="alert" className="mb-3 text-sm text-destructive">{error || previewError}</p>}{message && <p role="status" className="mb-3 text-sm text-success">{message}</p>}<Button disabled={busy}>{busy ? <Spinner /> : <Save />}Salvar contrato e atualizar parcelas</Button></div>}
    </form>
  </section>;
}
