import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { contractFlow, contractSchedule, downRestInstallments, emptyContract, readContract, withItemIds, type Contract } from '@/lib/apartment-contract';
import { dbError, dbMessage } from '@/lib/db-errors';
import { ledgerEnd, monthlyLedger } from '@/lib/monthly-ledger';
import { PAGE_SIZE, pageOrder, readAllRows, type Reader } from '@/lib/snapshot-reader';
import { dataTables, type Row, type Snapshot } from '@/lib/casa-types';

describe('getSnapshot: páginas em ordem estável', () => {
  /** Fake client that records the calls of each query, in order. */
  function fakeClient(total: number) {
    const calls: string[][] = [];
    const client: Reader = {
      from: (table) => ({
        select: () => {
          const log = [`from:${table}`];
          calls.push(log);
          const query = {
            order: (column: string) => { log.push(`order:${column}`); return query; },
            range: (from: number, to: number) => { log.push(`range:${from}-${to}`); return Promise.resolve({ data: Array.from({ length: Math.max(0, Math.min(total, to + 1) - from) }, (_, i) => ({ n: from + i })), error: null }); },
          };
          return query;
        },
      }),
    };
    return { client, calls };
  }
  it('ordena por id antes do range e lê todas as páginas sem pular nem repetir', async () => {
    const { client, calls } = fakeClient(PAGE_SIZE + 3);
    const rows = await readAllRows(client, 'transactions') as { n: number }[];
    expect(rows.map((r) => r.n)).toEqual(Array.from({ length: PAGE_SIZE + 3 }, (_, i) => i));
    expect(calls).toEqual([['from:transactions', 'order:id', 'range:0-499'], ['from:transactions', 'order:id', 'range:500-999']]);
  });
  it('tabelas sem coluna id ordenam pela chave primária', async () => {
    const { client, calls } = fakeClient(1);
    await readAllRows(client, 'property_series_payments');
    expect(calls[0]).toEqual(['from:property_series_payments', 'order:series_id', 'order:month', 'range:0-499']);
    expect(Object.keys(pageOrder).sort()).toEqual([...dataTables].sort());
  });
  it('erro do banco vira mensagem genérica', async () => {
    const client = { from: () => ({ select: () => { const q = { order: () => q, range: () => Promise.resolve({ data: null, error: { message: 'relation "x" does not exist' } }) }; return q; } }) } as unknown as Reader;
    await expect(readAllRows(client, 'plans')).rejects.toThrow('Não foi possível carregar os dados.');
  });
});

describe('Mensagens de erro do banco', () => {
  it('a tela recebe o texto do código, nunca a mensagem do Postgres', () => {
    const error = { code: '42501', message: 'new row violates row-level security policy for table "transactions"' };
    expect(dbMessage(error as { code: string }, 'Falhou.')).toBe('Você não tem permissão para isso. Se o autenticador estiver ativado, confirme o código.');
    expect(dbMessage({ code: 'XX000', message: 'segredo interno' } as { code: string }, 'Falhou.')).toBe('Falhou.');
    expect(dbMessage({ code: 'P0002' }, 'Falhou.', { P0002: 'Convite inválido.' })).toBe('Convite inválido.');
    expect(dbError(null, 'Falhou.').message).toBe('Falhou.');
  });
  it('nenhuma função de servidor repassa error.message', () => {
    for (const name of readdirSync('src/lib').filter((f) => f.endsWith('.functions.ts'))) {
      expect(readFileSync(`src/lib/${name}`, 'utf8'), name).not.toMatch(/error\??\.message/);
    }
  });
});

describe('Arredondamento da entrada', () => {
  const c: Contract = { ...emptyContract, down_total: 1000000, down_now: 0, down_now_date: '2027-01-10', down_rest_qty: 3, down_rest_start: '2027-01-10', keys: '2027-06-30' };
  it('a diferença de centavos vai na última parcela e a soma fecha exata', () => {
    expect(downRestInstallments(c)).toEqual({ each: 333333, last: 333334 });
    const schedule = contractSchedule(c);
    expect(schedule).toEqual([
      expect.objectContaining({ key: 'down_rest', table: 'series', monthly_cents: 333333, qty: 2, start: '2027-01-01' }),
      expect.objectContaining({ key: 'down_rest_last', table: 'commitment', amount_cents: 333334, date: '2027-03-01', name: 'Restante da entrada · 3/3' }),
    ]);
    expect(contractFlow(c).filter((row) => row.down > 0).map((row) => [row.month, row.down])).toEqual([['2027-01-01', 333333], ['2027-02-01', 333333], ['2027-03-01', 333334]]);
  });
  it('divisão exata continua numa série só', () => {
    expect(contractSchedule({ ...c, down_total: 900000 }).map((item) => item.key)).toEqual(['down_rest']);
  });
  it('total sem resto para dividir (2 centavos em 3) fica todo na última', () => {
    expect(contractSchedule({ ...c, down_total: 2 })).toEqual([expect.objectContaining({ key: 'down_rest_last', amount_cents: 2 })]);
  });
});

describe('Ids estáveis dos itens do contrato', () => {
  it('intermediárias e extras usam o próprio id como chave, não a posição', () => {
    const a = '11111111-1111-4111-8111-111111111111'; const b = '22222222-2222-4222-8222-222222222222';
    const c: Contract = { ...emptyContract, intermediates: [{ id: a, value: 100, date: '2027-01-01' }, { id: b, value: 200, date: '2027-02-01' }], extras: [{ id: 'extra1', name: 'Laudo', amount: 50, date: '2027-03-01' }] };
    expect(contractSchedule(c).map((item) => item.key)).toEqual([a, b, 'extra1']);
    expect(contractSchedule({ ...c, intermediates: c.intermediates.slice(1) }).map((item) => item.key)).toEqual([b, 'extra1']);
  });
  it('contrato salvo antes dos ids recebe a chave antiga (int1, extra1) para continuar ligado aos mesmos itens', () => {
    const old = readContract({ contract: { intermediates: [{ value: 1, date: '2027-01-01' }, { value: 2, date: '2027-02-01' }], extras: [{ name: 'X', amount: 3, date: '2027-03-01' }] } })!;
    expect([...old.intermediates, ...old.extras].map((item) => item.id)).toEqual(['int1', 'int2', 'extra1']);
    expect(withItemIds({ ...emptyContract, intermediates: [{ id: 'int2', value: 1, date: '2027-01-01' }] }).intermediates[0]?.id).toBe('int2');
  });
});

const empty = (): Snapshot => Object.fromEntries(dataTables.map((t) => [t, []])) as unknown as Snapshot;
describe('Fim do ledger calculado', () => {
  it('é hoje + 5 anos quando nada vai além disso', () => {
    expect(ledgerEnd(empty(), '2026-12-05')).toBe('2031-12');
  });
  it('vai até o último compromisso quando ele é depois', () => {
    const s = empty();
    s.plans = [{ id: 'p', household_id: 'h', name: 'Carro', amount_cents: 100, qty: 72, category_id: 'c', owner_user_id: 'u', start_month: '2027-01-01', end_month: null, cut_candidate: false, cut_type: null, cut_decision: false, payment_method: 'pix_debit', scope: 'personal', created_by: 'u' }];
    expect(ledgerEnd(s, '2026-12-05')).toBe('2032-12');
    s.recurring_incomes = [{ id: 'r', household_id: 'h', description: 'x', category_id: 'c', amount_cents: 1, scope: 'personal', paid_by_user_id: 'u', start_month: '2027-01-01', end_month: '2035-06-01', created_by: 'u', created_at: '' }];
    expect(ledgerEnd(s, '2026-12-05')).toBe('2035-06');
  });
  it('o ledger usa esse fim por padrão (data de hoje)', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-05T15:00:00Z'));
    const s = empty();
    s.categories = [{ id: 'c', household_id: 'h', name: 'Mercado', kind: 'expense', monthly_cap_cents: null, created_by: 'u' }];
    s.transactions = [{ id: 't', household_id: 'h', date: '2026-12-01', description: 'x', amount_cents: 1, category_id: 'c', paid_by_user_id: 'u', account_id: null, card_id: null, scope: 'personal', nature: 'variable', installment_no: 1, installment_total: 1, plan_id: null, recurring_income_id: null, created_by: 'u' } satisfies Row<'transactions'>];
    const l = monthlyLedger(s, 'u');
    vi.useRealTimers();
    expect([l.end, l.rows.at(-1)?.month]).toEqual(['2031-12', '2031-12']);
  });
  it('nenhuma tela mostra mais "2029" fixo', () => {
    for (const path of ['src/routes/_authenticated/_app/previsao.tsx', 'src/routes/_authenticated/_app/inicio.tsx', 'src/components/apartment-editor.tsx', 'src/lib/monthly-ledger.ts']) {
      expect(readFileSync(path, 'utf8'), path).not.toMatch(/2029/);
    }
  });
});

describe('Código sem uso removido', () => {
  it('não existem mais a fila offline, o cliente administrativo, EntryInput nem as funções antigas', () => {
    expect(existsSync('src/lib/offline-queue.ts')).toBe(false);
    expect(existsSync('src/integrations/supabase/client.server.ts')).toBe(false);
    expect(readFileSync('src/lib/casa-types.ts', 'utf8')).not.toContain('EntryInput');
    const functions = readFileSync('src/lib/casa.functions.ts', 'utf8');
    for (const name of ['updateEntry', 'invitePartner', 'saveApartment', 'createHouse']) expect(functions).not.toMatch(new RegExp(`export const ${name}\\b`));
    expect(readFileSync('src/lib/casa-calculations.ts', 'utf8')).not.toContain('summarizeMonth');
  });
  it('lançar usa parseMoney para o valor', () => {
    const screen = readFileSync('src/routes/_authenticated/_app/lancar.tsx', 'utf8');
    expect(screen).toContain('amount_cents: parseMoney(amount)');
    expect(screen).not.toContain("amount.replace(',', '.')");
  });
});
