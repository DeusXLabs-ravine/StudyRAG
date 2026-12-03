import { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import PublicShell from '../components/layout/PublicShell';
import { Spinner } from '../components/ui/kit';
import { Check, CheckCircle, CreditCard, Landmark, Send, X, GraduationCap } from 'lucide-react';
import SEO from '../components/common/SEO';
import useAuthStore from '../store/authStore';
import api from '../services/api';
import { formatTierPrice, checkIsNigerianUser, isNigerianUserSync } from '../utils/currency';
import NativePayButton from '../components/paywall/NativePayButton';

const MONTHLY_TIERS = [
  {
    id: 'free',
    name: 'Free',
    ngn: 0,
    usd: 0,
    desc: 'Start studying with your own material for free.',
    features: [
      'Up to 3 library documents',
      '75 chats per month',
      'Temporary chats only',
      'Learn mode included',
      'Community support',
    ],
    cta: 'Get Started',
    popular: false,
  },
  {
    id: 'basic',
    name: 'Basic',
    ngn: 5000,
    usd: 10,
    desc: 'Regular coursework with a taste of advanced tools.',
    features: [
      'Up to 10 library documents',
      '200 chats per month',
      'Full chat history',
      '3 Teach Mode sessions/month',
      '2 Study podcasts/month',
      'Standard support',
    ],
    cta: 'Choose Basic',
    popular: false,
  },
  {
    id: 'pro',
    name: 'Pro',
    ngn: 15000,
    usd: 20,
    desc: 'Unlimited advanced tools for deeper study.',
    features: [
      'Up to 50 library documents',
      '1,500 chats per month',
      'Unlimited Teach Mode',
      'Unlimited Study podcasts',
      'Image and diagram generation',
      'Priority processing',
    ],
    cta: 'Go Pro',
    popular: true,
  },
  {
    id: 'max',
    name: 'Max',
    ngn: 45000,
    usd: 45,
    desc: 'For intensive study loads and power users.',
    features: [
      'Up to 200 library documents',
      'Unlimited AI with fair use',
      'Everything in Pro',
      'Priority AI reasoning models',
      'Study Buddy voice partner',
      '24/7 priority support',
    ],
    cta: 'Get Max',
    popular: false,
  },
];

// Annual = 10 months price (2 months free)
const ANNUAL_MULTIPLIER = 10;
const STUDENT_DISCOUNT = 0.75; // 25% off

function getAnnualTiers(isStudent) {
  return MONTHLY_TIERS.map(t => {
    if (t.id === 'free') return { ...t };
    const annualNgn = Math.round(t.ngn * ANNUAL_MULTIPLIER * (isStudent ? STUDENT_DISCOUNT : 1));
    const annualUsd = Math.round(t.usd * ANNUAL_MULTIPLIER * (isStudent ? STUDENT_DISCOUNT : 1));
    const monthlyEquivNgn = Math.round(annualNgn / 12);
    const monthlyEquivUsd = Math.round(annualUsd / 12 * 10) / 10;
    return {
      ...t,
      ngn: annualNgn,
      usd: annualUsd,
      annualNgn,
      annualUsd,
      monthlyEquivNgn,
      monthlyEquivUsd,
      isAnnual: true,
    };
  });
}

const pricingHighlights = [
  {
    title: 'Start free, upgrade when your workload grows',
    text: 'The free plan lets you test StudyRAG with real material before moving to higher chat or document limits.',
  },
  {
    title: 'Choose by document volume and study intensity',
    text: 'If you study from many textbooks, papers, or lecture packs, the higher tiers are designed to give you more room and more conversations.',
  },
  {
    title: 'Built for students who study from sources',
    text: 'Every plan is designed around notes, PDFs, lecture slides, and revision workflows rather than generic AI usage alone.',
  },
];

const pricingSchema = [
  {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: 'StudyRAG Pricing',
    url: 'https://studyrag.co/pricing',
    description: 'StudyRAG pricing plans for students who want AI-powered study from notes, PDFs, and other source material. Plans from free to ₦45,000/mo.',
  },
  {
    '@context': 'https://schema.org',
    '@type': 'OfferCatalog',
    name: 'StudyRAG Pricing Plans',
    itemListElement: MONTHLY_TIERS.map((tier) => ({
      '@type': 'Offer',
      name: tier.name,
      price: String(tier.usd),
      priceCurrency: 'USD',
      description: tier.desc,
      category: 'EducationApplication',
    })),
  },
];

async function openFlutterwaveInline({ publicKey, txRef, amount, currency, userEmail, userName, tier, billing, onSuccess, onClose }) {
  if (!window.FlutterwaveCheckout) {
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.flutterwave.com/v3.js';
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }
  window.FlutterwaveCheckout({
    public_key: publicKey,
    tx_ref: txRef,
    amount,
    currency,
    payment_options: 'card',
    meta: { tier, billing: billing || 'monthly', source: 'studyrag_web' },
    customer: { email: userEmail, name: userName },
    callback: (data) => {
      if (data.status === 'successful' || data.status === 'completed') {
        onSuccess?.(data);
      } else {
        onClose?.(new Error('Payment was not successful'));
      }
    },
    onclose: () => onClose?.(),
    customizations: {
      title: 'StudyRAG',
      description: `StudyRAG ${tier ? tier.charAt(0).toUpperCase() + tier.slice(1) : ''} Subscription`,
      logo: 'https://studyrag.co/logo.png',
    },
  });
}

async function openPaystackInline({ accessCode, onSuccess, onClose: onPopupClose }) {
  const { default: PaystackPop } = await import('@paystack/inline-js');
  const popup = new PaystackPop();
  popup.resumeTransaction(accessCode, {
    onSuccess(transaction) { onSuccess?.(transaction); },
    onCancel() { onPopupClose?.(); },
    onError(error) { onPopupClose?.(error); },
  });
}

export default function Pricing() {
  const navigate = useNavigate();
  const { user, fetchProfile } = useAuthStore();
  const [selectedTier, setSelectedTier] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [paymentSuccess, setPaymentSuccess] = useState(null);
  const [isNG, setIsNG] = useState(isNigerianUserSync());
  const [billing, setBilling] = useState('monthly');

  // Student discount state
  const [isStudent, setIsStudent] = useState(false);
  const [showStudentModal, setShowStudentModal] = useState(false);
  const [studentEmail, setStudentEmail] = useState('');
  const [studentLoading, setStudentLoading] = useState(false);
  const [studentError, setStudentError] = useState('');

  useEffect(() => {
    checkIsNigerianUser().then(setIsNG);
  }, []);

  const tierData = useMemo(
    () => billing === 'annual' ? getAnnualTiers(isStudent) : MONTHLY_TIERS,
    [billing, isStudent]
  );

  const tiers = useMemo(() => tierData.map(t => {
    if (billing === 'annual' && t.id !== 'free') {
      // Show per-month equivalent
      const equiv = isNG ? t.monthlyEquivNgn : t.monthlyEquivUsd;
      const currency = isNG ? '₦' : '$';
      const total = isNG ? t.ngn : t.usd;
      const totalCurrency = isNG ? '₦' : '$';
      return {
        ...t,
        price: `${currency}${equiv?.toLocaleString()}`,
        priceSecondary: `${totalCurrency}${total?.toLocaleString()} billed annually`,
        priceValue: t.ngn,
      };
    }
    const price = formatTierPrice(t.ngn, t.usd, isNG);
    return { ...t, price: price.primary, priceSecondary: price.secondary, priceValue: t.ngn };
  }), [tierData, isNG, billing]);

  useEffect(() => {
    if (user && tiers.length > 0) {
      const params = new URLSearchParams(window.location.search);
      const checkoutTier = params.get('checkoutTier');
      const checkoutChannel = params.get('checkoutChannel');
      const checkoutGateway = params.get('checkoutGateway') || (params.get('checkoutChannel') === 'card' ? 'flutterwave' : 'paystack');

      if (checkoutTier && checkoutChannel) {
        const tierObj = tiers.find(t => t.id === checkoutTier);
        if (tierObj) {
          setSelectedTier(tierObj);
          window.history.replaceState({}, '', '/pricing');
          handleCheckout(checkoutChannel, checkoutGateway, tierObj);
        }
      }
    }
  }, [user, tiers]);

  const paymentChannels = isNG ? [
    { id: 'card', gateway: 'flutterwave', name: 'Pay with Card', icon: CreditCard, description: 'Visa, Mastercard, Verve — all countries' },
    { id: 'bank_transfer', gateway: 'paystack', name: 'Pay via Bank Transfer', icon: Send, description: 'Transfer directly from your bank' },
    { id: 'bank', gateway: 'paystack', name: 'Pay via Bank or USSD', icon: Landmark, description: 'Use your bank account or USSD code' },
  ] : [
    { id: 'card', gateway: 'flutterwave', name: 'Pay with Card', icon: CreditCard, description: 'Visa, Mastercard — international cards accepted' },
  ];

  const handleCheckout = async (channelId, gateway = 'paystack', customTier = selectedTier) => {
    if (!user) {
      const redirectUri = encodeURIComponent(`/pricing?checkoutTier=${customTier.id}&checkoutChannel=${channelId}&checkoutGateway=${gateway}`);
      window.location.href = `/login?redirect=${redirectUri}`;
      return;
    }

    setIsLoading(true);
    setErrorMsg('');

    try {
      const { data } = await api.post('/payment/checkout', {
        tier: customTier.id,
        channel: channelId,
        gateway,
        currency: isNG ? 'NGN' : 'USD',
        billing,
      });

      if (!data.flutterwavePublicKey && !data.accessCode && !data.checkoutUrl) {
        throw new Error('No payment session received');
      }

      if (data.flutterwavePublicKey) {
        setIsLoading(false);
        await openFlutterwaveInline({
          publicKey: data.flutterwavePublicKey,
          txRef: data.txRef || data.paymentReference,
          amount: data.amount,
          currency: data.currency,
          userEmail: data.userEmail,
          userName: data.userName,
          tier: customTier.id,
          billing,
          onSuccess: async (flwData) => {
            try {
              await api.post('/payment/verify-flutterwave', {
                transactionId: flwData.transaction_id,
                txRef: data.txRef || data.paymentReference,
              });
            } catch { /* webhook handles it */ }
            await fetchProfile();
            setPaymentSuccess(customTier.name);
            setSelectedTier(null);
          },
          onClose: (error) => {
            if (error) setErrorMsg('Payment did not complete. Please try again.');
          },
        });
      } else if (data.accessCode) {
        setIsLoading(false);
        await openPaystackInline({
          accessCode: data.accessCode,
          onSuccess: async () => {
            try {
              await api.get(`/payment/verify/${encodeURIComponent(data.paymentReference)}`);
            } catch { /* webhook handles it */ }
            await fetchProfile();
            setPaymentSuccess(customTier.name);
            setSelectedTier(null);
          },
          onClose: (error) => {
            if (error) setErrorMsg('Payment did not complete. Please try again.');
          },
        });
      } else if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
      } else {
        throw new Error('Payment gateway unavailable. Please try a different payment method.');
      }
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'An error occurred during checkout. Please try again.';
      setErrorMsg(msg);
      setIsLoading(false);
    }
  };

  const handleClaimStudent = async () => {
    setStudentLoading(true);
    setStudentError('');
    try {
      await api.post('/auth/claim-student', { studentEmail });
      setIsStudent(true);
      setBilling('annual');
      setShowStudentModal(false);
      setStudentEmail('');
    } catch (err) {
      setStudentError(err.message || 'Could not verify student status. Check your email and try again.');
    } finally {
      setStudentLoading(false);
    }
  };

  const tab = (on) => `h-[30px] rounded-full px-3.5 text-xs font-semibold transition-[background-color,color,scale] duration-150 active:scale-[0.97] ${on ? 'bg-white text-ink shadow-[0_1px_2px_rgba(11,18,32,0.08)]' : 'text-gray-500 hover:text-ink'}`;
  const overlay = 'fade fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4';
  const dialog = 'pop relative w-full overflow-hidden rounded-[20px] bg-white shadow-[0_16px_40px_rgba(11,18,32,0.14)]';

  return (
    <PublicShell>
      <SEO
        title="StudyRAG Pricing Plans for Students and Exam Prep"
        description="Compare StudyRAG pricing plans for grounded AI study with notes, PDFs, quizzes, flashcards, and higher document limits as your workload grows."
        canonical="/pricing"
        keywords={[
          'study app pricing',
          'ai study platform pricing',
          'exam prep ai subscription',
          'study rag pricing',
          'student ai plans',
        ]}
        schema={pricingSchema}
      />

      <section className="flex flex-wrap items-end justify-between gap-5">
        <div className="flex flex-col gap-2.5">
          <h1 className="title-xl max-w-[620px] text-[clamp(32px,3.8vw,44px)] [text-wrap:balance]">
            Start free. Upgrade when your workload grows.
          </h1>
          <p className="max-w-[460px] text-sm text-gray-500">
            Plans scale with how many documents you study from and how much you chat.
          </p>
        </div>

        <div className="flex flex-col items-start gap-2 sm:items-end">
          <div className="flex flex-wrap gap-2">
            <div className="flex gap-1 rounded-full bg-gray-100 p-[3px]" role="group" aria-label="Billing period">
              <button type="button" onClick={() => setBilling('monthly')} aria-pressed={billing === 'monthly'} className={tab(billing === 'monthly')}>Monthly</button>
              <button type="button" onClick={() => setBilling('annual')} aria-pressed={billing === 'annual'} className={tab(billing === 'annual')}>Annual · 2 months free</button>
            </div>
            <div className="flex gap-1 rounded-full bg-gray-100 p-[3px]" role="group" aria-label="Currency">
              <button type="button" onClick={() => setIsNG(false)} aria-pressed={!isNG} className={tab(!isNG)}>USD</button>
              <button type="button" onClick={() => setIsNG(true)} aria-pressed={isNG} className={tab(isNG)}>NGN</button>
            </div>
          </div>
          {isStudent ? (
            billing === 'annual' && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700">
                <GraduationCap className="h-3.5 w-3.5" />
                Student discount applied, 25% off annual
              </span>
            )
          ) : (
            <button
              type="button"
              onClick={() => setShowStudentModal(true)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 transition-colors hover:text-sky-800"
            >
              <GraduationCap className="h-3.5 w-3.5" />
              Student? Verify your .edu email for 25% off annual
            </button>
          )}
        </div>
      </section>

      <section className="stagger grid items-stretch gap-2 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
        {tiers.map((tier) => {
          const pop = tier.popular;
          return (
            <div
              key={tier.id}
              className={`flex flex-col gap-3.5 rounded-[18px] border p-[18px] ${pop ? 'border-ink bg-ink text-white' : 'border-line bg-white text-ink'}`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[15px] font-semibold">{tier.name}</span>
                {pop && <span className="text-[11px] font-bold text-sky-300">Most popular</span>}
              </div>
              <div>
                <div className="font-wide text-[30px] leading-none">
                  {tier.price}
                  {tier.id !== 'free' && (
                    <span className={`ml-1 font-sans text-[13px] font-medium ${pop ? 'text-[#A9B3C4]' : 'text-gray-500'}`} style={{ fontStretch: '100%', letterSpacing: 0 }}>/ month</span>
                  )}
                </div>
                <div className={`mt-1.5 min-h-4 text-xs ${pop ? 'text-[#A9B3C4]' : 'text-gray-500'}`}>
                  {tier.id === 'free' ? 'Free forever' : (tier.priceSecondary || 'Billed monthly')}
                </div>
              </div>
              <p className={`min-h-[38px] text-[13px] leading-normal ${pop ? 'text-[#A9B3C4]' : 'text-gray-500'}`}>{tier.desc}</p>
              <button
                type="button"
                onClick={() => (tier.id === 'free' ? navigate('/documents') : setSelectedTier(tier))}
                className={`btn h-[38px] w-full active:scale-[0.98] ${pop ? 'bg-sky-500 text-ink hover:bg-sky-400 hover:text-ink' : 'bg-gray-100 text-ink hover:bg-gray-200'}`}
              >
                {tier.cta}
              </button>
              <div className={`flex flex-col gap-2 border-t pt-3 ${pop ? 'border-white/10' : 'border-gray-100'}`}>
                {tier.features.map((feat) => (
                  <div key={feat} className="flex items-start gap-2 text-[13px] leading-snug">
                    <Check className={`mt-px h-4 w-4 flex-none ${pop ? 'text-sky-300' : 'text-sky-600'}`} />
                    {feat}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </section>

      <section className="grid gap-5 border-t border-gray-100 pt-6 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
        {pricingHighlights.map((item) => (
          <div key={item.title}>
            <h2 className="text-sm font-semibold">{item.title}</h2>
            <p className="mt-1 text-[13px] leading-normal text-gray-500">{item.text}</p>
          </div>
        ))}
      </section>

      {/* Payment method */}
      {selectedTier && (
        <div className={overlay} onClick={() => !isLoading && setSelectedTier(null)}>
          <div className={`${dialog} flex max-h-[90vh] max-w-md flex-col`} onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Select payment method">
            <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-6 py-5">
              <div>
                <h3 className="title-section">Choose how to pay</h3>
                <p className="mt-1 text-[13px] text-gray-500">
                  {selectedTier.name}, {selectedTier.price}/mo{billing === 'annual' ? ', billed annually' : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => !isLoading && setSelectedTier(null)}
                aria-label="Close"
                className="btn btn-soft btn-icon flex-none"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5">
              <NativePayButton
                tier={selectedTier.id}
                currency={isNG ? 'NGN' : 'USD'}
                user={user}
                onRequireLogin={() => handleCheckout('apple_pay', 'paystack', selectedTier)}
                onSuccess={async () => {
                  await fetchProfile();
                  setPaymentSuccess(selectedTier.name);
                  setSelectedTier(null);
                }}
                onError={(msg) => setErrorMsg(typeof msg === 'string' ? msg : 'Payment failed. Please try again.')}
              />

              {errorMsg && (
                <div role="alert" className="mb-4 rounded-xl bg-[#FEF3F2] px-3.5 py-2.5 text-[13px] text-[#B42318]">
                  {errorMsg}
                </div>
              )}

              <div className="flex flex-col gap-2">
                {paymentChannels.map((channel) => {
                  const Icon = channel.icon;
                  return (
                    <button
                      key={channel.id}
                      type="button"
                      onClick={() => handleCheckout(channel.id, channel.gateway)}
                      disabled={isLoading}
                      className="flex w-full items-center gap-3.5 rounded-2xl border border-line bg-white p-4 text-left transition-[border-color,scale] duration-150 hover:border-sky-300 active:scale-[0.99] disabled:pointer-events-none disabled:opacity-50"
                    >
                      <span className="grid h-10 w-10 flex-none place-items-center rounded-xl bg-gray-100 text-ink">
                        <Icon className="h-[18px] w-[18px]" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold">{channel.name}</span>
                        <span className="block text-xs text-gray-500">{channel.description}</span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <p className="mt-5 text-center text-xs text-gray-400">Secured by Flutterwave and Paystack</p>
            </div>

            {isLoading && (
              <div className="fade absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-white/85">
                <Spinner className="h-6 w-6" />
                <p className="shimmer text-sm font-semibold">Starting checkout</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Success */}
      {paymentSuccess && (
        <div className={overlay} onClick={() => setPaymentSuccess(null)}>
          <div className={`${dialog} max-w-sm p-7 text-center`} onClick={e => e.stopPropagation()} role="dialog" aria-modal="true">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-sky-50 text-sky-600">
              <CheckCircle className="h-6 w-6" />
            </span>
            <h2 className="title-section mt-4">You&apos;re on {paymentSuccess}</h2>
            <p className="mt-1.5 text-[13px] text-gray-500">Your upgrade is active. Everything in the plan is unlocked.</p>
            <button
              type="button"
              onClick={() => { setPaymentSuccess(null); navigate('/library'); }}
              className="btn btn-ink btn-lg mt-6 w-full"
            >
              Go to Library
            </button>
          </div>
        </div>
      )}

      {/* Student discount */}
      {showStudentModal && (
        <div className={overlay} onClick={() => setShowStudentModal(false)}>
          <div className={`${dialog} max-w-sm p-6`} onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Student discount">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h3 className="title-section">Student discount</h3>
                <p className="mt-0.5 text-xs text-gray-500">25% off all annual plans</p>
              </div>
              <button type="button" onClick={() => setShowStudentModal(false)} aria-label="Close" className="btn btn-soft btn-icon flex-none">
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mb-4 text-[13px] leading-normal text-gray-600">
              Enter your academic email (.edu, .ac.uk, .edu.ng and similar) to unlock the discount on annual plans.
            </p>

            {studentError && (
              <div role="alert" className="mb-3 rounded-xl bg-[#FEF3F2] px-3.5 py-2.5 text-[13px] text-[#B42318]">
                {studentError}
              </div>
            )}

            <input
              type="email"
              value={studentEmail}
              onChange={e => { setStudentEmail(e.target.value); setStudentError(''); }}
              placeholder="yourname@university.edu"
              className="field mb-3"
            />

            <button
              type="button"
              onClick={handleClaimStudent}
              disabled={studentLoading || !studentEmail.trim()}
              className="btn btn-ink btn-lg w-full gap-2"
            >
              {studentLoading && <Spinner className="h-4 w-4 !border-white/30 !border-t-white" />}
              {studentLoading ? 'Verifying' : 'Apply discount'}
            </button>
          </div>
        </div>
      )}
    </PublicShell>
  );
}
