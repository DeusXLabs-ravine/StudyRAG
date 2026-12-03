import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Spinner } from '../components/ui/kit';

export default function AuthCallback() {
  const navigate = useNavigate();
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;

    async function exchange() {
      const params = new URLSearchParams(window.location.search);
      const code = params.get('code');

      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) {
          console.error('[AuthCallback] code exchange failed:', error.message);
          navigate('/?auth_error=1', { replace: true });
          return;
        }
      }
      // getSession picks up the new session whether code was exchanged above
      // or a hash-based implicit flow was used
      const { data: { session } } = await supabase.auth.getSession();
      navigate(session ? '/library' : '/?auth_error=1', { replace: true });
    }

    exchange();
  }, [navigate]);

  return (
    <div className="grid min-h-[100dvh] place-items-center bg-canvas p-3">
      <div className="fade flex flex-col items-center gap-3 rounded-sheet bg-white px-12 py-10 text-gray-500">
        <Spinner className="h-6 w-6" />
        <p className="text-sm font-medium">Signing you in...</p>
      </div>
    </div>
  );
}
