import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { PageHeader, EmptyBlock, Spinner, Progress } from '../components/ui/kit';
import { listAssignments, startAttempt, submitAttempt, saveAttempt, startRemediation } from '../services/schoolService';

const SAVE_DELAY_MS = 3000;

function fmt(secs) {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

// Student view: practice set by the teacher. Questions come from approved banks,
// answers are saved on the server as you go, time left comes from the server
// clock, and grading happens on the server.
export default function Assignments() {
  const [banks, setBanks] = useState(null);
  const [attempt, setAttempt] = useState(null); // { attemptId, questions, kind, deadlineAt, ... }
  const [bankId, setBankId] = useState(null);
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [saveState, setSaveState] = useState('idle'); // idle | saving | saved | offline
  const [remaining, setRemaining] = useState(null);
  const startedAt = useRef(0);
  const dirty = useRef({});
  const answersRef = useRef({});
  answersRef.current = answers;

  useEffect(() => {
    listAssignments().then(setBanks).catch((e) => { toast.error(e.message); setBanks([]); });
  }, []);

  const storeKey = attempt ? `studyrag_attempt_${attempt.attemptId}` : null;

  // Local copy first (survives a dead connection), then the server.
  useEffect(() => {
    if (storeKey) { try { localStorage.setItem(storeKey, JSON.stringify(answers)); } catch { /* storage full */ } }
  }, [answers, storeKey]);

  const flush = useCallback(async () => {
    if (!attempt) return;
    const pending = dirty.current;
    if (Object.keys(pending).length === 0) return;
    dirty.current = {};
    setSaveState('saving');
    try {
      const r = await saveAttempt(attempt.attemptId, pending);
      if (r.remainingSeconds !== null && r.remainingSeconds !== undefined) setRemaining(r.remainingSeconds);
      setSaveState('saved');
    } catch (e) {
      dirty.current = { ...pending, ...dirty.current }; // keep for retry
      setSaveState('offline');
      if (e.response?.status === 409) toast.error(e.message);
    }
  }, [attempt]);

  // Debounced autosave plus a retry while offline.
  useEffect(() => {
    if (!attempt) return undefined;
    const t = setInterval(() => { flush(); }, SAVE_DELAY_MS);
    return () => clearInterval(t);
  }, [attempt, flush]);

  const setAnswer = (id, value) => {
    dirty.current[id] = value;
    setAnswers((a) => ({ ...a, [id]: value }));
  };

  const begin = (a, id) => {
    let local = {};
    try { local = JSON.parse(localStorage.getItem(`studyrag_attempt_${a.attemptId}`) || '{}'); } catch { /* ignore */ }
    // Server copy wins where both have an answer; local-only answers are re-sent.
    const merged = { ...local, ...(a.answers || {}) };
    for (const [k, v] of Object.entries(local)) if (!(a.answers || {})[k]) dirty.current[k] = v;
    setAnswers(merged);
    setAttempt(a);
    setBankId(id);
    setResult(null);
    setSaveState('idle');
    setRemaining(a.remainingSeconds ?? null);
    startedAt.current = Date.now();
  };

  const start = async (id, remediate = false) => {
    setBusy(true);
    try { begin(await (remediate ? startRemediation(id) : startAttempt(id)), id); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };

  const submit = useCallback(async () => {
    if (!attempt) return;
    setBusy(true);
    try {
      const secs = Math.round((Date.now() - startedAt.current) / 1000);
      const r = await submitAttempt(attempt.attemptId, answersRef.current, secs);
      try { localStorage.removeItem(`studyrag_attempt_${attempt.attemptId}`); } catch { /* ignore */ }
      dirty.current = {};
      setResult(r);
      setAttempt(null);
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  }, [attempt]);

  // Countdown ticks locally between server syncs; each save response re-syncs it.
  useEffect(() => {
    if (!attempt || remaining === null) return undefined;
    if (remaining <= 0) { submit(); return undefined; }
    const t = setTimeout(() => setRemaining((r) => (r === null ? r : r - 1)), 1000);
    return () => clearTimeout(t);
  }, [attempt, remaining, submit]);

  if (result) {
    return (
      <div className="p-5 sm:p-8">
        <PageHeader title={`You scored ${result.score}%`} sub={`${result.correct} of ${result.total} correct${result.late ? ' · submitted after time' : ''}`} />
        <ul className="mt-6 flex flex-col gap-3">
          {result.results.map((r) => (
            <li key={r.questionId} className={`rounded-2xl border p-4 ${r.isCorrect ? 'border-emerald-200 bg-emerald-50' : 'border-rose-200 bg-rose-50'}`}>
              <div className="text-[14px] font-semibold">{r.question}</div>
              <div className="mt-1 text-[13px] text-gray-600">Your answer: {r.userAnswer ?? 'no answer'}</div>
              {!r.isCorrect && <div className="text-[13px] text-gray-800">Correct answer: {r.correctAnswer}</div>}
              {r.explanation && <div className="mt-1 text-[13px] text-gray-600">{r.explanation}</div>}
            </li>
          ))}
        </ul>
        <div className="mt-6 flex flex-wrap gap-2">
          {result.score < 100 && bankId && (
            <button className="btn btn-primary" disabled={busy} onClick={() => start(bankId, true)}>Practise my mistakes</button>
          )}
          <button className="btn btn-outline" onClick={() => setResult(null)}>Back to assignments</button>
        </div>
      </div>
    );
  }

  if (attempt) {
    const total = attempt.questions.length;
    const done = attempt.questions.filter((q) => answers[q.id] !== undefined && answers[q.id] !== '').length;
    const low = remaining !== null && remaining <= 60;
    return (
      <div className="p-5 sm:p-8">
        <PageHeader title={attempt.kind === 'remediation' ? 'Practise my mistakes' : 'Assignment'} sub={attempt.resumed ? 'Resumed where you left off.' : `${total} questions`}>
          <div className="flex items-center gap-3 text-[13px]">
            {remaining !== null && <span className={`font-semibold tabular-nums ${low ? 'text-rose-600' : 'text-ink'}`} aria-live="polite">Time left {fmt(Math.max(0, remaining))}</span>}
            <span className="text-gray-500">{saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'Saved' : saveState === 'offline' ? 'Offline, will retry' : ''}</span>
          </div>
        </PageHeader>
        <Progress value={(done / total) * 100} className="mt-4" />
        <ol className="mt-6 flex flex-col gap-5">
          {attempt.questions.map((q, i) => (
            <li key={q.id} className="rounded-2xl border border-gray-200 p-4">
              <div className="text-[14px] font-semibold">{i + 1}. {q.question}</div>
              {q.options ? (
                <div className="mt-3 flex flex-col gap-2">
                  {q.options.map((o) => (
                    <label key={o} className="flex cursor-pointer items-center gap-2 text-[14px]">
                      <input type="radio" name={q.id} checked={answers[q.id] === o} onChange={() => setAnswer(q.id, o)} />
                      {o}
                    </label>
                  ))}
                </div>
              ) : (
                <input className="field mt-3" value={answers[q.id] || ''} onChange={(e) => setAnswer(q.id, e.target.value)} placeholder="Your answer" />
              )}
            </li>
          ))}
        </ol>
        <button className="btn btn-primary btn-lg mt-6 gap-2" disabled={busy} onClick={submit}>
          {busy && <Spinner className="h-4 w-4 !border-white/30 !border-t-white" />} Submit ({done}/{total} answered)
        </button>
      </div>
    );
  }

  return (
    <div className="p-5 sm:p-8">
      <PageHeader title="Assignments" sub="Practice set by your teacher." />
      <div className="mt-6">
        {banks === null ? <Spinner className="h-5 w-5" /> : banks.length === 0 ? (
          <EmptyBlock title="Nothing assigned yet" body="Your teacher has not assigned any practice. Check back soon." />
        ) : (
          <ul className="flex flex-col gap-3">
            {banks.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 rounded-2xl border border-gray-200 p-4">
                <div>
                  <div className="text-[15px] font-semibold">{b.title}</div>
                  <div className="text-[13px] text-gray-500">{[b.subject, b.timeLimitMinutes ? `${b.timeLimitMinutes} min` : 'Untimed'].filter(Boolean).join(' · ')}</div>
                </div>
                <button className="btn btn-primary" disabled={busy} onClick={() => start(b.id)}>Start</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
