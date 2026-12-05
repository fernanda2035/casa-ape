import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import type { Row } from '@/lib/casa-types';

export function ProfileAvatar({ profile, className }: { profile?: Pick<Row<'profiles'>, 'full_name' | 'avatar_url'> | null; className?: string }) {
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
  return <Avatar className={className}><AvatarImage src={url || undefined} alt={profile ? `Foto de ${profile.full_name}` : ''} /><AvatarFallback>{initials}</AvatarFallback></Avatar>;
}
