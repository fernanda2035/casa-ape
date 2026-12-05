import { describe, expect, it } from 'vitest';
import { billStatus } from '@/lib/casa-calculations';
describe('Pagamento da fatura', () => {
  it('sem pagamento fica em aberto; pagamento menor é parcial com o que falta; igual ou maior é paga', () => {
    expect(billStatus(50000, null)).toEqual({ status: 'aberta', left: 50000 });
    expect(billStatus(50000, 30000)).toEqual({ status: 'parcial', left: 20000 });
    expect(billStatus(50000, 50000)).toEqual({ status: 'paga', left: 0 });
    expect(billStatus(50000, 60000)).toEqual({ status: 'paga', left: 0 });
  });
});
