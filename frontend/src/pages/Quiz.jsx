import { useState, useEffect } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown, X, Clock } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import * as quizService from '../services/quizService';
import useDocumentStore from '../store/documentStore';
import { Segmented, ToggleTrack, Spinner } from '../components/ui/kit';
import { docTitle } from '../utils/docDisplay';

const PROSE = 'max-w-none [&_p]:m-0 [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:bg-ink [&_pre]:p-4 [&_pre]:text-[13px] [&_pre]:text-gray-100 [&_code]:text-[0.92em] [&_table]:w-full [&_th]:border [&_th]:border-line [&_th]:px-3 [&_th]:py-2 [&_td]:border [&_td]:border-line [&_td]:px-3 [&_td]:py-2';

function Markdown({ children }) {
  return <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>{children || ''}</ReactMarkdown>;
}

const duration = (secs) => (secs >= 60 ? `${Math.floor(secs / 60)}m ${secs % 60}s` : `${secs}s`);

function Clockface({ since }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const secs = Math.max(0, Math.round((now - since) / 1000));
  return (
    <span className="flex items-center gap-1.5 tabular-nums">
      <Clock className="h-3.5 w-3.5" />
      {String(Math.floor(secs / 60)).padStart(2, '0')}:{String(secs % 60).padStart(2, '0')}
    </span>
  );
}

function ErrorNote({ message, onClose }) {
  if (!message) return null;
  return (
    <div role="alert" className="rise flex max-w-[1040px] items-start gap-3 rounded-xl bg-red-50 px-4 py-3 text-[13px] text-danger">
      <span className="flex-1">{message}</span>
      <button type="button" aria-label="Dismiss" onClick={onClose}><X className="h-4 w-4" /></button>
    </div>
  );
}

function Header() {
  return (
    <header className="flex items-center">
      <Link to="/study" className="flex h-8 items-center gap-1.5 rounded-full bg-gray-100 pl-2 pr-3 text-[13px] font-medium text-ink hover:text-ink">
        <ArrowLeft className="h-3.5 w-3.5" />Study
      </Link>
    </header>
  );
}

export default function Quiz() {
  const { documentId: routeDocumentId } = useParams();
  const { documents, fetchDocuments } = useDocumentStore();
  const [config, setConfig] = useState({ numQuestions: 10, difficulty: 'medium', documentId: routeDocumentId || null, adaptive: false });
  const [quiz, setQuiz] = useState(null);
  const [currentQ, setCurrentQ] = useState(0);
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState('config'); // config, quiz, result
  const [startTime, setStartTime] = useState(null);
  const [timeSpent, setTimeSpent] = useState(0);
  const [errorMsg, setErrorMsg] = useState(null);
  const [openRow, setOpenRow] = useState(null);

  useEffect(() => { fetchDocuments(); }, [fetchDocuments]);

  const readyDocs = (documents || []).filter((d) => d.status === 'ready');
  const chosenDoc = readyDocs.find((d) => d.id === config.documentId);
  const materialName = chosenDoc ? docTitle(chosenDoc) : 'All documents';

  const handleGenerate = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const data = await quizService.generateQuiz(config);
      setQuiz(data);
      setAnswers({});
      setCurrentQ(0);
      setStartTime(Date.now());
      setView('quiz');
    } catch (err) {
      setErrorMsg(err.message || 'Failed to generate quiz.');
    } finally {
      setLoading(false);
    }
  };

  const handleAnswer = (questionId, answer) => {
    setAnswers((prev) => ({ ...prev, [questionId]: answer }));
  };

  const handleSubmit = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const timeSpentSeconds = Math.round((Date.now() - startTime) / 1000);
      const answerArray = quiz.questions.map((q) => answers[q.id] || '');
      const data = await quizService.submitQuiz(quiz.id, answerArray, quiz.questions, timeSpentSeconds);
      setTimeSpent(timeSpentSeconds);
      setResult(data);
      setOpenRow(null);
      setView('result');
    } catch (err) {
      setErrorMsg(err.message || 'Failed to submit quiz.');
    } finally {
      setLoading(false);
    }
  };

  const handleRetry = () => {
    setQuiz(null);
    setResult(null);
    setAnswers({});
    setView('config');
  };

  if (view === 'quiz' && quiz) {
    const q = quiz.questions[currentQ];
    const total = quiz.questions.length;
    const isLast = currentQ === total - 1;
    const options = q.type === 'true_false'
      ? [['true', 'T', 'True'], ['false', 'F', 'False']]
      : (q.options || []).map((option) => [option.charAt(0), option.charAt(0), option.replace(/^[A-Z][).:]\s*/, '')]);

    return (
      <div className="page">
        <Header />
        <ErrorNote message={errorMsg} onClose={() => setErrorMsg(null)} />
        <section className="mx-auto flex w-full max-w-[720px] flex-col gap-[18px]">
          <div className="flex items-center justify-between gap-3 text-xs text-gray-500">
            <span className="truncate">{materialName} · Question {currentQ + 1} of {total}</span>
            <Clockface since={startTime} />
          </div>
          <div className="flex gap-[3px]" aria-hidden="true">
            {quiz.questions.map((item, i) => (
              <button
                key={item.id}
                type="button"
                tabIndex={-1}
                onClick={() => setCurrentQ(i)}
                className={`h-1 flex-1 rounded-sm transition-colors duration-300 ${i === currentQ ? 'bg-sky-300' : answers[item.id] ? 'bg-sky-500' : 'bg-track'}`}
              />
            ))}
          </div>

          <div key={q.id} className="rise flex flex-col gap-[18px]">
            <div className={`mt-2 text-[22px] font-semibold leading-snug tracking-[-0.01em] ${PROSE}`}>
              <Markdown>{q.question}</Markdown>
            </div>
            <div className="flex flex-col gap-1.5" role="radiogroup">
              {options.map(([value, badge, text]) => {
                const on = answers[q.id] === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => handleAnswer(q.id, value)}
                    className={`flex min-h-[48px] items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm transition-colors active:!scale-[0.99] ${on ? 'border-sky-500 bg-sky-50' : 'border-gray-200 bg-white hover:border-gray-300'}`}
                  >
                    <span className={`flex h-6 w-6 flex-none items-center justify-center rounded-[7px] text-xs font-bold transition-colors ${on ? 'bg-sky-500 text-white' : 'bg-gray-100 text-gray-700'}`}>{badge}</span>
                    <span className={PROSE}><Markdown>{text}</Markdown></span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between pt-1.5">
            <button type="button" onClick={() => setCurrentQ(Math.max(0, currentQ - 1))} disabled={currentQ === 0} className="btn btn-soft">Previous</button>
            {isLast ? (
              <button type="button" onClick={handleSubmit} disabled={Object.keys(answers).length < total || loading} className="btn btn-ink">
                {loading && <Spinner />}Finish
              </button>
            ) : (
              <button type="button" onClick={() => setCurrentQ(currentQ + 1)} className="btn btn-ink">Next</button>
            )}
          </div>
          {isLast && Object.keys(answers).length < total && (
            <p className="text-right text-xs text-gray-500">Answer all {total} questions to finish.</p>
          )}
        </section>
      </div>
    );
  }

  if (view === 'result' && result) {
    return (
      <div className="page">
        <Header />
        <section className="grid max-w-[1040px] grid-cols-[repeat(auto-fit,minmax(min(100%,320px),1fr))] items-start gap-5">
          <div className="stagger flex flex-col gap-3.5">
            <span className="text-[13px] text-gray-500">
              {materialName} · <span className="capitalize">{config.difficulty}</span> · {result.total} questions
            </span>
            <div className="font-display font-wide text-[64px] font-extrabold leading-[0.95] tracking-[-0.03em] tabular-nums">
              {result.correct}<span className="text-[#A9B3C4]">/{result.total}</span>
            </div>
            <div className="flex gap-4 text-[13px] text-gray-700">
              <span><b>{result.score}%</b> score</span>
              <span><b>{duration(timeSpent)}</b> time</span>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <button type="button" onClick={handleRetry} className="btn btn-primary">New quiz</button>
              <Link to="/flashcards" className="btn btn-soft">Open flashcards</Link>
            </div>
          </div>

          <div className="rise card overflow-hidden !rounded-[18px]">
            {result.results.map((r, i) => {
              const open = openRow === i;
              return (
                <div key={i} className="border-b border-gray-100 last:border-0">
                  <button type="button" aria-expanded={open} onClick={() => setOpenRow(open ? null : i)} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left text-[13px] hover:bg-gray-50 active:!scale-100">
                    <span className="w-5 tabular-nums text-gray-400">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate">{String(r.question || '').replace(/[#*`$_>]/g, '')}</span>
                    <span className={`text-xs font-semibold ${r.isCorrect ? 'text-sky-700' : 'text-danger'}`}>{r.isCorrect ? 'Correct' : 'Missed'}</span>
                    <ChevronDown className={`h-3.5 w-3.5 flex-none text-gray-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
                  </button>
                  {open && (
                    <div className="rise flex flex-col gap-2.5 bg-gray-50 py-3 pl-[46px] pr-3.5 text-[13px] leading-relaxed">
                      <div className={`font-medium ${PROSE}`}><Markdown>{r.question}</Markdown></div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
                        <span>You answered <b className="text-ink">{r.userAnswer || 'nothing'}</b></span>
                        {!r.isCorrect && <span>Correct answer <b className="text-ink">{r.correctAnswer}</b></span>}
                      </div>
                      {r.explanation && <div className={`text-gray-700 ${PROSE}`}><Markdown>{r.explanation}</Markdown></div>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="page">
      <Header />
      <ErrorNote message={errorMsg} onClose={() => setErrorMsg(null)} />
      <section className="grid max-w-[1040px] grid-cols-[repeat(auto-fit,minmax(min(100%,340px),1fr))] items-start gap-7">
        <div className="stagger flex flex-col gap-3.5 pt-1">
          <h1 className="title-xl">Practice<br />quiz.</h1>
          <p className="max-w-[340px] text-sm leading-relaxed text-gray-500">
            Questions come from your own documents. Adaptive mode tunes the difficulty to how you have been doing.
          </p>
          <Link to="/exam" className="group mt-2.5 flex max-w-[400px] items-center gap-3.5 rounded-2xl bg-ink p-4 text-white hover:text-white active:scale-[0.99]">
            <span className="flex-1">
              <span className="block text-sm font-semibold">Exam simulation</span>
              <span className="mt-0.5 block text-xs text-[#A9B3C4]">Timed, full length, with a score report</span>
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10">
              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
            </span>
          </Link>
        </div>

        <div className="rise card flex flex-col gap-[18px] !rounded-[18px] p-[18px]">
          <label className="flex flex-col gap-1.5">
            <span className="field-label">Material</span>
            <span className="relative">
              <select
                value={config.documentId || ''}
                onChange={(e) => setConfig((prev) => ({ ...prev, documentId: e.target.value || null }))}
                className="field w-full appearance-none pr-9 font-medium"
              >
                <option value="">All documents</option>
                {readyDocs.map((doc) => <option key={doc.id} value={doc.id}>{docTitle(doc)}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            </span>
          </label>
          <div className="flex flex-col gap-1.5">
            <span className="field-label">Questions</span>
            <Segmented block square value={config.numQuestions} onChange={(n) => setConfig((prev) => ({ ...prev, numQuestions: n }))} options={[5, 10, 15, 20].map((n) => [n, n])} />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="field-label">Difficulty</span>
            <Segmented block square value={config.difficulty} onChange={(difficulty) => setConfig((prev) => ({ ...prev, difficulty }))} options={[['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']]} />
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={config.adaptive}
            onClick={() => setConfig((prev) => ({ ...prev, adaptive: !prev.adaptive }))}
            className="flex items-center gap-3 border-t border-gray-100 pt-3 text-left active:!scale-100"
          >
            <span className="flex-1">
              <span className="block text-[13px] font-semibold">Adaptive mode</span>
              <span className="mt-0.5 block text-xs text-gray-500">Adjusts difficulty to your results</span>
            </span>
            <ToggleTrack on={config.adaptive} />
          </button>
          <button type="button" onClick={handleGenerate} disabled={loading} className="btn btn-primary btn-lg">
            {loading && <Spinner />}{loading ? 'Writing questions…' : `Generate ${config.numQuestions} questions`}
          </button>
        </div>
      </section>
    </div>
  );
}
