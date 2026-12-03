import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { House, Library, MessageCircle, FlaskConical, ChartNoAxesColumn, Settings, Gem, LogOut } from 'lucide-react';
import BrandMark from '../ui/BrandMark';
import SageMark from '../ui/SageMark';
import useAuthStore from '../../store/authStore';
import { useSubscription } from '../../hooks/useSubscription';

const MotionSpan = motion.span;
const MotionDiv = motion.div;

// `match` lists the path prefixes that light each destination up.
const ITEMS = [
  { to: '/study', label: 'Study', icon: House, match: ['/study', '/quiz', '/flashcards', '/exam'] },
  { to: '/library', label: 'Library', icon: Library, match: ['/library', '/document'] },
  { to: '/chat', label: 'Chat', icon: MessageCircle, match: ['/chat'] },
  { to: '/simulations', label: 'Lab', icon: FlaskConical, match: ['/simulations'] },
  { to: '/me', label: 'Progress', icon: ChartNoAxesColumn, match: ['/me'] },
];

const SPRING = { type: 'spring', duration: 0.38, bounce: 0.14 };

function initials(name) {
  return (name || '?').split(/[\s@]+/).filter(Boolean).map((w) => w[0]).join('').toUpperCase().slice(0, 2);
}

export default function Rail() {
  const { pathname } = useLocation();
  // Remember which path the menu was opened on, so navigating closes it.
  const [openAt, setOpenAt] = useState(null);
  const open = openAt === pathname;
  const rootRef = useRef(null);
  const { profile, user, signOut } = useAuthStore();
  const { planLabel } = useSubscription();
  const name = profile?.displayName || user?.email || '';
  const buddyOn = pathname.startsWith('/buddy');
  const settingsOn = pathname.startsWith('/settings');
  const plan = planLabel.charAt(0) + planLabel.slice(1).toLowerCase();

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!rootRef.current?.contains(e.target)) setOpenAt(null); };
    const onKey = (e) => { if (e.key === 'Escape') setOpenAt(null); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <nav
      ref={rootRef}
      aria-label="Main"
      className="fixed inset-x-2 bottom-2 z-50 flex h-16 items-center justify-around gap-1 rounded-[20px] bg-ink px-2 md:sticky md:inset-x-auto md:bottom-auto md:top-3 md:h-[calc(100dvh-24px)] md:w-16 md:flex-none md:flex-col md:justify-start md:self-start md:px-0 md:pb-3 md:pt-3.5"
    >
      <Link to="/study" title="StudyRAG" aria-label="StudyRAG" className="mb-3.5 hidden h-9 w-9 items-center justify-center text-white transition-[scale] duration-150 hover:text-white active:scale-95 md:flex">
        <BrandMark className="h-[30px] w-[30px]" />
      </Link>

      {ITEMS.map((item) => {
        const { to, label, match } = item;
        const Icon = item.icon;
        const on = match.some((m) => pathname.startsWith(m));
        return (
          <Link
            key={to}
            to={to}
            title={label}
            aria-current={on ? 'page' : undefined}
            className={`relative flex w-[50px] flex-col items-center gap-1 rounded-xl pb-1.5 pt-2 transition-colors duration-200 ${on ? 'text-ink' : 'text-[#8C96A8] hover:text-white'}`}
          >
            {on && <MotionSpan layoutId="rail-pill" transition={SPRING} className="absolute inset-0 -z-10 rounded-xl bg-white" />}
            <Icon className="relative h-[17px] w-[17px]" strokeWidth={2} />
            <span className="relative text-[10px] font-semibold leading-tight">{label}</span>
          </Link>
        );
      })}

      <div className="hidden flex-1 md:block" />

      <Link
        to="/buddy"
        title="Study Buddy, your voice partner"
        aria-label="Study Buddy"
        className={`flex h-10 w-10 flex-none items-center justify-center rounded-full shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14)] transition-colors md:mb-2 ${buddyOn ? 'bg-white text-ink' : 'bg-[#1B2333] text-white hover:bg-[#252F45] hover:text-white'}`}
      >
        <SageMark size={20} />
      </Link>

      <button
        type="button"
        title="Account"
        aria-label="Account menu"
        aria-expanded={open}
        onClick={() => setOpenAt(open ? null : pathname)}
        className={`flex h-[34px] w-[34px] flex-none items-center justify-center overflow-hidden rounded-full bg-sky-100 text-xs font-bold text-sky-700 ${settingsOn ? 'shadow-[0_0_0_2px_#0B1220,0_0_0_4px_#FFFFFF]' : ''}`}
      >
        {profile?.avatarUrl
          ? <img src={profile.avatarUrl} alt="" className="h-full w-full object-cover" />
          : initials(name)}
      </button>

      <AnimatePresence>
        {open && (
          <MotionDiv
            initial={{ opacity: 0, transform: 'scale(0.96)' }}
            animate={{ opacity: 1, transform: 'scale(1)' }}
            exit={{ opacity: 0, transform: 'scale(0.98)', transition: { duration: 0.1 } }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            className="absolute bottom-[74px] right-0 z-50 flex w-[220px] origin-bottom-right flex-col rounded-[14px] bg-white p-1.5 text-ink shadow-[0_12px_32px_rgba(11,18,32,0.16),0_0_0_1px_#E6EAF0] md:bottom-2 md:left-[74px] md:right-auto md:origin-bottom-left"
          >
            <div className="mb-1 border-b border-gray-100 px-2.5 pb-2.5 pt-2">
              <div className="truncate text-[13px] font-semibold">{profile?.displayName || 'Your account'}</div>
              <div className="truncate text-xs text-gray-500">{[user?.email, plan].filter(Boolean).join(' · ')}</div>
            </div>
            <Link to="/settings" className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] hover:bg-gray-50">
              <Settings className="h-3.5 w-3.5 text-gray-500" />Settings
            </Link>
            <Link to="/pricing" className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] hover:bg-gray-50">
              <Gem className="h-3.5 w-3.5 text-gray-500" />Plan &amp; billing
            </Link>
            <button
              type="button"
              onClick={() => { setOpenAt(null); signOut(); }}
              className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-danger hover:bg-red-50"
            >
              <LogOut className="h-3.5 w-3.5" />Sign out
            </button>
          </MotionDiv>
        )}
      </AnimatePresence>
    </nav>
  );
}
