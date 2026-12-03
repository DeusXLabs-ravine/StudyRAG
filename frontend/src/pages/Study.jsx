import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Plus, Search, Play, Layers, ClipboardCheck, GraduationCap, Headphones, FlaskConical,
} from 'lucide-react';
import useAuthStore from '../store/authStore';
import useDocumentStore from '../store/documentStore';
import * as analyticsService from '../services/analyticsService';
import { useSubscription } from '../hooks/useSubscription';
import { Skeleton } from '../components/feedback/Skeleton';
import { Progress, EmptyBlock } from '../components/ui/kit';
import SageMark from '../components/ui/SageMark';
import { docTitle, docMeta, docDate } from '../utils/docDisplay';

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Morning';
  if (h < 17) return 'Afternoon';
  return 'Evening';
}

const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Monday-to-Sunday of the current week, with seconds studied from the 14-day trend.
function currentWeek(trend = []) {
  const bySecs = Object.fromEntries(trend.map((t) => [String(t.date).slice(0, 10), t.seconds]));
  const now = new Date();
  const today = (now.getDay() + 6) % 7;
  return ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((label, i) => {
    const d = new Date(now);
    d.setDate(now.getDate() - today + i);
    return { label, seconds: bySecs[isoDay(d)] || 0, isToday: i === today, past: i <= today };
  });
}

function PracticeTile(props) {
  const { to, label, sub, pro } = props;
  const Icon = props.icon;
  return (
    <Link to={to} className="flex flex-col gap-0.5 rounded-[14px] bg-tile px-3.5 py-3 text-ink transition-colors hover:bg-[#EAF3FA] hover:text-ink active:scale-[0.98]">
      <span className="flex items-center gap-[7px] text-[13px] font-semibold">
        <Icon className="h-3.5 w-3.5 flex-none text-gray-500" />
        {label}
        {pro && <span className="ml-auto text-[10px] font-bold text-sky-700">PRO</span>}
      </span>
      <span className="pl-[21px] text-xs text-gray-500">{sub}</span>
    </Link>
  );
}

export default function Study() {
  const navigate = useNavigate();
  const { profile } = useAuthStore();
  const { documents, fetchDocuments } = useDocumentStore();
  const { isPro, canUseSimulations, canTeach } = useSubscription();
  const [overview, setOverview] = useState(null);

  const name = profile?.displayName?.split(' ')[0] || 'there';

  useEffect(() => {
    fetchDocuments();
    analyticsService.getOverview().then((o) => setOverview(o || {})).catch(() => setOverview({}));
  }, [fetchDocuments]);

  const loading = overview === null;
  const streak = overview?.streak?.currentStreak || 0;
  const level = overview?.performance?.level || 1;
  const xp = overview?.performance?.totalXp || 0;
  // Same level curve the Progress page uses: level N needs N x 100 XP.
  const xpInLevel = Math.max(0, xp - (level - 1) * 100);
  const xpNeeded = level * 100;
  const due = overview?.flashcardStats?.dueToday || 0;
  const week = currentWeek(overview?.timeTrend);
  const peak = Math.max(...week.map((d) => d.seconds), 1);
  const hours = (week.reduce((a, d) => a + d.seconds, 0) / 3600).toFixed(1);

  const ready = documents.filter((d) => d.status === 'ready');
  const mastery = Object.fromEntries((overview?.docMastery || []).map((d) => [d.id, d]));
  // Prefer a document already started but not finished.
  const lastDoc = ready.find((d) => mastery[d.id]?.completion > 0 && mastery[d.id]?.completion < 100) || ready[0];
  const lastStats = lastDoc ? mastery[lastDoc.id] : null;

  const summary = ready.length === 0
    ? 'Add your first document to get started.'
    : `${ready.length} document${ready.length === 1 ? '' : 's'} in your library${due ? ` and ${due} flashcard${due === 1 ? '' : 's'} due for review today` : ''}.`;

  return (
    <div className="page">
      <header className="flex flex-wrap items-center gap-2">
        <nav className="flex flex-wrap gap-1" aria-label="Study sections">
          <span className="rounded-full bg-ink px-3.5 py-[7px] text-[13px] font-medium text-white">Overview</span>
          {[['/library', 'Library'], ['/quiz', 'Practice']].map(([to, label]) => (
            <Link key={to} to={to} className="rounded-full bg-gray-100 px-3.5 py-[7px] text-[13px] font-medium text-ink transition-colors hover:bg-gray-200 hover:text-ink">{label}</Link>
          ))}
        </nav>
        <div className="flex-1" />
        <button
          type="button"
          onClick={() => navigate('/library')}
          className="flex h-[34px] min-w-[220px] items-center gap-2 rounded-full bg-gray-100 px-3 text-[13px] text-gray-400 hover:bg-gray-200"
        >
          <Search className="h-3.5 w-3.5" />Search your library
        </button>
      </header>

      <section className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,360px),1fr))] items-stretch gap-5">
        <div className="flex flex-col justify-between gap-5">
          <div className="rise flex flex-col gap-3 pt-1">
            <h1 className="title-xl">{greeting()},<br />{name}.</h1>
            <p className="max-w-xs text-sm text-gray-500">{summary}</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <Link to="/library/new" className="btn btn-primary"><Plus className="h-3.5 w-3.5" />New document</Link>
              {due > 0 && <Link to="/flashcards" className="btn btn-soft">Review {due} card{due === 1 ? '' : 's'}</Link>}
            </div>
          </div>

          <div className="stagger grid grid-cols-3 gap-2">
            <div className="card-tile flex min-h-[112px] flex-col gap-2.5 px-3.5 py-3">
              <span className="text-xs font-semibold">Streak</span>
              <div className="mt-auto">
                <div className="numeral">{streak}<span className="text-xs font-bold tracking-normal text-gray-400"> day{streak === 1 ? '' : 's'}</span></div>
                <div className="mt-2 flex gap-[3px]">
                  {week.map((d, i) => (
                    <span key={i} className={`h-1.5 flex-1 rounded-sm ${d.past && d.seconds ? 'bg-sky-500' : 'bg-[#DDE3EA]'}`} />
                  ))}
                </div>
              </div>
            </div>
            <div className="card-tile flex min-h-[112px] flex-col px-3.5 py-3">
              <span className="text-xs font-semibold">Level {level}</span>
              <span className="mt-0.5 text-xs text-gray-500">{Math.max(0, xpNeeded - xpInLevel)} to level {level + 1}</span>
              <div className="mt-auto pt-2.5">
                <div className="numeral">{xp.toLocaleString()}<span className="text-xs font-bold tracking-normal text-gray-400"> XP</span></div>
                <Progress value={(xpInLevel / xpNeeded) * 100} className="mt-2.5" />
              </div>
            </div>
            <Link to="/flashcards" className="card-tile flex min-h-[112px] flex-col gap-0.5 px-3.5 py-3 text-ink transition-colors hover:bg-[#EAF3FA] hover:text-ink active:scale-[0.98]">
              <span className="text-xs font-semibold">Due today</span>
              <span className="text-xs text-gray-500">Flashcards</span>
              <div className="mt-auto flex items-end justify-between">
                <div className="numeral">{due}</div>
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white shadow-[0_1px_2px_rgba(11,18,32,0.08)]">
                  <Play className="ml-0.5 h-[11px] w-[11px]" />
                </span>
              </div>
            </Link>
          </div>
        </div>

        <div className="rise flex min-h-[300px] flex-col gap-2.5 rounded-[18px] bg-[#EEF3F8] p-3" style={{ animationDelay: '60ms' }}>
          <div className="flex items-end justify-between gap-3 rounded-xl bg-white px-3.5 py-3">
            <div>
              <div className="text-[11px] text-gray-500">Study time this week</div>
              <div className="numeral mt-1.5 !text-xl">{hours}<span className="text-[11px]"> hrs</span></div>
            </div>
            <div className="flex h-11 items-end gap-[5px]">
              {week.map((d, i) => (
                <div key={i} className="flex flex-col items-center gap-[3px]">
                  <div
                    title={`${Math.round(d.seconds / 60)} min`}
                    className={`col-grow w-3 rounded-[3px] ${d.isToday ? 'bg-sky-500' : d.seconds ? 'bg-[#CFE3F1]' : 'bg-[#EEF1F5]'}`}
                    style={{ height: Math.max(4, Math.round((d.seconds / peak) * 30)), animationDelay: `${i * 35}ms` }}
                  />
                  <span className="text-[9px] font-semibold text-gray-400">{d.label}</span>
                </div>
              ))}
            </div>
          </div>

          {loading ? (
            <Skeleton className="flex-1 !rounded-xl !bg-white" />
          ) : lastDoc ? (
            <Link to={`/document/${lastDoc.id}`} className="flex flex-1 flex-col overflow-hidden rounded-xl bg-white text-ink transition-shadow hover:text-ink hover:shadow-[0_0_0_1px_#BAE6FD]">
              <div className="flex flex-1 flex-col gap-2 border-b border-gray-100 px-[18px] py-4">
                <div className="text-[11px] text-gray-400">{docMeta(lastDoc)}</div>
                <div className="line-clamp-2 text-[15px] font-bold">{docTitle(lastDoc)}</div>
                <p className="max-w-[520px] text-[13px] leading-relaxed text-gray-700">
                  {lastStats?.completion
                    ? `${lastStats.completedModules} of ${lastStats.totalModules} modules done${lastStats.avgScore ? `, quiz average ${lastStats.avgScore}%` : ''}. Pick up at the next one.`
                    : 'Not started yet. Open it to read the first module, chat with it, or have Sage teach it to you.'}
                </p>
              </div>
              <div className="flex items-center gap-3 py-3 pl-[18px] pr-3.5">
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-semibold text-sky-700">{lastStats?.completion ? 'Continue where you left off' : 'Ready when you are'}</div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <Progress value={lastStats?.completion || 0} className="max-w-[220px] flex-1" />
                    <span className="whitespace-nowrap text-xs text-gray-500">
                      {lastStats?.totalModules ? `Module ${Math.min(lastStats.completedModules + 1, lastStats.totalModules)} of ${lastStats.totalModules}` : `${lastDoc.moduleCount || 0} modules`}
                    </span>
                  </div>
                </div>
                <span className="btn btn-ink !h-[34px] flex-none">{lastStats?.completion ? 'Resume' : 'Open'}</span>
              </div>
            </Link>
          ) : (
            <Link to="/library/new" className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 bg-white px-6 text-center text-ink hover:border-sky-300 hover:text-ink">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-600 text-white"><Plus className="h-4 w-4" /></span>
              <span className="text-[15px] font-bold">Add your first document</span>
              <span className="max-w-xs text-[13px] text-gray-500">Upload a PDF, paste a link, or drop in notes. It becomes lessons, quizzes and cited chat.</span>
            </Link>
          )}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="title-section">Recent documents</h2>
          <Link to="/library" className="text-[13px] font-semibold text-sky-600 hover:text-sky-700">View library</Link>
        </div>
        {ready.length === 0 ? (
          <EmptyBlock title="Nothing here yet" body="Documents you add show up here with your progress." />
        ) : (
          <div className="stagger grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-2">
            {ready.slice(0, 4).map((doc) => {
              const pct = mastery[doc.id]?.completion || 0;
              return (
                <Link key={doc.id} to={`/document/${doc.id}`} className="card-link flex flex-col gap-2.5 p-3.5">
                  <div className="flex items-center justify-between text-[11px] text-gray-400">
                    <span>{docMeta(doc)}</span><span>{docDate(doc)}</span>
                  </div>
                  <div className="line-clamp-2 min-h-[36px] text-sm font-semibold leading-snug">{docTitle(doc)}</div>
                  <div className="flex items-center gap-2">
                    <Progress value={pct} className="flex-1" />
                    <span className="text-xs font-semibold tabular-nums">{pct}%</span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <span className="chip">{doc.moduleCount || 0} modules</span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="title-section">Practice</h2>
        <div className="stagger grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2">
          <PracticeTile to="/flashcards" icon={Layers} label="Flashcards" sub={due ? `${due} due today` : 'Spaced repetition'} />
          <PracticeTile to="/quiz" icon={ClipboardCheck} label="Quiz" sub="Adaptive questions" />
          <PracticeTile to="/exam" icon={GraduationCap} label="Exam" sub="Timed simulation" />
          <PracticeTile to={lastDoc ? `/document/${lastDoc.id}?action=podcast` : '/library'} icon={Headphones} label="Podcast" sub="Audio digest" />
          <PracticeTile to="/chat?mode=teach" icon={SageMark} label="Talk to Sage" sub="Live voice tutor" pro={!canTeach && !isPro} />
          <PracticeTile to="/simulations" icon={FlaskConical} label="Physics Lab" sub="Simulations" pro={!canUseSimulations} />
        </div>
      </section>
    </div>
  );
}
