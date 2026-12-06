import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import type { Row } from '@/lib/casa-types';

/** decorative: the name is already written next to it, so screen readers skip the photo (alt=""). */
export function ProfileAvatar({ profile, className, decorative = false }: { profile?: Pick<Row<'profiles'>, 'full_name' | 'avatar_url'> | null; className?: string; decorative?: boolean }) {
  const [url, setUrl] = useState('');
  const path = profile?.avatar_url;
  useEffect(() => {
    let active = true;
    setUrl('');
    if (path) void supabase.storage.from('avatars').createSignedUrl(path, 3600).then(({ data }) => {
      if (active && data) setUrl(data.signedUrl);
    });
    return () => { active = false; };
  }, [path]);
  const initials = profile?.full_name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || '?';
  return <Avatar className={className} aria-hidden={decorative || undefined}><AvatarImage src={url || undefined} alt={decorative || !profile ? '' : `Foto de ${profile.full_name}`} /><AvatarFallback>{initials}</AvatarFallback></Avatar>;
}
