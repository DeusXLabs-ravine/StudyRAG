import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { PageHeader, EmptyBlock, Spinner, Progress } from '../components/ui/kit';
import { listAssignments, startAttempt, submitAttempt } from '../services/schoolService';

// Student view: practice set by the teacher. Questions come from approved banks,
// answers are graded on the server, and an interrupted attempt resumes.
export default function Assignments() {
  const [banks, setBanks] = useState(null);
  const [attempt, setAttempt] = useState(null); // { attemptId, questions, resumed }
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const startedAt = useRef(0);

  useEffect(() => {
    listAssignments().then(setBanks).catch((e) => { toast.error(e.message); setBanks([]); });
  }, []);

  // Autosave answers locally so a power or network drop does not lose work.
  const storeKey = attempt ? `studyrag_attempt_${attempt.attemptId}` : null;
  useEffect(() => {
    if (storeKey) { try { localStorage.setItem(storeKey, JSON.stringify(answers)); } catch { /* storage full */ } }
  }, [answers, storeKey]);

  const start = async (bankId) => {
    setBusy(true);
    try {
      const a = await startAttempt(bankId);
      let saved = {};
      try { saved = JSON.parse(localStorage.getItem(`studyrag_attempt_${a.attemptId}`) || '{}'); } catch { /* ignore */ }
      setAnswers(saved);
      setAttempt(a);
      setResult(null);
      startedAt.current = Date.now();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };

  const submit = async () => {
    setBusy(true);
    try {
      const secs = Math.round((Date.now() - startedAt.current) / 1000);
      const r = await submitAttempt(attempt.attemptId, answers, secs);
      try { localStorage.removeItem(`studyrag_attempt_${attempt.attemptId}`); } catch { /* ignore */ }
      setResult(r);
      setAttempt(null);
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };

  if (result) {
    return (
      <div className="p-5 sm:p-8">
        <PageHeader title={`You scored ${result.score}%`} sub={`${result.correct} of ${result.total} correct`} />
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
        <button className="btn btn-primary mt-6" onClick={() => setResult(null)}>Back to assignments</button>
      </div>
    );
  }

  if (attempt) {
    const total = attempt.questions.length;
    const done = attempt.questions.filter((q) => answers[q.id] !== undefined && answers[q.id] !== '').length;
    return (
      <div className="p-5 sm:p-8">
        <PageHeader title="Assignment" sub={attempt.resumed ? 'Resumed where you left off.' : `${total} questions`} />
        <Progress value={(done / total) * 100} className="mt-4" />
        <ol className="mt-6 flex flex-col gap-5">
          {attempt.questions.map((q, i) => (
            <li key={q.id} className="rounded-2xl border border-gray-200 p-4">
              <div className="text-[14px] font-semibold">{i + 1}. {q.question}</div>
              {q.options ? (
                <div className="mt-3 flex flex-col gap-2">
                  {q.options.map((o) => (
                    <label key={o} className="flex cursor-pointer items-center gap-2 text-[14px]">
                      <input type="radio" name={q.id} checked={answers[q.id] === o} onChange={() => setAnswers({ ...answers, [q.id]: o })} />
                      {o}
                    </label>
                  ))}
                </div>
              ) : (
                <input className="field mt-3" value={answers[q.id] || ''} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} placeholder="Your answer" />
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
                  {b.subject && <div className="text-[13px] text-gray-500">{b.subject}</div>}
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
