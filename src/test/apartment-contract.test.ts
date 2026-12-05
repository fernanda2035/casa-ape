import { describe, expect, it } from 'vitest';
import { contractFlow, contractSchedule, contractSummary, intermediatesAfterFgts, spreadsheetContract as c } from '@/lib/apartment-contract';

describe('Contrato do apê (planilha Planejamento_Apartamento_2)', () => {
  it('o plano fecha no valor do imóvel', () => {
    expect(contractSummary(c).closingGap).toBe(0);
  });
  it('corrige as mensais 01 em 6% ao ano desde a entrada: 1ª parcela de fev/2027 = R$ 1.427,46', () => {
    expect(contractFlow(c).find((row) => row.month === '2027-02-01')?.builder).toBe(142746);
  });
  it('pro soluto = mensais 01 + mensais 02 sobre o valor do imóvel (17,6%)', () => {
    expect(contractSummary(c).proSoluto).toBeCloseTo(0.17595, 4);
  });
  it('o FGTS abate as intermediárias da primeira para a última', () => {
    expect(intermediatesAfterFgts({ ...c, fgts_balance: 600000 }).map((item) => item.due)).toEqual([0, 359018, 479509]);
    expect(intermediatesAfterFgts({ ...c, use_fgts: false }).map((item) => item.due)).toEqual([479509, 479509, 479509]);
  });
  it('restante da entrada vira parcelas iguais (3 × R$ 3.588,27)', () => {
    const rest = contractSchedule(c).find((item) => item.key === 'down_rest');
    expect(rest && rest.table === 'series' ? [rest.qty, rest.monthly_cents] : null).toEqual([3, 358827]);
  });
  it('evolução de obra = saldo liberado × juros do mês + taxas, só entre a assinatura e as chaves', () => {
    const flow = contractFlow(c, { '2027-02-01': 27.325439453125 });
    expect(flow.find((row) => row.month === '2027-02-01')?.works).toBe(37831);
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
    expect(p[0]!.typical).toBe(358827);
  });
});
