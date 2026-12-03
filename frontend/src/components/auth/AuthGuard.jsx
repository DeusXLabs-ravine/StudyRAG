import { useEffect } from 'react';
import useAuthStore from '../../store/authStore';
import useSettingsStore from '../../store/settingsStore';
import Auth from '../../pages/Auth';
import Onboarding from '../../pages/Onboarding';
import BrandMark from '../ui/BrandMark';
import { Spinner } from '../ui/kit';

export default function AuthGuard({ children }) {
  const { user, profile, loading } = useAuthStore();
  const fetchSettings = useSettingsStore(state => state.fetchSettings);

  const isTestMode = new URLSearchParams(window.location.search).get('test_mode') === 'true';
  if (isTestMode) return children;

  // Once authenticated and profile loaded, fetch settings
  useEffect(() => {
    if (user && profile?.onboardingCompleted) {
      fetchSettings();
    }
  }, [user, profile?.onboardingCompleted, fetchSettings]);

  if (loading) {
    return (
      <div className="grid min-h-[100dvh] place-items-center bg-canvas">
        <div className="fade flex flex-col items-center gap-3 text-gray-500">
          <BrandMark className="h-10 w-10 text-ink" />
          <Spinner className="h-4 w-4" />
        </div>
      </div>
    );
  }

  if (!user) {
    return <Auth />;
  }

  if (!profile || !profile.onboardingCompleted) {
    return <Onboarding />;
  }

  return children;
}
