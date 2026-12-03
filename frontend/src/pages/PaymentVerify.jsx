import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { CheckCircle, XCircle, ArrowRight } from 'lucide-react';
import { Spinner } from '../components/ui/kit';
import useAuthStore from '../store/authStore';
import api from '../services/api';
import PricingModal from '../components/paywall/PricingModal';
import { useSubscription } from '../hooks/useSubscription';

export default function PaymentVerify() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { fetchProfile } = useAuthStore();
  const reference = searchParams.get('reference');
  const gateway = searchParams.get('gateway');
  const token = searchParams.get('token');

  const [state, setState] = useState('loading'); // loading | success | pending | failed | error
  const [tier, setTier] = useState(null);
  const [showPricing, setShowPricing] = useState(false);
  const { tier: currentTier } = useSubscription();

  useEffect(() => {
    if (!reference) {
      setState('error');
      return;
    }
    verify();
  }, [reference]);

  async function verify() {
    setState('loading');
    try {
      let data;
      if (gateway === 'paypal' && token) {
        const response = await api.post('/payment/verify-paypal', { reference, token });
        data = response.data;
      } else {
        const response = await api.get(`/payment/verify/${encodeURIComponent(reference)}`);
        data = response.data;
      }

      if (data.status === 'success') {
        setTier(data.tier);
        setState('success');
        // Refresh profile so subscription_tier is up to date in the store
        fetchProfile();
      } else if (data.status === 'pending') {
        setState('pending');
      } else {
        setState('failed');
      }
    } catch {
      setState('error');
    }
  }

  const tierLabel = tier
    ? tier.charAt(0).toUpperCase() + tier.slice(1)
    : null;

  const btn = 'btn btn-primary btn-lg';
  const soft = 'btn btn-soft btn-lg';
  const title = 'font-wide text-[26px]';

  return (
    <div className="grid min-h-[100dvh] place-items-center bg-canvas p-3">
      <div key={state} className="rise w-full max-w-md rounded-sheet bg-white p-9 text-center">

        {state === 'loading' && (
          <>
            <Spinner className="mx-auto mb-6 h-7 w-7" />
            <h1 className={title}>Confirming payment</h1>
            <p className="mt-2 text-sm text-gray-500">Checking with the payment provider. This takes a moment.</p>
          </>
        )}

        {state === 'success' && (
          <>
            <span className="pop mx-auto mb-5 grid h-12 w-12 place-items-center rounded-full bg-sky-50 text-sky-700">
              <CheckCircle className="h-6 w-6" />
            </span>
            <h1 className={title}>Payment confirmed</h1>
            <p className="mb-6 mt-2 text-sm text-gray-500">
              Your account is now on <span className="font-semibold text-ink">{tierLabel}</span>. Start learning.
            </p>
            <button onClick={() => navigate('/documents')} className={btn}>
              Go to my Library <ArrowRight className="h-4 w-4" />
            </button>
          </>
        )}

        {state === 'pending' && (
          <>
            <Spinner className="mx-auto mb-6 h-7 w-7" />
            <h1 className={title}>Payment processing</h1>
            <p className="mb-6 mt-2 text-sm text-gray-500">
              Your payment is still being confirmed. This usually completes within a minute.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <button onClick={verify} className={btn}>Check again</button>
              <button onClick={() => navigate('/documents')} className={soft}>Go to Library</button>
            </div>
          </>
        )}

        {state === 'failed' && (
          <>
            <span className="pop mx-auto mb-5 grid h-12 w-12 place-items-center rounded-full bg-[#FEF3F2] text-[#B42318]">
              <XCircle className="h-6 w-6" />
            </span>
            <h1 className={title}>Payment not completed</h1>
            <p className="mb-6 mt-2 text-sm text-gray-500">
              The payment didn't go through. No charge was made.
            </p>
            <button onClick={() => setShowPricing(true)} className={btn}>View plans</button>
          </>
        )}

        {state === 'error' && (
          <>
            <span className="pop mx-auto mb-5 grid h-12 w-12 place-items-center rounded-full bg-[#FEF3F2] text-[#B42318]">
              <XCircle className="h-6 w-6" />
            </span>
            <h1 className={title}>Something went wrong</h1>
            <p className="mt-2 text-sm text-gray-500">We couldn't verify your payment automatically.</p>
            {reference && (
              <p className="mt-3 text-xs text-gray-500">
                Reference <span className="rounded-md bg-gray-100 px-2 py-0.5 font-mono text-ink">{reference}</span>
              </p>
            )}
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {reference && <button onClick={verify} className={btn}>Try again</button>}
              <button onClick={() => setShowPricing(true)} className={soft}>View plans</button>
            </div>
          </>
        )}

      </div>
      <PricingModal isOpen={showPricing} onClose={() => setShowPricing(false)} currentTier={currentTier} />
    </div>
  );
}
