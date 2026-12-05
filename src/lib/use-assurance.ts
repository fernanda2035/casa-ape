import { useCallback, useEffect, useState } from 'react';
import { requiresAuthenticator } from './auth-policy';
import { supabase } from '@/integrations/supabase/client';

export function useAssurance() {
  const [loading, setLoading] = useState(true);
  const [level, setLevel] = useState<string | null>(null);
  const [required, setRequired] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error) {
      setLevel(null);
      setLoading(false);
      return null;
    }
    setLevel(data.currentLevel);
    setRequired(requiresAuthenticator(data.currentLevel, data.nextLevel));
    setLoading(false);
    return data.currentLevel;
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  return { loading, level, required, refresh };
}
