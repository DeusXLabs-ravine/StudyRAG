import { useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Spinner } from '../components/ui/kit';
import useBuddyProfile from '../hooks/useBuddyProfile';
import { useSubscription } from '../hooks/useSubscription';
import BuddyShell from '../components/buddy/BuddyShell';
import BuddyWizard from '../components/buddy/wizard/BuddyWizard';
import UpgradeModal from '../components/paywall/UpgradeModal';

export default function BuddyPage() {
  const navigate = useNavigate();
  const { canUseBuddy } = useSubscription();
  const {
    profileLoaded,
    loadingProfile,
    needsOnboarding,
    profile,
  } = useBuddyProfile();

  const [showEdit, setShowEdit] = useState(false);
  const [showUpgrade, setShowUpgrade] = useState(false);

  useEffect(() => {
    document.title = 'Study Buddy · StudyRAG';
    return () => { document.title = 'StudyRAG'; };
  }, []);

  if (!canUseBuddy) {
    return (
      <div className="page flex-1">
        <div className="rise mx-auto my-auto w-full max-w-[460px]">
          <div className="flex items-center gap-2">
            <h1 className="title-page">Study Buddy</h1>
            <span className="rounded-full bg-ink px-2 py-[3px] text-[10px] font-bold text-white">MAX</span>
          </div>
          <p className="mt-4 text-[15px] leading-relaxed text-gray-700">
            A voice study partner you set up to match how you learn. You pick the name, the voice, the vibe and what they know about.
          </p>
          <p className="mt-2 text-[15px] leading-relaxed text-gray-500">
            They listen while you explain, push back when something does not add up, and add their own take. More study group than tutor.
          </p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={() => setShowUpgrade(true)} className="btn btn-ink btn-lg">
              Upgrade to Max
            </button>
            <button type="button" onClick={() => navigate('/study')} className="btn btn-soft btn-lg gap-1.5">
              Maybe later
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
        {showUpgrade && <UpgradeModal feature="buddy" onClose={() => setShowUpgrade(false)} />}
      </div>
    );
  }

  if (!profileLoaded || loadingProfile) {
    return (
      <div className="grid flex-1 place-items-center">
        <Spinner className="h-5 w-5" />
      </div>
    );
  }

  if (needsOnboarding || showEdit) {
    return (
      <BuddyWizard
        initialProfile={showEdit ? profile : null}
        onDone={() => setShowEdit(false)}
        onCancel={showEdit ? () => setShowEdit(false) : () => navigate('/study')}
      />
    );
  }

  return (
    <BuddyShell
      onExit={() => navigate('/study')}
      onSettings={() => setShowEdit(true)}
      onOpenSage={() => navigate('/chat')}
    />
  );
}
