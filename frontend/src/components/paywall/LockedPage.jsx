import { useState } from 'react';
import PricingModal from './PricingModal';
import { useSubscription } from '../../hooks/useSubscription';

export default function LockedPage({ icon: Icon, title, description, tier = 'Pro' }) {
  const [showPricing, setShowPricing] = useState(false);
  const { tier: currentTier } = useSubscription();

  return (
    <>
      <div className="grid min-h-[70vh] place-items-center px-4">
        <div className="rise max-w-md text-center">
          <span className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-tile text-sky-700">
            <Icon className="h-6 w-6" />
          </span>
          <span className="chip mb-4">{tier} feature</span>
          <h1 className="title-page">{title}</h1>
          <p className="mb-7 mt-2 text-sm text-gray-500">{description}</p>
          <button onClick={() => setShowPricing(true)} className="btn btn-primary btn-lg">
            Upgrade to {tier}
          </button>
        </div>
      </div>

      <PricingModal
        isOpen={showPricing}
        onClose={() => setShowPricing(false)}
        highlightTier={tier.toLowerCase()}
        currentTier={currentTier}
      />
    </>
  );
}
