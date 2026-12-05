import { describe, expect, it } from 'vitest';
import { contractFlow, contractSchedule, contractSummary, emptyContract, intermediatesAfterFgts, readContract } from '@/lib/apartment-contract';
import { sampleContract as c } from './contract-fixture';

describe('Contrato do apê (contrato fictício de R$ 300.000)', () => {
  it('o plano fecha no valor do imóvel', () => {
    expect(contractSummary(c).closingGap).toBe(0);
  });
  it('corrige as mensais 01 em 6% ao ano desde a entrada: 1ª parcela de fev/2027 = R$ 1.019,61', () => {
    expect(contractFlow(c).find((row) => row.month === '2027-02-01')?.builder).toBe(101961);
  });
  it('pro soluto = mensais 01 + mensais 02 sobre o valor do imóvel (12%)', () => {
    expect(contractSummary(c).proSoluto).toBeCloseTo(0.12, 4);
  });
  it('o FGTS abate as intermediárias da primeira para a última', () => {
    expect(intermediatesAfterFgts({ ...c, fgts_balance: 600000 }).map((item) => item.due)).toEqual([0, 400000, 500000]);
    expect(intermediatesAfterFgts({ ...c, use_fgts: false }).map((item) => item.due)).toEqual([500000, 500000, 500000]);
  });
  it('restante da entrada vira parcelas iguais (3 × R$ 3.000,00)', () => {
    const rest = contractSchedule(c).find((item) => item.key === 'down_rest');
    expect(rest && rest.table === 'series' ? [rest.qty, rest.monthly_cents] : null).toEqual([3, 300000]);
  });
  it('evolução de obra = saldo liberado × juros do mês + taxas, só entre a assinatura e as chaves', () => {
    // 10% de 229.000 liberados × juros do mês (6% a.a.) + 25 de taxa + 60 de seguros = 196,47
    const flow = contractFlow(c, { '2027-02-01': 10 });
    expect(flow.find((row) => row.month === '2027-02-01')?.works).toBe(19647);
    expect(flow.find((row) => row.month === '2027-01-01')?.works).toBe(0);
    expect(flow.find((row) => row.month === '2029-02-01')?.works).toBe(0);
  });
});

import { contractPhases } from '@/lib/apartment-contract';
describe('Linha do tempo do apê', () => {
  it('fases em ordem: entrada, obra, chaves em jan/2029 e pós-chaves', () => {
    const p = contractPhases(c);
    expect(p.map((x) => x.key)).toEqual(['entrada', 'obra', 'chaves', 'pos']);
    expect(p[2]!.start).toBe('2029-01-01');
    expect(p[0]!.typical).toBe(300000);
  });
});

describe('Sem contrato cadastrado', () => {
  it('readContract devolve null sem contrato e completa campos faltantes com o contrato vazio', () => {
    expect(readContract(null)).toBeNull();
    expect(readContract({})).toBeNull();
    expect(readContract({ contract: { price: 100 } })).toEqual({ ...emptyContract, price: 100 });
  });
  it('contrato vazio não gera parcelas, fluxo nem fases, e o resumo não divide por zero', () => {
    expect(contractSchedule(emptyContract)).toEqual([]);
    expect(contractFlow(emptyContract)).toEqual([]);
    expect(contractPhases(emptyContract)).toEqual([]);
    const s = contractSummary(emptyContract);
    expect([s.proSoluto, s.proSolutoAfterKeys, s.avgBuilding, s.avgAfterKeys, s.monthsOverLimit, s.closingGap]).toEqual([0, 0, 0, 0, 0, 0]);
    expect(Object.values(s.totals).every((v) => Number.isFinite(v) && v === 0)).toBe(true);
  });
  it('contrato pela metade (valores sem datas) não gera parcelas com data inválida', () => {
    const half = { ...emptyContract, price: 30000000, down_now: 600000, m1_value: 100000, m1_qty: 24, keys: '2029-01-31' };
    expect(contractSchedule(half)).toEqual([]);
    expect(contractFlow(half).every((row) => /^\d{4}-\d{2}-01$/.test(row.month) && Number.isFinite(row.total))).toBe(true);
  });
});
