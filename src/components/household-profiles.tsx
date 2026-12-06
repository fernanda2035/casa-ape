import { Eye, Users } from 'lucide-react';
import { roleLabel } from '@/lib/people';
import { ProfileAvatar } from '@/components/profile-avatar';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger, DialogClose } from '@/components/ui/dialog';
import type { HouseholdProfile } from '@/lib/household-profiles';

export function HouseholdProfiles({ profiles, houseName }: { profiles: HouseholdProfile[]; houseName: string }) {
  return <section className="mt-8 border-t pt-6" aria-label="Perfis da casa">
    <h3 className="panel-title flex items-center gap-2"><Users className="size-4 shrink-0 text-primary" />Perfis da casa</h3>
    {profiles.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">Ainda não há outra pessoa na casa.</p> : <ul className="mt-3 divide-y">
      {profiles.map(profile => <li key={profile.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
        <div className="flex min-w-0 items-center gap-3"><ProfileAvatar profile={profile} decorative className="size-11 shrink-0" /><div className="min-w-0"><p className="break-words font-semibold">{profile.full_name || 'Membro da casa'}</p><p className="text-xs text-muted-foreground">{roleLabel(profile.role)}</p></div></div>
        <Dialog><DialogTrigger asChild><Button variant="outline" size="icon" aria-label={`Ver perfil de ${profile.full_name || 'membro da casa'}`} title="Ver perfil"><Eye /></Button></DialogTrigger>
          <DialogContent className="max-h-[85dvh] w-[calc(100%-2rem)] max-w-sm overflow-y-auto rounded-lg">
            <div className="flex justify-center"><ProfileAvatar profile={profile} decorative className="size-20 shrink-0" /></div>
            <DialogTitle className="min-w-0 break-words text-center leading-normal tracking-normal">{profile.full_name || 'Membro da casa'}</DialogTitle>
            <DialogDescription className="break-words text-center">{houseName}</DialogDescription>
            <dl className="border-t pt-4 text-sm"><dt className="text-muted-foreground">Papel na casa</dt><dd className="mt-1 font-medium">{roleLabel(profile.role)}</dd></dl>
            <DialogClose asChild><Button variant="outline">Fechar perfil</Button></DialogClose>
          </DialogContent>
        </Dialog>
      </li>)}
    </ul>}
  </section>;
}