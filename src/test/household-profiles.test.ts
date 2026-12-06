import { describe, expect, it } from 'vitest';
import { householdProfiles } from '@/lib/household-profiles';
import { backupFixture, partnerUser, sourceHouse, sourceUser, targetHouse, targetUser } from './backup-fixture';

function fixture() {
  const snapshot = backupFixture();
  const base = snapshot.profiles[0];
  if (!base) throw new Error('Missing fixture profile');
  snapshot.profiles.push({ ...base, id: partnerUser, full_name: 'Amado exemplo', email: 'privado@example.test' }, { ...base, id: targetUser });
  snapshot.household_members.push({ household_id: sourceHouse, user_id: partnerUser, role: 'partner', left_at: null }, { household_id: targetHouse, user_id: targetUser, role: 'owner', left_at: null });
  return snapshot;
}

describe('Perfis da casa, somente consulta com exemplos locais', () => {
  it('inclui o membro da casa atual, sem incluir quem está em outra casa ou a própria pessoa', () => {
    expect(householdProfiles(fixture(), sourceHouse, sourceUser).map(p => p.id)).toEqual([partnerUser]);
  });
  it('não oferece dados do perfil de uma casa da qual a pessoa não participa', () => {
    expect(householdProfiles(fixture(), sourceHouse, targetUser)).toEqual([]);
  });
  it('limita os dados oferecidos a nome, foto, identificação e papel', () => {
    expect(householdProfiles(fixture(), sourceHouse, sourceUser)[0]).toEqual({ id: partnerUser, full_name: 'Amado exemplo', avatar_url: null, role: 'partner' });
  });
});