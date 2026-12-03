import { useState } from 'react';
import { X, Sparkles, GraduationCap, Gamepad2, FlaskConical, Lock, Radio, Mic, Cpu, Image as ImageIcon } from 'lucide-react';
import PricingModal from './PricingModal';
import { useSubscription } from '../../hooks/useSubscription';

const FEATURE_META = {
  teach:       { icon: GraduationCap, label: 'Teach Mode',          desc: 'Live audio sessions with your AI tutor, Sage.',                                tier: 'Pro' },
  games:       { icon: Gamepad2,      label: 'In-Chat Games',       desc: 'Quiz games, speed rounds, and matching challenges.',                            tier: 'Pro' },
  simulations: { icon: FlaskConical,  label: 'Physics Lab',         desc: 'Interactive simulations and 3D science experiments.',                           tier: 'Pro' },
  documents:   { icon: Lock,          label: 'More Documents',      desc: 'Upload more study materials to your library.',                                   tier: 'Basic' },
  podcast:     { icon: Radio,         label: 'Study Break Podcast', desc: 'Two AI hosts discuss your module using analogies tailored to your interests.',   tier: 'Pro' },
  live:        { icon: Mic,           label: 'Live Teaching',       desc: 'Real-time voice teaching sessions with Sage.',                                  tier: 'Pro' },
  tts:         { icon: Radio,         label: 'Audio Generation',    desc: 'Generate podcast-style audio for any study material.',                           tier: 'Pro' },
  proModels:   { icon: Cpu,           label: 'Pro AI Models',       desc: 'Access advanced reasoning models for deeper analysis.',                         tier: 'Pro' },
  diagrams:    { icon: ImageIcon,     label: 'Diagram Generation',  desc: 'Generate diagrams and illustrations for visual learning.',                      tier: 'Pro' },
  buddy:       { icon: Sparkles,      label: 'Study Buddy',         desc: 'A voice study partner you set up to match how you learn. More study group than tutor.', tier: 'Max' },
};

export default function UpgradeModal({ feature, onClose }) {
  const { tier: currentTier } = useSubscription();
  const [showPricing, setShowPricing] = useState(false);
  const meta = FEATURE_META[feature] || { icon: Sparkles, label: 'Premium Feature', desc: 'Upgrade to unlock this feature.', tier: 'Pro' };
  const Icon = meta.icon;

  if (showPricing) {
    return (
      <PricingModal
        isOpen={true}
        onClose={() => { setShowPricing(false); onClose(); }}
        highlightTier={meta.tier.toLowerCase()}
        currentTier={currentTier}
      />
    );
  }

  return (
    <div className="overlay fade" onClick={onClose}>
      <div
        className="dialog pop max-w-sm p-8 text-center"
        onClick={e => e.stopPropagation()}
      >
        <button onClick={onClose} aria-label="Close" className="btn btn-soft btn-icon absolute right-4 top-4">
          <X className="h-4 w-4" />
        </button>

        <span className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-tile text-sky-700">
          <Icon className="h-6 w-6" />
        </span>
        <span className="chip mb-3">{meta.tier} feature</span>
        <h2 className="font-wide text-[22px]">{meta.label}</h2>
        <p className="mb-6 mt-2 text-sm text-gray-500">{meta.desc}</p>

        <button onClick={() => setShowPricing(true)} className="btn btn-primary btn-lg mb-1 w-full">
          View plans
        </button>
        <button onClick={onClose} className="btn btn-lg w-full text-gray-500">
          Maybe later
        </button>
      </div>
    </div>
  );
}
