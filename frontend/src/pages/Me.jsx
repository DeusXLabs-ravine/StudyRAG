import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Settings, Gem, UserRound, LogOut, ArrowRight, ChevronRight } from 'lucide-react';
import useAuthStore from '../store/authStore';
import useSettingsStore from '../store/settingsStore';
import { useSubscription } from '../hooks/useSubscription';
import * as analyticsService from '../services/analyticsService';
import PricingModal from '../components/paywall/PricingModal';
import { Segmented, Progress } from '../components/ui/kit';
import { Skeleton } from '../components/feedback/Skeleton';

const A11Y_LABELS = {
  dyslexia_mode: 'Dyslexia font', adhd_focus_mode: 'Focus mode', bionic_reading: 'Bionic reading',
  high_contrast: 'High contrast', large_text: 'Large text', reduced_motion: 'Reduce motion',
  voice_input: 'Voice input', reading_ruler: 'Reading ruler', text_spacing: 'Text spacing',
  focus_enhanced: 'Visible focus', dark_mode: 'Invert colours', desaturate: 'Low saturation',
};

const MODE_LABELS = { learn: 'Lessons', chat: 'Chat', quiz: 'Quizzes', exam: 'Exams', flashcard: 'Flashcards', flashcards: 'Flashcards', teach: 'Teach me', podcast: 'Podcasts' };

const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hoursLabel = (secs) => (secs >= 3600 ? `${(secs / 3600).toFixed(1)}h` : `${Math.round(secs / 60)}m`);

function lastDays(trend, count) {
  const bySecs = Object.fromEntries((trend || []).map((t) => [String(t.date).slice(0, 10), t.seconds]));
  return Array.from({ length: count }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (count - 1 - i));
    return { date: isoDay(d), seconds: bySecs[isoDay(d)] || 0 };
  });
}

export default function Me() {
  const navigate = useNavigate();
  const { profile, user, signOut } = useAuthStore();
  const { fetchSettings, settings } = useSettingsStore();
  const { tier, planLabel } = useSubscription();

  const [overview, setOverview] = useState(null);
  const [weakAreas, setWeakAreas] = useState([]);
  const [range, setRange] = useState(14);
  const [showPricing, setShowPricing] = useState(false);

  const name = profile?.displayName || user?.email?.split('@')[0] || 'You';
  const initials = name.split(' ').map((w) => w[0]).join('').toUpperCase().slice(0, 2);

  useEffect(() => {
    fetchSettings();
    analyticsService.getOverview().then((o) => setOverview(o || {})).catch(() => setOverview({}));
    analyticsService.getWeakAreas().then((w) => setWeakAreas(Array.isArray(w) ? w.slice(0, 8) : [])).catch(() => {});
  }, [fetchSettings]);

  const loading = overview === null;
  const streak = overview?.streak?.currentStreak || 0;
  const longest = overview?.streak?.longestStreak || 0;
  const xp = overview?.performance?.totalXp || 0;
  const level = overview?.performance?.level || 1;
  const sessions = overview?.performance?.totalSessions || 0;
  const docs = overview?.performance?.totalDocs || 0;
  const mastery = Math.round(overview?.mastery?.score || 0);

  const xpNeeded = level * 100;
  const xpInLevel = Math.max(0, xp - (level - 1) * 100);
  const xpPct = Math.min((xpInLevel / xpNeeded) * 100, 100);

  const days = lastDays(overview?.timeTrend, range);
  const peak = Math.max(...days.map((d) => d.seconds), 1);
  const hours = (days.reduce((a, d) => a + d.seconds, 0) / 3600).toFixed(1);

  const docMastery = (overview?.docMastery || []).slice(0, 6);
  const modes = [...(overview?.timeByMode || [])].sort((a, b) => b.seconds - a.seconds).slice(0, 4);
  const modeTotal = modes.reduce((a, m) => a + m.seconds, 0) || 1;

  const aids = Object.entries(A11Y_LABELS).filter(([k]) => settings[`a11y_${k}`] === 'true').map(([, label]) => label);
  const plan = planLabel.charAt(0) + planLabel.slice(1).toLowerCase();

  return (
    <div className="page !gap-5">
      <PricingModal isOpen={showPricing} onClose={() => setShowPricing(false)} currentTier={tier} />

      <header className="rise flex flex-wrap items-center gap-2">
        <h1 className="title-page">Progress</h1>
        <div className="flex-1" />
        <Segmented size="sm" value={range} onChange={setRange} options={[[7, '7 days'], [14, '14 days']]} />
        <Link to="/settings" className="btn btn-soft !h-[34px]"><Settings className="h-3.5 w-3.5" />Settings</Link>
      </header>

      <section className="stagger grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-2.5">
        <div className="flex flex-col gap-4 rounded-[18px] bg-sky-700 p-4 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-14 w-14 flex-none items-center justify-center rounded-full" style={{ background: `conic-gradient(#FFFFFF ${xpPct * 3.6}deg, rgba(255,255,255,0.22) 0)` }}>
              <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-full bg-sky-100 text-base font-bold text-sky-800">
                {profile?.avatarUrl ? <img src={profile.avatarUrl} alt="" className="h-full w-full object-cover" /> : initials}
              </div>
            </div>
            <div className="min-w-0">
              <div className="truncate text-base font-semibold">{name}</div>
              <div className="mt-0.5 text-xs text-sky-100">{plan} plan · Level {level}</div>
            </div>
          </div>
          <dl className="grid grid-cols-3 gap-2 border-t border-white/20 pt-3">
            {[['Mastery', `${mastery}%`], ['Sessions', sessions], ['Documents', docs]].map(([label, value]) => (
              <div key={label}>
                <dt className="text-[11px] text-sky-100">{label}</dt>
                <dd className="mt-0.5 text-lg font-bold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="card-tile flex flex-col gap-3 !rounded-[18px] p-4">
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-semibold">Study time</span>
            <span className="text-xs text-gray-500">Last {range} days</span>
          </div>
          <div className="numeral">{hours}<span className="text-xs font-bold tracking-normal text-gray-400"> hrs</span></div>
          <div className="mt-auto flex h-14 items-end gap-[3px]">
            {days.map((d, i) => (
              <span
                key={d.date}
                title={`${d.date}: ${Math.round(d.seconds / 60)} min`}
                className={`col-grow flex-1 rounded-[3px] ${i === days.length - 1 ? 'bg-sky-500' : d.seconds ? 'bg-[#BFDDF0]' : 'bg-[#E1E6EC]'}`}
                style={{ height: Math.max(3, Math.round((d.seconds / peak) * 56)), animationDelay: `${i * 20}ms` }}
              />
            ))}
          </div>
        </div>

        <div className="card-tile flex flex-col gap-3 !rounded-[18px] p-4">
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-semibold">Streak</span>
            <span className="text-xs text-gray-500">Longest {longest} day{longest === 1 ? '' : 's'}</span>
          </div>
          <div className="numeral">{streak}<span className="text-xs font-bold tracking-normal text-gray-400"> day{streak === 1 ? '' : 's'}</span></div>
          <div className="mt-auto flex flex-col gap-1.5">
            <div className="flex justify-between text-xs">
              <span className="font-semibold">Level {level}</span>
              <span className="tabular-nums text-gray-500">{xpInLevel} / {xpNeeded} XP</span>
            </div>
            <Progress value={xpPct} />
          </div>
        </div>
      </section>

      <section className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,340px),1fr))] items-start gap-2.5">
        <div className="card rise overflow-hidden !rounded-[18px]">
          <div className="flex items-center justify-between px-4 pb-2.5 pt-3.5">
            <span className="text-sm font-semibold">Documents</span>
            <Link to="/library" className="text-xs font-semibold text-sky-600">Library</Link>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_70px_70px] gap-2 border-b border-gray-100 px-4 py-1.5 text-[11px] text-gray-400">
            <span>Document</span><span>Modules</span><span className="text-right">Quiz avg</span>
          </div>
          {loading && <div className="p-4"><Skeleton className="h-4 w-full" /></div>}
          {!loading && docMastery.length === 0 && <p className="px-4 py-6 text-[13px] text-gray-500">Study a document and it shows up here.</p>}
          {docMastery.map((d) => (
            <Link key={d.id} to={`/document/${d.id}`} className="grid grid-cols-[minmax(0,1fr)_70px_70px] items-center gap-2 border-b border-gray-50 px-4 py-2.5 text-[13px] text-ink transition-colors last:border-0 hover:bg-gray-50 hover:text-ink">
              <span className="truncate font-medium">{(d.name || '').replace(/\.[a-z0-9]{2,5}$/i, '')}</span>
              <span className="tabular-nums text-gray-700">{d.completedModules} / {d.totalModules}</span>
              <span className="text-right font-semibold tabular-nums">{d.avgScore ? `${d.avgScore}%` : '–'}</span>
            </Link>
          ))}
        </div>

        <div className="stagger flex flex-col gap-2.5">
          <div className="card flex flex-col gap-2.5 !rounded-[18px] px-4 py-3.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">Weak areas</span>
              <span className="text-xs text-gray-500">From your quizzes</span>
            </div>
            {weakAreas.length ? (
              <div className="flex flex-wrap gap-1.5">
                {weakAreas.map((area, i) => {
                  const topic = area.topic || area;
                  return (
                    <button key={`${topic}-${i}`} type="button" onClick={() => navigate(`/library/new?topic=${encodeURIComponent(topic)}`)} className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-[5px] text-xs font-medium text-sky-800 transition-colors hover:bg-sky-100">
                      {topic}<ArrowRight className="h-3 w-3" />
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-[13px] text-gray-500">None yet. Take a quiz and the topics you miss collect here.</p>
            )}
          </div>

          <div className="card flex flex-col gap-2.5 !rounded-[18px] px-4 py-3.5">
            <span className="text-sm font-semibold">Where your time goes</span>
            {modes.length === 0 && <p className="text-[13px] text-gray-500">No study time recorded yet.</p>}
            {modes.map((m) => (
              <div key={m.mode} className="grid grid-cols-[minmax(0,1fr)_48px] items-center gap-x-2.5 gap-y-1">
                <span className="text-[13px] capitalize">{MODE_LABELS[m.mode] || m.mode}</span>
                <span className="text-right text-xs tabular-nums text-gray-500">{hoursLabel(m.seconds)}</span>
                <Progress value={(m.seconds / modeTotal) * 100} className="col-span-2" />
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="stagger grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-2.5">
        <button type="button" onClick={() => setShowPricing(true)} className="card-link flex flex-col items-start gap-1.5 !rounded-[18px] px-4 py-3.5 text-left">
          <span className="flex w-full justify-between text-xs text-gray-500">Subscription<ChevronRight className="h-3.5 w-3.5" /></span>
          <span className="text-base font-semibold">{plan} plan</span>
          <span className="text-xs text-gray-500">{tier === 'free' ? 'See what the paid plans unlock' : 'Manage or change your plan'}</span>
        </button>
        <Link to="/settings#a11y" className="card-link flex flex-col gap-1.5 !rounded-[18px] px-4 py-3.5">
          <span className="flex justify-between text-xs text-gray-500">Accessibility<ChevronRight className="h-3.5 w-3.5" /></span>
          <span className="text-base font-semibold">{aids.length ? `${aids.length} aid${aids.length === 1 ? '' : 's'} on` : 'No aids on'}</span>
          <span className="truncate text-xs text-gray-500">{aids.length ? aids.join(' · ') : 'Dyslexia font, reading ruler and more'}</span>
        </Link>
        <div className="card flex flex-col !rounded-[18px] p-1.5">
          <Link to="/settings" className="flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-[13px] text-ink hover:bg-gray-50 hover:text-ink">
            <UserRound className="h-3.5 w-3.5 text-gray-500" />Edit profile
          </Link>
          <Link to="/pricing" className="flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-[13px] text-ink hover:bg-gray-50 hover:text-ink">
            <Gem className="h-3.5 w-3.5 text-gray-500" />Compare plans
          </Link>
          <button type="button" onClick={() => signOut()} className="flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[13px] text-danger hover:bg-red-50">
            <LogOut className="h-3.5 w-3.5" />Sign out
          </button>
        </div>
      </section>
    </div>
  );
}
