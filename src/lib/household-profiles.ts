import type { Row, Snapshot } from '@/lib/casa-types';

export type HouseholdProfile = Pick<Row<'profiles'>, 'id' | 'full_name' | 'avatar_url'> & { role: string };

export function householdProfiles(snapshot: Pick<Snapshot, 'profiles' | 'household_members'>, householdId: string, viewerId: string): HouseholdProfile[] {
  const members = snapshot.household_members.filter(member => member.household_id === householdId);
  if (!members.some(member => member.user_id === viewerId)) return [];
  return members.filter(member => member.user_id !== viewerId).flatMap(member => {
    const profile = snapshot.profiles.find(profile => profile.id === member.user_id);
    return profile ? [{ id: profile.id, full_name: profile.full_name, avatar_url: profile.avatar_url, role: member.role }] : [];
  });
}