import { AnimatePresence, motion } from 'framer-motion';
import { Zap } from 'lucide-react';
import useGameStore from '../../store/gameStore';

export default function XpPopup() {
  const xpToast = useGameStore(s => s.xpToast);

  return (
    <AnimatePresence>
      {xpToast && (
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.8 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -30, scale: 0.5 }}
          transition={{ duration: 0.28, ease: [0.23, 1, 0.32, 1] }}
          className="fixed bottom-24 right-8 z-50 pointer-events-none"
        >
          <div className="flex items-center gap-2 px-5 py-3 bg-gray-400 text-white rounded-2xl shadow-[0_16px_40px_rgba(11,18,32,0.14)] shadow-gray-500/30 font-semibold text-lg">
            <Zap className="h-5 w-5 fill-current" />
            +{xpToast.amount} XP
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
