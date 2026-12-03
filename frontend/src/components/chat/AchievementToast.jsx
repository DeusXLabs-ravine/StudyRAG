import { AnimatePresence, motion } from 'framer-motion';
import { Trophy } from 'lucide-react';
import useGameStore from '../../store/gameStore';

const TIER_LABELS = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond'];

export default function AchievementToast() {
  const achievementToast = useGameStore(s => s.achievementToast);

  return (
    <AnimatePresence>
      {achievementToast && (
        <motion.div
          initial={{ opacity: 0, y: -16, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -16, scale: 0.97 }}
          transition={{ duration: 0.28, ease: [0.23, 1, 0.32, 1] }}
          className="pointer-events-none fixed right-6 top-6 z-50"
        >
          <div className="flex min-w-[260px] items-center gap-3 rounded-2xl bg-ink px-4 py-3.5 text-white shadow-[0_16px_40px_rgba(11,18,32,0.18)]">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-white/10">
              <Trophy className="h-6 w-6" />
            </div>
            <div>
              <p className="text-[11px] font-semibold text-[#A9B3C4]">
                Achievement unlocked
              </p>
              <p className="font-wide text-[17px] leading-tight">
                {achievementToast.label || achievementToast.key}
              </p>
              <p className="text-xs text-[#A9B3C4]">
                {TIER_LABELS[(achievementToast.tier || 1) - 1]} tier
              </p>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
