import type { Row, Snapshot } from '@/lib/casa-types';

export type HouseholdProfile = Pick<Row<'profiles'>, 'id' | 'full_name' | 'avatar_url'> & { role: string };

export function householdProfiles(snapshot: Pick<Snapshot, 'profiles' | 'household_members'>, householdId: string, viewerId: string): HouseholdProfile[] {
  // Ex-members keep their history but are not listed as people of the house.
  const members = snapshot.household_members.filter(member => member.household_id === householdId && !member.left_at);
  if (!members.some(member => member.user_id === viewerId)) return [];
  return members.filter(member => member.user_id !== viewerId).flatMap(member => {
    const profile = snapshot.profiles.find(profile => profile.id === member.user_id);
    return profile ? [{ id: profile.id, full_name: profile.full_name, avatar_url: profile.avatar_url, role: member.role }] : [];
  });
}
/** People still in the house (left_at empty): the only choices for "quem pagou", "De quem" and "Dinheiro de quem". */
export function activeMembers(snapshot: Pick<Snapshot, 'household_members'>, householdId?: string) {
  return snapshot.household_members.filter(member => !member.left_at && (householdId === undefined || member.household_id === householdId));
}

/**
 * How a person appears in lists and history: "Eu" for the viewer, the name otherwise, with "(ex-membro)"
 * for someone who left the house. `short` keeps only the first name.
 */
export function personLabel(snapshot: Pick<Snapshot, 'profiles' | 'household_members'>, id: string, viewerId: string, short = false) {
  if (id === viewerId) return 'Eu';
  const full = snapshot.profiles.find(profile => profile.id === id)?.full_name?.trim() || 'Membro da casa';
  const name = short ? full.split(/\s+/)[0] ?? full : full;
  const left = snapshot.household_members.some(member => member.user_id === id && member.left_at);
  return left ? `${name} (ex-membro)` : name;
}
