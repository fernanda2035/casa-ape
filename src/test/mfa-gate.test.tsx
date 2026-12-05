import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MfaGate } from '@/components/mfa-gate';

const mfa = vi.hoisted(() => ({ listFactors: vi.fn(), unenroll: vi.fn(), enroll: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: { mfa } } }));

afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe('Cadastro opcional do autenticador', () => {
  it('remove apenas cadastros TOTP pendentes do Casa & Apê antes de cadastrar novamente', async () => {
    mfa.listFactors.mockResolvedValue({ data: { totp: [], all: [
      { id: 'pending', factor_type: 'totp', status: 'unverified', friendly_name: 'Casa & Apê' },
      { id: 'verified', factor_type: 'totp', status: 'verified', friendly_name: 'Casa & Apê' },
      { id: 'other', factor_type: 'totp', status: 'unverified', friendly_name: 'Outro app' },
      { id: 'phone', factor_type: 'phone', status: 'unverified', friendly_name: 'Casa & Apê' },
    ] }, error: null });
    mfa.unenroll.mockResolvedValue({ error: null });
    mfa.enroll.mockResolvedValue({ data: { id: 'new', totp: { qr_code: '', secret: '' } }, error: null });
    render(<MfaGate onVerified={() => {}} onCancel={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Configurar autenticador' }));
    await waitFor(() => expect(mfa.enroll).toHaveBeenCalledWith({ factorType: 'totp', friendlyName: 'Casa & Apê' }));
    expect(mfa.unenroll).toHaveBeenCalledTimes(1);
    expect(mfa.unenroll).toHaveBeenCalledWith({ factorId: 'pending' });
  });
});