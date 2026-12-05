import { useServerFn } from '@tanstack/react-start';
import { useCasa } from '@/components/app-shell';
import { BackupPanel } from '@/components/backup-panel';
import { getHouseBackup, importHouseBackup } from '@/lib/backup.functions';

export function BackupSettings() {
  const { household, userId, role, refresh } = useCasa();
  const readBackup = useServerFn(getHouseBackup);
  const importData = useServerFn(importHouseBackup);
  return <BackupPanel isOwner={role === 'owner'} householdName={household.name}
    readBackup={() => readBackup({ data: { household_id: household.id } })}
    importData={input => importData({ data: { household_id: household.id, ...input } })} onImported={refresh} />;
}