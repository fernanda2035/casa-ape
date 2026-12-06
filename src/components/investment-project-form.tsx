import { useState } from 'react';
import { Spinner } from '@/components/spinner';
import { useServerFn } from '@tanstack/react-start';
import { Save } from 'lucide-react';
import { useCasa } from '@/components/app-shell';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { createInvestmentProject, editInvestmentProject } from '@/lib/workspace.functions';
import { projectKinds, projectKindLabels } from '@/lib/workspace';
import { liquidities, liquidityLabels, parsePercent, percentText, rateTypeLabels, rateTypes, type Liquidity, type RateType } from '@/lib/investment-projection';
import { parseMoney } from '@/lib/finance-inputs';
import type { Row } from '@/lib/casa-types';

const centsText = (cents: number | null | undefined) => (cents ? (cents / 100).toFixed(2).replace('.', ',') : '');
const rateLabels: Record<RateType, string> = { pre: 'Taxa (% ao ano)', cdi: '% do CDI (por exemplo 110)', ipca: 'Taxa acima do IPCA (% ao ano)', none: 'Taxa' };

export function InvestmentProjectForm({ project, onDone }: { project?: Row<'investment_projects'>; onDone: (id: string) => void }) {
  const { household, refresh } = useCasa();
  const create = useServerFn(createInvestmentProject);
  const edit = useServerFn(editInvestmentProject);
  const [name, setName] = useState(project?.name ?? '');
  const [kind, setKind] = useState<typeof projectKinds[number]>(projectKinds.find(k => k === project?.kind) ?? 'both');
  const [target, setTarget] = useState(centsText(project?.target_cents));
  const [date, setDate] = useState(project?.target_date ?? '');
  const [institution, setInstitution] = useState(project?.institution ?? '');
  const [product, setProduct] = useState(project?.product ?? '');
  const [rateType, setRateType] = useState<RateType>(rateTypes.find(r => r === project?.rate_type) ?? 'none');
  const [rate, setRate] = useState(percentText(project?.rate_value));
  const [liquidity, setLiquidity] = useState<Liquidity>(liquidities.find(l => l === project?.liquidity) ?? 'daily');
  const [liquidityDays, setLiquidityDays] = useState(project?.liquidity_days ? String(project.liquidity_days) : '');
  const [maturity, setMaturity] = useState(project?.maturity_date ?? '');
  const [taxExempt, setTaxExempt] = useState(project?.tax_exempt ?? false);
  const [contribution, setContribution] = useState(centsText(project?.monthly_contribution_cents));
  const [reserve, setReserve] = useState(project?.is_emergency_reserve ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const rateValue = rateType === 'none' ? null : parsePercent(rate);
      if (Number.isNaN(rateValue)) throw new Error('Informe a taxa como um número, por exemplo 12,5.');
      const days = liquidity === 'days' ? Number(liquidityDays) : null;
      if (days !== null && !(Number.isInteger(days) && days >= 1 && days <= 3650)) throw new Error('Informe em quantos dias o dinheiro fica disponível (de 1 a 3650).');
      const data = {
        household_id: household.id, name, kind, target_cents: target.trim() ? parseMoney(target) : 0, target_date: date || null,
        institution: institution.trim() || null, product: product.trim() || null, rate_type: rateType, rate_value: rateValue,
        liquidity, liquidity_days: days, maturity_date: maturity || null, tax_exempt: taxExempt,
        monthly_contribution_cents: contribution.trim() ? parseMoney(contribution) : 0, is_emergency_reserve: reserve,
      };
      const id = project ? await edit({ data: { ...data, id: project.id } }) : await create({ data });
      await refresh(); onDone(id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.'); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="grid min-w-0 gap-4 sm:grid-cols-2">
    <label className="min-w-0 sm:col-span-2">Nome<input value={name} onChange={e => setName(e.target.value)} maxLength={100} required /></label>
    <label className="min-w-0 sm:col-span-2">Tipo<select value={kind} onChange={e => { const value = projectKinds.find(k => k === e.target.value); if (value) setKind(value); }}>{projectKinds.map(k => <option key={k} value={k}>{projectKindLabels[k]}</option>)}</select></label>
    <label className="min-w-0">Meta (R$, opcional)<input inputMode="decimal" value={target} onChange={e => setTarget(e.target.value)} placeholder="0,00" /></label>
    <label className="min-w-0">Prazo (opcional)<input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
    <fieldset className="grid min-w-0 gap-4 border-t pt-4 sm:col-span-2 sm:grid-cols-2">
      <legend className="pr-2 text-sm font-semibold">Onde está o dinheiro</legend>
      <label className="min-w-0">Instituição (opcional)<input value={institution} onChange={e => setInstitution(e.target.value)} maxLength={80} placeholder="Banco X" /></label>
      <label className="min-w-0">Produto (opcional)<input value={product} onChange={e => setProduct(e.target.value)} maxLength={80} placeholder="CDB, Tesouro Selic, LCI, Poupança" list="investment-products" /><datalist id="investment-products">{['CDB', 'Tesouro Selic', 'Tesouro IPCA+', 'LCI', 'LCA', 'Poupança'].map(p => <option key={p} value={p} />)}</datalist></label>
      <label className="min-w-0">Rentabilidade<select value={rateType} onChange={e => { const value = rateTypes.find(r => r === e.target.value); if (value) setRateType(value); }}>{rateTypes.map(r => <option key={r} value={r}>{rateTypeLabels[r]}</option>)}</select></label>
      {rateType !== 'none' && <label className="min-w-0">{rateLabels[rateType]}<input inputMode="decimal" value={rate} onChange={e => setRate(e.target.value)} placeholder={rateType === 'cdi' ? '100' : '0,00'} /></label>}
      <label className="min-w-0">Liquidez<select value={liquidity} onChange={e => { const value = liquidities.find(l => l === e.target.value); if (value) setLiquidity(value); }}>{liquidities.map(l => <option key={l} value={l}>{liquidityLabels[l]}</option>)}</select></label>
      {liquidity === 'days' && <label className="min-w-0">Dias até poder sacar<input inputMode="numeric" value={liquidityDays} onChange={e => setLiquidityDays(e.target.value)} required /></label>}
      <label className="min-w-0">Vencimento (opcional)<input type="date" value={maturity} onChange={e => setMaturity(e.target.value)} /></label>
      <label className="min-w-0">Aporte mensal planejado (R$)<input inputMode="decimal" value={contribution} onChange={e => setContribution(e.target.value)} placeholder="0,00" /></label>
      <label className="flex min-h-11 min-w-0 flex-row items-center gap-3 sm:col-span-2"><Checkbox checked={taxExempt} onCheckedChange={v => setTaxExempt(v === true)} />Isento de imposto de renda (LCI, LCA, poupança)</label>
      <label className="flex min-h-11 min-w-0 flex-row items-center gap-3 sm:col-span-2"><Checkbox checked={reserve} onCheckedChange={v => setReserve(v === true)} />É minha reserva de emergência</label>
    </fieldset>
    {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
    <Button disabled={busy} className="sm:col-span-2">{busy ? <Spinner /> : <Save />}{project ? 'Salvar projeto' : 'Criar investimento'}</Button>
  </form>;
}
