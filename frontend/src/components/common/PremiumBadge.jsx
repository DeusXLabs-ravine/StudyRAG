/**
 * Plan marker for gated features.
 *   `chip`  small label beside a feature name
 *   `lock`  the same label, placed over cards
 *   `cta`   upgrade button
 */
export default function PremiumBadge({ variant = 'chip', tier = 'pro', label, onClick, className = '' }) {
  const text = label ?? (tier === 'max' ? 'Max' : 'Pro');

  if (variant === 'cta') {
    return (
      <button type="button" onClick={onClick} className={`btn btn-primary ${className}`}>
        {text || 'Unlock with Pro'}
      </button>
    );
  }

  return (
    <span className={`inline-flex items-center rounded-full bg-sky-100 px-1.5 py-px text-[10px] font-bold leading-4 text-sky-700 ${className}`}>
      {text}
    </span>
  );
}
