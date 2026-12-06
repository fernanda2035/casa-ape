import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apartmentPayments, apartmentPlan } from '@/lib/apartment-calculations';
import { ARCHIVE_APARTMENT_WARNING, DELETE_APARTMENT_WARNING, archivedApartments, forApartment, householdApartments, lastApartment, pickApartment, rememberApartment } from '@/lib/apartments';
import { monthlyLedger } from '@/lib/monthly-ledger';
import type { Row, Snapshot } from '@/lib/casa-types';
import { backupFixture, sourceApartment, sourceHouse, sourceUser } from './backup-fixture';

const beach = '00000000-0000-4000-8000-0000000000b2';
const otherHouseApartment = '00000000-0000-4000-8000-0000000000b3';
/** The fixture household with a second plan, "Apê da praia", that has its own contract, payment and fund. */
function twoApartments(): Snapshot {
  const s = backupFixture();
  const base = { household_id: sourceHouse, created_by: sourceUser, apartment_id: beach };
  s.apartments.push({ id: beach, household_id: sourceHouse, name: 'Apê da praia', created_by: sourceUser, created_at: '2026-12-06T10:00:00.000Z', archived_at: null });
  s.apartments.push({ id: otherHouseApartment, household_id: '00000000-0000-4000-8000-0000000000ff', name: 'De outra casa', created_by: sourceUser, created_at: '2026-01-01T00:00:00.000Z', archived_at: null });
  s.property_plan.push({ ...s.property_plan[0]!, ...base, saved_today_cents: 999, assumptions: {} });
  s.property_commitments.push({ ...base, id: 'praia-sinal', name: 'Sinal da praia', amount_cents: 7_000_00, original_date: '2027-05-10', scenario_date: null, paid: false, kind: 'sinal', counts_in_goal: true });
  s.financial_payments.push({ id: 'praia-pago', household_id: sourceHouse, transaction_id: null, commitment_id: 'praia-sinal', series_id: null, installment_no: 1, amount_cents: 1_000_00, payment_date: '2027-01-05', created_by: sourceUser });
  s.apartment_fund_entries.push({ ...s.apartment_fund_entries[0]!, ...base, id: 'praia-caixinha', amount_cents: 5_00, description: 'Praia' });
  return s;
}

describe('Dois apês na mesma casa sem misturar dados', () => {
  it('cada apê vê só o próprio contrato, parcelas, pagamentos e caixinha', () => {
    const s = twoApartments();
    const mine = forApartment(s, sourceApartment);
    const praia = forApartment(s, beach);
    expect(mine.property_commitments.some((c) => c.id === 'praia-sinal')).toBe(false);
    expect(praia.property_commitments.map((c) => c.id)).toEqual(['praia-sinal']);
    expect(praia.property_series).toEqual([]);
    expect(praia.apartment_fund_entries.map((e) => e.description)).toEqual(['Praia']);
    expect(mine.apartment_fund_entries.map((e) => e.description)).toEqual(['Reserva']);
    expect(praia.financial_payments.map((p) => p.id).sort()).toEqual(['praia-pago', ...s.financial_payments.filter((p) => p.transaction_id).map((p) => p.id)].sort());
    expect(mine.financial_payments.some((p) => p.id === 'praia-pago')).toBe(false);
    expect(apartmentPlan(s, beach)?.saved_today_cents).toBe(999);
    expect(apartmentPlan(s, sourceApartment)?.saved_today_cents).toBe(100000);
  });
  it('parcelas e saldos do mês só contam o apê escolhido', () => {
    const s = twoApartments();
    expect(apartmentPayments(s, beach)).toEqual([expect.objectContaining({ id: 'praia-sinal', amount_cents: 6_000_00 })]);
    expect(apartmentPayments(s, sourceApartment)).toEqual(apartmentPayments(backupFixture(), sourceApartment));
    // The original household alone and the same household with a second plan agree once scoped.
    expect(monthlyLedger(forApartment(s, sourceApartment), sourceUser)).toEqual(monthlyLedger(forApartment(backupFixture(), sourceApartment), sourceUser));
    expect(monthlyLedger(forApartment(s, beach), sourceUser)).not.toEqual(monthlyLedger(forApartment(s, sourceApartment), sourceUser));
  });
  it('lista só os apês da casa, do mais antigo para o mais novo', () => {
    expect(householdApartments(twoApartments(), sourceHouse).map((a) => a.name)).toEqual(['Meu apê', 'Apê da praia']);
  });
});

describe('Seletor e último apê lembrado', () => {
  const list = [{ id: sourceApartment }, { id: beach }];
  beforeEach(() => localStorage.clear());
  it('a URL vence, depois o último visto, depois o primeiro', () => {
    expect(pickApartment(list, beach, sourceApartment)).toBe(beach);
    expect(pickApartment(list, null, beach)).toBe(beach);
    expect(pickApartment(list, null, null)).toBe(sourceApartment);
    expect(pickApartment(list, otherHouseApartment, otherHouseApartment)).toBe(sourceApartment);
    expect(pickApartment([], beach, beach)).toBeNull();
  });
  it('guarda só o id do último apê, por pessoa', () => {
    rememberApartment(sourceUser, beach);
    expect(lastApartment(sourceUser)).toBe(beach);
    expect(lastApartment('outra-pessoa')).toBeNull();
    expect(Object.values(localStorage).join()).not.toContain('praia');
    localStorage.setItem(`casa-apartment:${sourceUser}`, '<script>');
    expect(lastApartment(sourceUser)).toBeNull();
  });
  it('continua funcionando quando o navegador bloqueia o armazenamento', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('bloqueado'); });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('bloqueado'); });
    expect(() => rememberApartment(sourceUser, beach)).not.toThrow();
    expect(lastApartment(sourceUser)).toBeNull();
    get.mockRestore(); set.mockRestore();
  });
});

// Screens: the context and server functions are simulated; nothing reaches a database.
const casa = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
const server = vi.hoisted(() => ({ create: vi.fn(), rename: vi.fn(), remove: vi.fn(), archive: vi.fn() }));
vi.mock('@/components/app-shell', () => ({ useCasa: () => casa.value }));
vi.mock('@/lib/casa.functions', () => ({ createApartment: server.create, renameApartment: server.rename, deleteApartment: server.remove, archiveApartment: server.archive }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }));
const { ApartmentManager, ApartmentSwitcher, ArchivedApartments } = await import('@/components/apartment-switcher');
const apartment = (id: string, name: string): Row<'apartments'> => ({ id, name, household_id: sourceHouse, created_by: sourceUser, created_at: '2026-12-05T00:00:00.000Z', archived_at: null });
function useContext(role: 'owner' | 'partner', apartments: Row<'apartments'>[]) {
  const selectApartment = vi.fn();
  const refresh = vi.fn(async () => undefined);
  casa.value = { household: { id: sourceHouse }, role, apartments, apartment: apartments[0] ?? null, selectApartment, refresh, snapshot: { apartments } };
  return { selectApartment, refresh };
}
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); });

describe('Seletor de apê na tela', () => {
  it('com um só apê, não mostra o seletor', () => {
    useContext('owner', [apartment(sourceApartment, 'Meu apê')]);
    render(<ApartmentSwitcher />);
    expect(screen.queryByText('Mostrando:')).toBeNull();
  });
  it('com mais de um, mostra "Mostrando: <nome>" e troca o apê', () => {
    const { selectApartment } = useContext('partner', [apartment(sourceApartment, 'Meu apê'), apartment(beach, 'Apê da praia')]);
    const onSelect = vi.fn();
    render(<ApartmentSwitcher onSelect={onSelect} />);
    expect(screen.getByText('Mostrando:')).toBeInTheDocument();
    const select = screen.getByRole('combobox', { name: 'Planejamento do apê' });
    expect(select).toHaveDisplayValue('Meu apê');
    fireEvent.change(select, { target: { value: beach } });
    expect(selectApartment).toHaveBeenCalledWith(beach);
    expect(onSelect).toHaveBeenCalledWith(beach);
  });
});

describe('Criar, renomear e excluir planejamentos', () => {
  it('membro (não responsável) não vê o botão de novo planejamento nem renomear/excluir', () => {
    useContext('partner', [apartment(sourceApartment, 'Meu apê'), apartment(beach, 'Apê da praia')]);
    render(<ApartmentManager onOpen={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Novo planejamento/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Excluir/ })).toBeNull();
  });
  it('a pessoa responsável cria pedindo o nome e abre o apê criado', async () => {
    const { refresh } = useContext('owner', [apartment(sourceApartment, 'Meu apê')]);
    server.create.mockResolvedValue(beach);
    vi.spyOn(window, 'prompt').mockReturnValue('  Apê da praia ');
    const onOpen = vi.fn();
    render(<ApartmentManager onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: /Novo planejamento/ }));
    await waitFor(() => expect(onOpen).toHaveBeenCalledWith(beach));
    expect(server.create).toHaveBeenCalledWith({ data: { household_id: sourceHouse, name: 'Apê da praia' } });
    expect(refresh).toHaveBeenCalled();
  });
  it('mostra o erro do servidor quando a criação é recusada', async () => {
    useContext('owner', []);
    server.create.mockRejectedValue(new Error('Só a pessoa responsável pela casa pode criar, renomear ou excluir planejamentos do apê.'));
    vi.spyOn(window, 'prompt').mockReturnValue('Outro');
    render(<ApartmentManager onOpen={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Novo planejamento/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Só a pessoa responsável');
  });
  it('excluir pede confirmação com o aviso e não apaga se cancelar', async () => {
    useContext('owner', [apartment(beach, 'Apê da praia')]);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const onOpen = vi.fn();
    render(<ApartmentManager onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: /Excluir/ }));
    expect(confirm).toHaveBeenCalledWith('Isso apaga contrato, parcelas e obra deste planejamento. Se já houver pagamentos ou movimentos na caixinha, arquive em vez de excluir.');
    expect(DELETE_APARTMENT_WARNING).toBe('Isso apaga contrato, parcelas e obra deste planejamento. Se já houver pagamentos ou movimentos na caixinha, arquive em vez de excluir.');
    expect(server.remove).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: /Excluir/ }));
    await waitFor(() => expect(onOpen).toHaveBeenCalledWith(null));
    expect(server.remove).toHaveBeenCalledWith({ data: { id: beach } });
  });
  it('renomear recusa nome vazio sem chamar o servidor', () => {
    useContext('owner', [apartment(beach, 'Apê da praia')]);
    vi.spyOn(window, 'prompt').mockReturnValue('   ');
    render(<ApartmentManager onOpen={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Renomear/ }));
    expect(server.rename).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Dê um nome');
  });
});

describe('Arquivar e restaurar planejamentos', () => {
  it('um apê arquivado sai do seletor, mas o pagamento dele continua no saldo', () => {
    const s = twoApartments();
    s.apartments = s.apartments.map((a) => a.id === beach ? { ...a, archived_at: '2026-12-06T12:00:00.000Z' } : a);
    expect(householdApartments(s, sourceHouse).map((a) => a.name)).toEqual(['Meu apê']);
    expect(archivedApartments(s, sourceHouse).map((a) => a.name)).toEqual(['Apê da praia']);
    const mine = forApartment(s, sourceApartment);
    expect(mine.financial_payments.some((p) => p.id === 'praia-pago')).toBe(true);
    expect(mine.property_commitments.some((c) => c.id === 'praia-sinal')).toBe(false);
    const withArchived = monthlyLedger(mine, sourceUser).rows.find((r) => r.month === '2027-01');
    const without = monthlyLedger(forApartment(backupFixture(), sourceApartment), sourceUser).rows.find((r) => r.month === '2027-01');
    expect((withArchived?.apartment ?? 0) - (without?.apartment ?? 0)).toBe(1_000_00);
  });
  it('a pessoa responsável arquiva com confirmação e volta ao apê padrão', async () => {
    const { refresh } = useContext('owner', [apartment(sourceApartment, 'Meu apê'), apartment(beach, 'Apê da praia')]);
    server.archive.mockResolvedValue(true);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const onOpen = vi.fn();
    render(<ApartmentManager onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: /Arquivar/ }));
    await waitFor(() => expect(onOpen).toHaveBeenCalledWith(null));
    expect(window.confirm).toHaveBeenCalledWith(ARCHIVE_APARTMENT_WARNING);
    expect(server.archive).toHaveBeenCalledWith({ data: { id: sourceApartment, archived: true } });
    expect(refresh).toHaveBeenCalled();
  });
  it('excluir com pagamentos mostra a mensagem do banco, que manda arquivar', async () => {
    useContext('owner', [apartment(sourceApartment, 'Meu apê')]);
    server.remove.mockRejectedValue(new Error('Este planejamento tem pagamentos registrados. Arquive em vez de excluir.'));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<ApartmentManager onOpen={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Excluir/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Este planejamento tem pagamentos registrados. Arquive em vez de excluir.');
  });
  it('Projetos lista os arquivados com "Restaurar" (só para a pessoa responsável)', async () => {
    const archived = { ...apartment(beach, 'Apê da praia'), archived_at: '2026-12-06T12:00:00.000Z' };
    const { refresh, selectApartment } = useContext('owner', [apartment(sourceApartment, 'Meu apê')]);
    casa.value = { ...casa.value, snapshot: { apartments: [apartment(sourceApartment, 'Meu apê'), archived] } };
    server.archive.mockResolvedValue(true);
    render(<ArchivedApartments />);
    expect(screen.getByRole('heading', { name: 'Apês arquivados' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Restaurar – Apê da praia' }));
    await waitFor(() => expect(selectApartment).toHaveBeenCalledWith(beach));
    expect(server.archive).toHaveBeenCalledWith({ data: { id: beach, archived: false } });
    expect(refresh).toHaveBeenCalled();
    cleanup();
    casa.value = { ...casa.value, role: 'partner' };
    render(<ArchivedApartments />);
    expect(screen.queryByRole('button', { name: /Restaurar/ })).toBeNull();
  });
});
