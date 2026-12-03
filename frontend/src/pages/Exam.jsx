import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Timer, AlertTriangle, CheckCircle, XCircle, Trophy, ArrowRight, ArrowLeft,
  GraduationCap, Plus, BookOpen, HelpCircle, ClipboardList,
  Upload, FileText, Trash2, ChevronDown, ChevronUp, X, Activity, LineChart, MessageCircle,
  Zap, Target, Loader2, Dna,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import ReactMarkdown from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { useNavigate } from 'react-router-dom';
import useBuddyStore from '../store/buddyStore';
import * as examService from '../services/examService';
import useDocumentStore from '../store/documentStore';
import { MorphingSquare } from '../components/ui/morphing-square';
import { Spinner } from '../components/ui/kit';
import { TextLoop } from '../components/ui/text-loop';

const STATUS_COLORS = {
  configuring: 'bg-gray-100 text-gray-700 border-gray-200',
  generating: 'bg-sky-50 text-sky-800 border-sky-100',
  ready: 'bg-sky-100 text-sky-900 border-sky-200',
  failed: 'bg-[#FEF3F2] text-[#B42318] border-[#FEE4E2]',
};

const MATERIAL_TYPES = [
  { key: 'past_exam', label: 'Past Exams', icon: FileText, description: 'Previous exam papers for pattern analysis' },
  { key: 'current_test', label: 'Current Tests', icon: ClipboardList, description: 'Recent tests or quizzes from your course' },
  { key: 'assignment', label: 'Assignments', icon: BookOpen, description: 'Homework, problem sets, or coursework' },
];

export default function Exam() {
  const navigate = useNavigate();
  const setSessionContext = useBuddyStore(s => s.setSessionContext);
  const { documents, fetchDocuments } = useDocumentStore();
  const [phase, setPhase] = useState('landing');
  // Prep wizard state
  const [selectedDocs, setSelectedDocs] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [prepConfig, setPrepConfig] = useState({ name: '', difficulty: 'medium', numRevisionQuestions: 30 });
  const [prepSession, setPrepSession] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  // Dashboard state
  const [activeTab, setActiveTab] = useState('guide');
  const [expandedTopics, setExpandedTopics] = useState({});
  const [expandedQuestions, setExpandedQuestions] = useState({});
  const [expandedQs, setExpandedQs] = useState({});
  const [examError, setExamError] = useState(null);
  // Practice exam config
  const [practiceConfig, setPracticeConfig] = useState({ numQuestions: 20, difficulty: 'medium', timeLimitMinutes: 30 });
  // Exam state (reused for practice exams)
  const [exam, setExam] = useState(null);
  const [answers, setAnswers] = useState({});
  const [currentQ, setCurrentQ] = useState(0);
  const [result, setResult] = useState(null);
  // Loading states
  const [generating, setGenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [practiceLoading, setPracticeLoading] = useState(false);
  const [timeLeft, setTimeLeft] = useState(0);
  const [startTime, setStartTime] = useState(null);
  const timerRef = useRef(null);
  const pollRef = useRef(null);
  // Material upload state
  const [uploadingMaterial, setUploadingMaterial] = useState(false);
  const [expandedSections, setExpandedSections] = useState({ past_exam: true, current_test: false, assignment: false });
  const [textInputs, setTextInputs] = useState({});
  const [showTextInput, setShowTextInput] = useState({});

  useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  const readyDocs = (documents || []).filter(d => d.status === 'ready');

  // ─── Session Loading ─────────────────────────────────────

  const loadSessions = useCallback(async () => {
    setSessionsLoading(true);
    try {
      const data = await examService.listPrepSessions();
      setSessions(data || []);
    } catch (err) {
      // error silenced — UI shows empty state
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  const loadSession = useCallback(async (sessionId) => {
    try {
      const data = await examService.getPrepSession(sessionId);
      setPrepSession(data);
      setSelectedDocs(data.documentIds || []);
      setMaterials(data.materials || []);
      if (data.status === 'ready') {
        setPhase('dashboard');
      } else if (data.status === 'generating') {
        setPhase('generating');
        startPolling(sessionId);
      } else {
        setPhase('select-docs');
      }
    } catch (err) {
      setExamError('Failed to load session: ' + (err.message || 'Unknown error'));
    }
  }, []);

  useEffect(() => {
    if (phase === 'landing') loadSessions();
  }, [phase, loadSessions]);

  // ─── Polling ─────────────────────────────────────────────

  const startPolling = useCallback((sessionId) => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const data = await examService.getPrepSession(sessionId);
        setPrepSession(data);
        if (data.status === 'ready') {
          clearInterval(pollRef.current);
          pollRef.current = null;
          setPhase('dashboard');
        } else if (data.status === 'failed') {
          clearInterval(pollRef.current);
          pollRef.current = null;
        }
      } catch (err) {
        // poll error — will retry on next interval
      }
    }, 3000);
  }, []);

  // ─── Material Upload ─────────────────────────────────────

  const handleMaterialFile = async (file, materialType) => {
    if (!prepSession) return;
    setUploadingMaterial(true);
    try {
      const mat = await examService.addPrepMaterialFile(prepSession.id, file, materialType);
      setMaterials(prev => [...prev, mat]);
    } catch (err) {
      setExamError('Upload failed: ' + (err.message || 'Unknown error'));
    } finally {
      setUploadingMaterial(false);
    }
  };

  const handleMaterialText = async (materialType) => {
    if (!prepSession || !textInputs[materialType]?.trim()) return;
    setUploadingMaterial(true);
    try {
      const mat = await examService.addPrepMaterialText(
        prepSession.id, materialType, textInputs[materialType], 'Pasted text'
      );
      setMaterials(prev => [...prev, mat]);
      setTextInputs(prev => ({ ...prev, [materialType]: '' }));
      setShowTextInput(prev => ({ ...prev, [materialType]: false }));
    } catch (err) {
      setExamError('Failed to add text: ' + (err.message || 'Unknown error'));
    } finally {
      setUploadingMaterial(false);
    }
  };

  // ─── Generate Prep ───────────────────────────────────────

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      let session = prepSession;
      if (!session) {
        session = await examService.createPrepSession({
          documentIds: selectedDocs,
          name: prepConfig.name || 'Exam Prep Session',
          config: { difficulty: prepConfig.difficulty, numRevisionQuestions: prepConfig.numRevisionQuestions },
        });
        setPrepSession(session);
      }

      // Upload any pending materials if session was just created
      // Materials should already be uploaded at this point

      await examService.startPrepGeneration(session.id);
      setPhase('generating');
      startPolling(session.id);
    } catch (err) {
      setExamError('Failed to start generation: ' + (err.message || 'Unknown error'));
    } finally {
      setGenerating(false);
    }
  };

  // ─── Practice Exam ───────────────────────────────────────

  const startPracticeExam = async () => {
    if (!prepSession) return;
    setPracticeLoading(true);
    try {
      const data = await examService.generatePracticeExam(prepSession.id, practiceConfig);
      setExam(data);
      setAnswers({});
      setCurrentQ(0);
      setTimeLeft(data.timeLimitSeconds || practiceConfig.timeLimitMinutes * 60);
      setStartTime(Date.now());
      setPhase('practice-exam');
      timerRef.current = setInterval(() => {
        setTimeLeft(prev => {
          if (prev <= 1) {
            clearInterval(timerRef.current);
            handleAutoSubmit();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } catch (err) {
      setExamError('Failed to generate practice exam: ' + (err.message || 'Unknown error'));
    } finally {
      setPracticeLoading(false);
    }
  };

  const handleAutoSubmit = () => handleSubmit(true);

  // Alias: practice exam buttons pass a focus mode string but startPracticeExam ignores it.
  const handleCreatePracticeExam = (_focusMode) => startPracticeExam();

  const handleSubmit = async (auto = false) => {
    if (!exam) return;
    if (timerRef.current) clearInterval(timerRef.current);
    setSubmitting(true);
    try {
      const timeSpent = Math.round((Date.now() - startTime) / 1000);
      const answerArray = exam.questions.map((_, i) => answers[i] || '');
      const data = await examService.submitExam(exam.id, answerArray, exam.questions, timeSpent);
      setResult(data);
      setPhase('practice-results');
    } catch (err) {
      setExamError(err.message || 'Failed to submit exam.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteSession = async (id) => {
    if (!confirm('Delete this prep session?')) return;
    try {
      await examService.deletePrepSession(id);
      setSessions(prev => prev.filter(s => s.id !== id));
      if (prepSession?.id === id) {
        setPrepSession(null);
        setPhase('landing');
      }
    } catch (err) {
      setExamError('Delete failed: ' + (err.message || 'Unknown error'));
    }
  };

  const formatTime = (seconds) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const resetToLanding = () => {
    setPrepSession(null);
    setSelectedDocs([]);
    setMaterials([]);
    setPrepConfig({ name: '', difficulty: 'medium', numRevisionQuestions: 30 });
    setExam(null);
    setResult(null);
    setActiveTab('guide');
    setPhase('landing');
  };

  // ─── PHASE: Landing ──────────────────────────────────────

  if (phase === 'landing') {
    return (
      <div className="page max-w-3xl stagger">
        {examError && (
          <div className="flex items-start gap-3 rounded-2xl bg-[#FEF3F2] px-4 py-3 text-sm text-[#B42318]">
            <span className="flex-1">{examError}</span>
            <button onClick={() => setExamError(null)} aria-label="Dismiss" className="shrink-0 text-[#B42318]/60 hover:text-[#B42318]">✕</button>
          </div>
        )}
        <div>
          <h1 className="title-page">Exam prep</h1>
          <p className="mt-1.5 max-w-md text-sm text-gray-500">Build a study guide, revision questions and practice exams from your documents.</p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[20px] bg-ink p-6 text-white">
          <div className="max-w-sm">
            <h2 className="font-wide text-xl">Start a new prep set</h2>
            <p className="mt-1.5 text-[13px] leading-normal text-[#A9B3C4]">
              Pick your documents, set the difficulty, and get a guide plus practice exams.
              {sessions.length > 0 && ` You have ${sessions.length} saved.`}
            </p>
          </div>
          <button
            onClick={() => {
              resetToLanding();
              setPhase('select-docs');
            }}
            className="btn btn-lg bg-white text-ink hover:bg-gray-100 hover:text-ink"
          >
            <Plus className="h-4 w-4" /> New prep set
          </button>
        </div>

        {sessionsLoading ? (
          <div className="flex justify-center py-12"><Spinner className="h-5 w-5" /></div>
        ) : sessions.length > 0 ? (
          <section className="flex flex-col gap-2.5">
            <h2 className="title-section">Your prep sets</h2>
            <div className="stagger grid grid-cols-1 gap-2 sm:grid-cols-2">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => loadSession(s.id)}
                  onKeyDown={(e) => { if (e.key === 'Enter') loadSession(s.id); }}
                  className="card-tile group flex cursor-pointer flex-col gap-3 p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-white text-sky-700">
                      <ClipboardList className="h-4 w-4" />
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className={`chip ${s.status === 'ready' ? 'chip-accent' : ''}`}>{s.status}</span>
                      <button
                        onClick={(e) => { e.stopPropagation(); handleDeleteSession(s.id); }}
                        aria-label="Delete prep set"
                        className="btn btn-icon btn-sm text-gray-400 opacity-0 transition-opacity hover:bg-white hover:text-[#B42318] focus-visible:opacity-100 group-hover:opacity-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div>
                    <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug">{s.name}</h3>
                    <div className="mt-1 flex items-center gap-2 text-xs text-gray-500">
                      <span>{s.documentIds?.length || 0} {(s.documentIds?.length || 0) === 1 ? 'doc' : 'docs'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{new Date(s.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : (
          <div className="rounded-2xl border border-dashed border-gray-300 px-5 py-14 text-center">
            <div className="text-[15px] font-semibold">No prep sets yet</div>
            <p className="mx-auto mt-1 max-w-xs text-[13px] text-gray-500">Create your first one from your documents.</p>
          </div>
        )}
      </div>
    );
  }

  // ─── PHASE: Select Docs ──────────────────────────────────

  if (phase === 'select-docs') {
    return (
      <div className="page max-w-3xl">
        <div className="mb-10">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-8 h-8 bg-primary/10 rounded-lg flex items-center justify-center text-primary font-semibold text-xs">01</div>
            <span className="text-xs text-gray-500">Step 1 of 3</span>
          </div>
          <h1 className="title-page">Choose documents</h1>
          <p className="text-sm md:text-base text-gray-500 mt-2 font-medium">Choose the documents for your to analyze.</p>
        </div>

        {readyDocs.length === 0 ? (
          <div className="text-center py-16 bg-gray-50/50 rounded-[20px] border-2 border-dashed border-gray-100 mb-8">
            <FileText className="h-12 w-12 text-gray-200 mx-auto mb-4" />
            <p className="text-xs text-gray-500">No ready documents in library</p>
          </div>
        ) : (
          <div className="space-y-3 mb-10">
            {readyDocs.map(doc => {
              const isSelected = selectedDocs.includes(doc.id);
              return (
                <button
                  key={doc.id}
                  onClick={() => {
                    setSelectedDocs(prev =>
                      isSelected ? prev.filter(id => id !== doc.id) : [...prev, doc.id]
                    );
                  }}
                  className={`w-full flex items-center gap-4 p-5 rounded-2xl border-2 transition active:scale-[0.99] group ${isSelected
 ? 'border-primary bg-primary/5 shadow-lg'
 : 'border-gray-50 bg-gray-50/50 hover:border-gray-200 hover:bg-white'
 }`}
                >
                  <div className={`w-6 h-6 rounded-lg flex items-center justify-center flex-shrink-0 transition-colors ${isSelected ? 'bg-primary text-white' : 'bg-gray-200 group-hover:bg-gray-300'
 }`}>
                    {isSelected && <CheckCircle className="h-4 w-4" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm font-semibold truncate transition-colors ${isSelected ? 'text-primary' : 'text-gray-900'}`}>{doc.originalName}</p>
                    <p className="text-[11px] font-bold text-gray-400 mt-0.5">{doc.fileType}</p>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            onClick={resetToLanding}
            className="order-2 sm:order-1 px-8 py-4 text-sm font-semibold text-gray-400 hover:text-gray-900 transition-colors "
          >
            Back to Hub
          </button>
          <button
            onClick={() => setPhase('add-materials')}
            disabled={selectedDocs.length === 0}
            className="order-1 sm:order-2 flex-1 flex items-center justify-center gap-3 px-8 py-4 bg-primary text-white rounded-2xl font-semibold text-sm hover:bg-primary/90 transition active:scale-[0.97] disabled:opacity-50"
          >
            Config Materials <ArrowRight className="h-5 w-5" />
          </button>
        </div>
      </div>
    );
  }

  // ─── PHASE: Add Materials ────────────────────────────────

  if (phase === 'add-materials') {
    return (
      <div className="page max-w-3xl">
        {examError && (
          <div className="mb-6 flex items-start gap-3 px-5 py-4 bg-red-50 border border-red-100 rounded-2xl text-sm text-red-700 font-bold">
            <span className="flex-1">{examError}</span>
            <button onClick={() => setExamError(null)} className="text-red-400 hover:text-red-600 transition-colors shrink-0">✕</button>
          </div>
        )}
        <div className="mb-10">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-8 h-8 bg-primary/10 rounded-lg flex items-center justify-center text-primary font-semibold text-xs">02</div>
            <span className="text-xs text-gray-500">Step 2 of 3</span>
          </div>
          <h1 className="title-page">Extra materials</h1>
          <p className="text-sm md:text-base text-gray-500 mt-2 font-medium">Add past exams and assignments.</p>
        </div>

        <div className="space-y-4 mb-10">
          {MATERIAL_TYPES.map(({ key, label, icon: Icon, description }) => (
            <div key={key} className="sleek-card overflow-hidden">
              <button
                onClick={() => setExpandedSections(prev => ({ ...prev, [key]: !prev[key] }))}
                className="w-full flex items-center justify-between p-6 hover:bg-gray-50/50 transition-colors"
              >
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-gray-50 rounded-xl flex items-center justify-center shrink-0">
                    <Icon className="h-6 w-6 text-gray-400" />
                  </div>
                  <div className="text-left">
                    <p className="text-sm font-semibold text-gray-900 tracking-tight">{label}</p>
                    <p className="text-[11px] font-bold text-gray-400 mt-0.5">{description}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {materials.filter(m => m.materialType === key).length > 0 && (
                    <span className="w-6 h-6 bg-primary text-white rounded-lg flex items-center justify-center text-[11px] font-semibold">
                      {materials.filter(m => m.materialType === key).length}
                    </span>
                  )}
                  {expandedSections[key] ? <ChevronUp className="h-4 w-4 text-gray-300" /> : <ChevronDown className="h-4 w-4 text-gray-300" />}
                </div>
              </button>

              <AnimatePresence>
                {expandedSections[key] && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="px-6 pb-6 pt-2 border-t border-gray-50 space-y-4">
                      {/* Existing materials */}
                      {materials.filter(m => m.materialType === key).map(mat => (
                        <div key={mat.id} className="flex items-center gap-3 p-4 bg-gray-50/50 rounded-2xl border border-gray-100">
                          <FileText className="h-4 w-4 text-primary shrink-0" />
                          <span className="text-xs font-bold text-gray-700 flex-1 truncate">{mat.originalName || 'Expert Snippet'}</span>
                          <span className="text-[11px] font-semibold text-gray-400">{mat.sourceType}</span>
                        </div>
                      ))}

                      <div className="grid grid-cols-2 gap-3">
                        <label className="flex flex-col items-center justify-center gap-2 p-6 bg-white border-2 border-dashed border-gray-200 rounded-2xl text-[11px] font-semibold text-gray-400 hover:border-primary hover:text-primary cursor-pointer transition">
                          <Upload className="h-4 w-4" />
                          Upload
                          <input
                            type="file"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target?.files?.[0];
                              if (!file) return;
                              let session = prepSession;
                              if (!session) {
                                session = await examService.createPrepSession({
                                  documentIds: selectedDocs,
                                  name: prepConfig.name || 'Exam Prep Session',
                                  config: { difficulty: prepConfig.difficulty, numRevisionQuestions: prepConfig.numRevisionQuestions },
                                });
                                setPrepSession(session);
                              }
                              await handleMaterialFile(file, key);
                              e.target.value = '';
                            }}
                            disabled={uploadingMaterial}
                          />
                        </label>
                        <button
                          onClick={() => setShowTextInput(prev => ({ ...prev, [key]: !prev[key] }))}
                          className={`flex flex-col items-center justify-center gap-2 p-6 border-2 rounded-2xl text-[11px] font-semibold transition ${showTextInput[key] ? 'bg-primary border-primary text-white' : 'bg-white border-gray-200 text-gray-400 hover:border-gray-300 hover:text-gray-900'}`}
                        >
                          <Plus className="h-4 w-4" />
                          Paste
                        </button>
                      </div>

                      {showTextInput[key] && (
                        <motion.div
                          initial={{ opacity: 0, scale: 0.95 }}
                          animate={{ opacity: 1, scale: 1 }}
                          className="pt-2"
                        >
                          <textarea
                            value={textInputs[key] || ''}
                            onChange={e => setTextInputs(prev => ({ ...prev, [key]: e.target.value }))}
                            placeholder="Paste specific exam questions or notes..."
                            className="w-full p-5 bg-gray-50 border border-gray-100 rounded-2xl text-sm font-bold resize-none h-32 focus:ring-4 focus:ring-primary/10 transition outline-none"
                          />
                          <button
                            onClick={async () => {
                              let session = prepSession;
                              if (!session) {
                                session = await examService.createPrepSession({
                                  documentIds: selectedDocs,
                                  name: prepConfig.name || 'Exam Prep Session',
                                  config: { difficulty: prepConfig.difficulty, numRevisionQuestions: prepConfig.numRevisionQuestions },
                                });
                                setPrepSession(session);
                              }
                              await handleMaterialText(key);
                            }}
                            disabled={!textInputs[key]?.trim() || uploadingMaterial}
                            className="mt-3 w-full py-4 bg-primary text-white rounded-2xl text-xs font-semibold hover:bg-primary/90 active:scale-[0.97] disabled:opacity-50"
                          >
                            Inject Context
                          </button>
                        </motion.div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ))}
        </div>

        {uploadingMaterial && (
          <div className="flex items-center gap-4 mb-8 p-5 bg-primary/5 rounded-2xl border-2 border-primary/10">
            <Loader2 className="h-5 w-5 text-primary animate-spin" />
            <span className="text-[11px] font-semibold text-primary">AI is absorbing material...</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            onClick={() => setPhase('select-docs')}
            className="order-2 sm:order-1 px-8 py-4 text-sm font-semibold text-gray-400 hover:text-gray-900 transition-colors "
          >
            Previous
          </button>
          <div className="order-1 sm:order-2 flex-1 flex gap-3">
            <button
              onClick={() => setPhase('configure')}
              className="flex-1 px-8 py-4 bg-gray-50 text-gray-400 rounded-2xl font-semibold text-sm hover:bg-gray-100 transition"
            >
              Skip
            </button>
            <button
              onClick={() => setPhase('configure')}
              className="flex-[2] flex items-center justify-center gap-3 px-8 py-4 bg-primary text-white rounded-2xl font-semibold text-sm hover:bg-primary/90 transition active:scale-[0.97]"
            >
              Finalize Sessions <ArrowRight className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ─── PHASE: Configure ────────────────────────────────────

  if (phase === 'configure') {
    return (
      <div className="page max-w-3xl">
        {examError && (
          <div className="mb-6 flex items-start gap-3 px-5 py-4 bg-red-50 border border-red-100 rounded-2xl text-sm text-red-700 font-bold">
            <span className="flex-1">{examError}</span>
            <button onClick={() => setExamError(null)} className="text-red-400 hover:text-red-600 transition-colors shrink-0">✕</button>
          </div>
        )}
        <div className="mb-10">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-8 h-8 bg-primary/10 rounded-lg flex items-center justify-center text-primary font-semibold text-xs">03</div>
            <span className="text-xs text-gray-500">Step 3 of 3</span>
          </div>
          <h1 className="title-page">Final settings</h1>
          <p className="text-sm md:text-base text-gray-500 mt-2 font-medium">Set the size and difficulty of your prep set and depth.</p>
        </div>

        <div className="sleek-card p-6 md:p-8 space-y-10 mb-10">
          <div>
            <label className="text-[11px] font-semibold text-gray-400 mb-4 block">Session Name</label>
            <input
              type="text"
              value={prepConfig.name}
              onChange={e => setPrepConfig(prev => ({ ...prev, name: e.target.value }))}
              placeholder="e.g. Midterm Bio-Science Mastery"
              className="w-full p-5 bg-gray-50 border border-gray-100 rounded-2xl text-lg font-semibold text-gray-900 placeholder:text-gray-300 focus:ring-4 focus:ring-primary/10 transition outline-none"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-gray-400 mb-4 block">Intensity Level</label>
            <div className="grid grid-cols-3 gap-3">
              {['easy', 'medium', 'hard'].map(level => (
                <button
                  key={level}
                  onClick={() => setPrepConfig(prev => ({ ...prev, difficulty: level }))}
                  className={`py-4 rounded-xl text-[11px] font-semibold transition border-2 ${prepConfig.difficulty === level ? 'bg-primary border-primary text-white shadow-lg' : 'bg-white border-gray-100 text-gray-400 hover:border-gray-200 hover:text-gray-900'}`}
                >
                  {level}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-gray-400 mb-4 block">Revision Depth ({prepConfig.numRevisionQuestions} Questions)</label>
            <div className="px-2">
              <input
                type="range"
                min="5"
                max="50"
                step="5"
                value={prepConfig.numRevisionQuestions}
                onChange={e => setPrepConfig(prev => ({ ...prev, numRevisionQuestions: parseInt(e.target.value) }))}
                className="w-full h-2 bg-gray-100 rounded-lg appearance-none cursor-pointer accent-primary"
              />
              <div className="flex justify-between mt-3 px-1 text-[11px] font-semibold text-gray-300 ">
                <span>Baseline</span>
                <span>Comprehensive</span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            onClick={() => setPhase('add-materials')}
            className="order-2 sm:order-1 px-8 py-4 text-sm font-semibold text-gray-400 hover:text-gray-900 transition-colors "
          >
            Adjust Context
          </button>
          <button
            onClick={handleGenerate}
            disabled={generating}
            className="order-1 sm:order-2 flex-1 flex items-center justify-center gap-3 px-8 py-4 bg-primary text-white rounded-2xl font-semibold text-sm hover:bg-primary/90 transition active:scale-[0.97] disabled:opacity-50"
          >
            {generating ? <Loader2 className="h-5 w-5 text-white animate-spin" /> : <Activity className="h-5 w-5" />}
            Create prep set
          </button>
        </div>
      </div>
    );
  }

  // ─── PHASE: Generating ───────────────────────────────────

  if (phase === 'generating') {
    const isFailed = prepSession?.status === 'failed';

    return (
      <div className="max-w-md mx-auto px-6 py-24 text-center">
        {isFailed ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
          >
            <div className="w-20 h-20 rounded-[28px] bg-red-50 flex items-center justify-center mx-auto mb-8">
              <XCircle className="h-10 w-10 text-red-500" />
            </div>
            <h2 className="text-2xl font-semibold text-gray-900 tracking-tight mb-3">Generation Failed</h2>
            <p className="text-sm text-gray-500 font-medium leading-relaxed mb-8">{
              (() => {
                const msg = prepSession?.errorMessage || '';
                if (msg.includes('503') || msg.includes('high demand') || msg.includes('Service Unavailable') || msg.includes('overload'))
                  return 'The AI is experiencing high demand right now. Please wait a moment and retry.';
                if (msg.includes('429') || msg.includes('rate') || msg.includes('quota'))
                  return "You've hit the AI rate limit. Please wait a minute before retrying.";
                return msg || 'The AI encountered an obstacle while building your prep material.';
              })()
            }</p>
            <button
              onClick={() => setPhase('configure')}
              className="w-full px-8 py-4 bg-primary text-white rounded-2xl font-semibold text-xs hover:bg-primary/90 active:scale-[0.97]"
            >
              Try again
            </button>
          </motion.div>
        ) : (
          <div className="space-y-10">
            <div className="mx-auto grid h-20 w-20 place-items-center rounded-3xl bg-ink">
              <Spinner className="h-6 w-6 border-white/20 border-t-white" />
            </div>

            <div>
              <h2 className="title-section mb-3">Building your prep set</h2>
              <div className="h-6 overflow-hidden">
                <TextLoop interval={3} className="text-xs text-gray-500">
                  <span>Reading your documents</span>
                  <span>Finding the key topics</span>
                  <span>Writing revision questions</span>
                  <span>Setting up practice exams</span>
                  <span>Checking everything over</span>
                </TextLoop>
              </div>
            </div>

          </div>
        )}
      </div>
    );
  }

  // ─── PHASE: Dashboard ────────────────────────────────────

  if (phase === 'dashboard' && prepSession) {
    const guide = prepSession.studyGuide;
    const questions = prepSession.revisionQuestions?.questions || [];

    return (
      <div className="page max-w-3xl">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div>
            <button
              onClick={resetToLanding}
              className="group mb-4 flex items-center gap-2 text-[11px] font-semibold text-gray-400 hover:text-primary transition-colors"
            >
              <ArrowLeft className="h-3 w-3 group-hover:-translate-x-1 transition-transform" />
              Back to Prep Hub
            </button>
            <h1 className="title-page">{prepSession.name}</h1>
            <div className="flex flex-wrap gap-3 mt-3">
              <span className="px-2.5 py-1 bg-gray-50 rounded-lg text-[11px] font-semibold text-gray-400 border border-gray-100">
                {prepSession.documents?.length || 0} Documents
              </span>
              <span className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${STATUS_COLORS[prepSession.status]}`}>
                {prepSession.status}
              </span>
            </div>
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => {
                setSessionContext({
                  sessionGoal: 'exam_prep',
                  topicTag: prepSession.name,
                  documentId: prepSession.documentIds?.[0] || null, // Link first doc as primary context
                });
                navigate('/buddy');
              }}
              className="flex items-center gap-2 px-6 py-3 bg-amber-500 hover:bg-ink text-white rounded-2xl font-semibold text-[11px] transition shadow-amber-200"
            >
              <Target className="h-4 w-4" />
              Study with Buddy
            </button>
            <button
              onClick={() => handleDeleteSession(prepSession.id)}
              className="p-4 bg-red-50 text-red-500 rounded-2xl hover:bg-red-100 transition-colors"
            >
              <Trash2 className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Premium Tab Navigation */}
        <div className="flex gap-1 mb-8 bg-gray-100 rounded-[20px] p-1.5 overflow-x-auto no-scrollbar">
          {[
            { key: 'guide', label: 'Study Guide', icon: BookOpen },
            { key: 'questions', label: 'Revision', icon: HelpCircle },
            { key: 'practice', label: 'Practice Exams', icon: ClipboardList },
          ].map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={`flex-1 min-w-[120px] flex items-center justify-center gap-3 px-6 py-3.5 rounded-2xl text-xs font-semibold transition ${activeTab === key
 ? 'bg-white text-primary'
 : 'text-gray-400 hover:text-gray-600'
 }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>

        <div className="min-h-[400px]">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
            >
              {/* Study Guide Tab */}
              {activeTab === 'guide' && guide && (
                <div className="space-y-6">
                  {/* Executive Summary Card */}
                  <div className="sleek-card p-8 bg-primary/5 border-primary/10 overflow-hidden relative">
                    <div className="absolute top-0 right-0 p-4 opacity-5 text-primary">
                      <Target className="h-24 w-24" />
                    </div>
                    <div className="relative z-10 font-bold text-gray-800 leading-relaxed whitespace-pre-wrap text-sm md:text-base">
                      {guide.executive_summary}
                    </div>
                  </div>

                  {/* Topics Grid/List */}
                  <div className="space-y-4">
                    <h2 className="text-[11px] font-semibold text-gray-400 mb-4">Core Knowledge Domains</h2>
                    {(guide.topics || [])
                      .sort((a, b) => {
                        const order = { critical: 0, high: 1, medium: 2, low: 3 };
                        return (order[a.priority] ?? 4) - (order[b.priority] ?? 4);
                      })
                      .map((topic, i) => {
                        const priorityColors = {
                          critical: 'bg-red-500 text-white',
                          high: 'bg-ink text-white',
                          medium: 'bg-gray-500 text-white',
                          low: 'bg-sky-600 text-white',
                        };
                        return (
                          <div key={i} className="sleek-card overflow-hidden">
                            <button
                              onClick={() => setExpandedTopics(prev => ({ ...prev, [i]: !prev[i] }))}
                              className="w-full flex items-center justify-between p-6 text-left"
                            >
                              <div className="flex items-center gap-4 min-w-0">
                                <div className={`w-2 h-10 rounded-full shrink-0 ${priorityColors[topic.priority]?.split(' ')[0]}`} />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-3 mb-1">
                                    <span className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold ${priorityColors[topic.priority]}`}>
                                      {topic.priority}
                                    </span>
                                    {topic.estimated_study_minutes && (
                                      <span className="text-[11px] font-bold text-gray-400 font-mono tracking-tighter">~{topic.estimated_study_minutes}m study</span>
                                    )}
                                  </div>
                                  <h3 className="text-sm font-semibold text-gray-900 tracking-tight truncate">{topic.name}</h3>
                                </div>
                              </div>
                              {expandedTopics[i] ? <ChevronUp className="h-5 w-5 text-gray-300" /> : <ChevronDown className="h-5 w-5 text-gray-300" />}
                            </button>

                            {expandedTopics[i] && (
                              <div className="px-6 pb-8 pt-2 border-t border-gray-50 bg-gray-50/30">
                                <p className="text-sm text-gray-600 font-medium leading-relaxed mb-6">{topic.summary}</p>
                                <div className="space-y-6">
                                  {topic.subtopics?.map((sub, si) => (
                                    <div key={si} className="relative pl-6 border-l-2 border-gray-100 py-1">
                                      <div className="absolute top-2 -left-[5px] w-2 h-2 bg-gray-200 rounded-full" />
                                      <h4 className="text-xs font-semibold text-gray-900 mb-2">{sub.name}</h4>
                                      <p className="text-sm text-gray-500 font-medium leading-snug">{sub.details}</p>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}

              {/* Revision Questions Tab */}
              {activeTab === 'questions' && (
                <div className="space-y-4">
                  <div className="sleek-card p-8 mb-8 flex flex-col items-center justify-center text-center">
                    <div className="w-16 h-16 bg-primary/10 rounded-2xl flex items-center justify-center mb-4">
                      <Zap className="h-8 w-8 text-primary" />
                    </div>
                    <h2 className="text-xl font-semibold text-gray-900 tracking-tight">Rapid Revision</h2>
                    <p className="text-sm text-gray-500 font-medium max-w-sm mt-2">Test your retention on key topics identifying gap areas.</p>
                  </div>

                  {questions.length === 0 ? (
                    <div className="flex flex-col items-center gap-4 py-16 bg-gray-50/50 rounded-[20px] border-2 border-dashed border-gray-100 mt-4">
                      <Loader2 className="h-8 w-8 text-primary animate-spin" />
                      <p className="text-[11px] font-semibold text-gray-400">Generating focus questions...</p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {questions.map((q, i) => (
                        <div key={i} className="sleek-card p-6 md:p-8">
                          <div className="flex items-start gap-4">
                            <div className="w-8 h-8 rounded-xl bg-gray-100 flex items-center justify-center shrink-0 text-xs font-semibold text-gray-400">
                              {i + 1}
                            </div>
                            <div className="flex-1">
                              <div className="text-sm md:text-base font-semibold text-gray-900 leading-relaxed mb-4 prose prose-sm max-w-none [&_p]:mb-1">
                                <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>{q.question}</ReactMarkdown>
                              </div>
                              <button
                                onClick={() => setExpandedQs(prev => ({ ...prev, [i]: !prev[i] }))}
                                className={`w-full text-left p-5 rounded-2xl border-2 transition font-bold text-sm ${expandedQs[i] ? 'bg-primary text-white border-primary' : 'bg-gray-50 border-gray-50 text-gray-400 hover:border-gray-200 hover:text-gray-900'}`}
                              >
                                <div className="flex items-center justify-between">
                                  <span>{expandedQs[i] ? 'Revealed' : 'Show answer'}</span>
                                  <Target className={`h-4 w-4 ${expandedQs[i] ? 'text-white' : 'text-gray-300'}`} />
                                </div>
                                {expandedQs[i] && (
                                  <>
                                    <motion.div
                                      initial={{ opacity: 0 }}
                                      animate={{ opacity: 1 }}
                                      className="mt-4 pt-4 border-t border-white/20 prose prose-sm max-w-none prose-invert [&_p]:mb-1"
                                    >
                                      <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>{q.answer}</ReactMarkdown>
                                    </motion.div>
                                    <div className="mt-4 flex justify-end">
                                      <div
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSessionContext({
                                            sessionGoal: 'exam_prep',
                                            topicTag: `Exam Question help`,
                                            documentId: prepSession.documentIds?.[0] || null,
                                          });
                                          navigate('/buddy');
                                        }}
                                        className="inline-flex items-center gap-2 px-3 py-1.5 bg-white/20 hover:bg-white/30 text-white rounded-lg text-[11px] font-semibold transition-colors"
                                      >
                                        <MessageCircle className="h-3 w-3" />
                                        Explain with Buddy
                                      </div>
                                    </div>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Practice Exams Tab */}
              {activeTab === 'practice' && (
                <div className="space-y-8">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <button
                      onClick={() => handleCreatePracticeExam('mixed')}
                      className="group flex flex-col items-center gap-6 p-8 sleek-card hover:border-primary hover:bg-primary/5 transition text-center"
                    >
                      <div className="w-20 h-20 bg-primary/10 rounded-[28px] flex items-center justify-center group- transition-transform">
                        <Dna className="h-10 w-10 text-primary" />
                      </div>
                      <div>
                        <h3 className="text-xl font-semibold text-gray-900 tracking-tight">Mixed Simulation</h3>
                        <p className="text-[11px] font-bold text-gray-400 mt-2">Comprehensive balanced coverage</p>
                      </div>
                    </button>

                    <button
                      onClick={() => handleCreatePracticeExam('weighted')}
                      className="group flex flex-col items-center gap-6 p-8 sleek-card hover:border-sky-500 hover:bg-sky-50/50 transition text-center"
                    >
                      <div className="w-20 h-20 bg-emerald-100 rounded-[28px] flex items-center justify-center group- transition-transform">
                        <LineChart className="h-10 w-10 text-emerald-600" />
                      </div>
                      <div>
                        <h3 className="text-xl font-semibold text-gray-900 tracking-tight">Pattern Focused</h3>
                        <p className="text-[11px] font-bold text-gray-400 mt-2">Focused on high-priority domains</p>
                      </div>
                    </button>
                  </div>

                  <div className="space-y-4">
                    <h2 className="text-[11px] font-semibold text-gray-400 mb-4">Past Simulations</h2>
                    {prepSession.practiceExams?.length > 0 ? (
                      <div className="grid grid-cols-1 gap-3">
                        {prepSession.practiceExams.map(exam => (
                          <div
                            key={exam.id}
                            onClick={() => { setExam(exam); setPhase('practice-exam'); }}
                            className="sleek-card p-5 flex items-center justify-between group cursor-pointer hover:border-primary transition"
                          >
                            <div className="flex items-center gap-4">
                              <div className="w-10 h-10 bg-gray-50 rounded-xl flex items-center justify-center group-hover:bg-primary/5 transition-colors">
                                <FileText className="h-5 w-5 text-gray-400 group-hover:text-primary transition-colors" />
                              </div>
                              <div>
                                <p className="text-sm font-semibold text-gray-900 tracking-tight group-hover:text-primary transition-colors">Attempt {exam.id.slice(-4)}</p>
                                <p className="text-[11px] font-bold text-gray-400 ">{exam.questions?.length || 0} Questions &middot; {new Date(exam.createdAt).toLocaleDateString()}</p>
                              </div>
                            </div>
                            <div className="flex items-center gap-3">
                              {exam.score !== undefined && (
                                <span className="text-xs font-semibold text-primary bg-primary/5 px-2.5 py-1 rounded-lg border border-primary/10">{exam.score}%</span>
                              )}
                              <ArrowRight className="h-4 w-4 text-gray-300 group-hover:text-primary group-hover:translate-x-1 transition" />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-12 bg-gray-50/50 rounded-[20px] border-2 border-dashed border-gray-100">
                        <p className="text-xs text-gray-500">No simulations yet. Start one above.</p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    );
  }



  // ─── PHASE: Practice Exam ────────────────────────────────

  if (phase === 'practice-exam' && exam) {
    const q = exam.questions[currentQ];
    const totalQ = exam.questions.length;
    const isLowTime = timeLeft <= 120;

    return (
      <div className="page max-w-3xl">
        {examError && (
          <div className="mb-6 flex items-start gap-3 px-5 py-4 bg-red-50 border border-red-100 rounded-2xl text-sm text-red-700 font-bold">
            <span className="flex-1">{examError}</span>
            <button onClick={() => setExamError(null)} className="text-red-400 hover:text-red-600 transition-colors shrink-0">✕</button>
          </div>
        )}
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-primary/5 rounded-xl flex items-center justify-center">
              <ClipboardList className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h1 className="text-sm font-semibold text-gray-900 tracking-tight">Active Simulation</h1>
              <p className="text-[11px] font-bold text-gray-400 ">Question {currentQ + 1} <span className="text-gray-200">/</span> {totalQ}</p>
            </div>
          </div>

          <div className={`px-4 py-2.5 rounded-2xl border-2 flex items-center gap-2 transition-colors ${isLowTime ? 'bg-red-50 border-red-100 text-red-500' : 'bg-gray-50 border-gray-50 text-gray-700'}`}>
            <Timer className={`h-4 w-4 ${isLowTime ? 'animate-pulse' : ''}`} />
            <span className="text-sm font-semibold font-mono">{formatTime(timeLeft)}</span>
          </div>
        </div>

        <div className="w-full bg-gray-100 rounded-full h-1.5 mb-10 overflow-hidden">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${((currentQ + 1) / totalQ) * 100}%` }}
            className="bg-primary h-full rounded-full"
          />
        </div>

        <div className="sleek-card p-6 md:p-8 mb-10">
          <div className="mb-10">
            <span className="text-[11px] font-semibold text-primary/50 mb-3 block">Knowledge Assessment</span>
            <div className="text-xl md:text-2xl font-semibold text-gray-900 leading-tight prose prose-xl max-w-none [&_p]:mb-1">
              <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>{q.question}</ReactMarkdown>
            </div>
          </div>

          <div className="space-y-3">
            {(q.options || ['True', 'False']).map((opt, i) => {
              const letter = opt.charAt(0);
              const isSelected = answers[currentQ] === letter;
              return (
                <button
                  key={i}
                  onClick={() => setAnswers(prev => ({ ...prev, [currentQ]: letter }))}
                  className={`w-full flex items-center gap-4 p-5 rounded-2xl border-2 transition active:scale-[0.99] text-left ${isSelected
 ? 'border-primary bg-primary/5 shadow-lg'
 : 'border-gray-50 bg-gray-50 hover:border-gray-200 hover:bg-white'}`}
                >
                  <div className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 font-semibold text-xs transition-colors ${isSelected ? 'bg-primary text-white' : 'bg-gray-200 text-gray-500'}`}>
                    {letter}
                  </div>
                  <span className={`text-sm font-semibold transition-colors [&_p]:inline ${isSelected ? 'text-primary' : 'text-gray-700'}`}><ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>{opt}</ReactMarkdown></span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between">
          <button
            onClick={() => setCurrentQ(Math.max(0, currentQ - 1))}
            disabled={currentQ === 0}
            className="px-8 py-4 text-sm font-semibold text-gray-400 hover:text-gray-900 transition-colors disabled:opacity-0"
          >
            Prev
          </button>
          {currentQ < totalQ - 1 ? (
            <button
              onClick={() => setCurrentQ(currentQ + 1)}
              className="px-10 py-4 bg-primary text-white rounded-2xl font-semibold text-xs hover:bg-primary/90 transition"
            >
              Next Question
            </button>
          ) : (
            <button
              onClick={() => handleSubmit()}
              disabled={Object.keys(answers).length < totalQ}
              className="px-10 py-4 bg-sky-600 text-white rounded-2xl font-semibold text-xs hover:bg-sky-600 transition disabled:grayscale disabled:opacity-50"
            >
              Finish Simulation
            </button>
          )}
        </div>
      </div>
    );
  }

  // ─── PHASE: Practice Results ─────────────────────────────

  if (phase === 'practice-results' && result) {
    return (
      <div className="page max-w-3xl">
        <div className="sleek-card p-8 mb-8 overflow-hidden relative text-center">
          <div className="relative z-10">
            <div className="w-20 h-20 bg-primary/5 rounded-[28px] flex items-center justify-center mx-auto mb-6">
              <Trophy className={`h-10 w-10 ${result.score >= 70 ? 'text-yellow-500' : 'text-gray-400'}`} />
            </div>
            <h1 className="title-page">
              {result.score >= 90 ? 'Legendary!' : result.score >= 70 ? 'Well prepared' : result.score >= 50 ? 'Getting there' : 'Needs Reinforcement'}
            </h1>
            <div className="mt-4 flex items-center justify-center gap-1.5">
              <span className="text-6xl font-semibold text-primary tracking-tighter">{result.score}</span>
              <span className="text-2xl font-semibold text-primary/30">%</span>
            </div>
            <p className="text-xs font-semibold text-gray-400 mt-4">
              {result.correct} <span className="text-gray-200 mx-1">/</span> {result.total} CORRECT &middot; {Math.floor(result.timeSpentSeconds / 60)}m spent
            </p>
          </div>

          {/* Background Decoration */}
          <div className="absolute top-0 left-0 w-full h-1 bg-primary/10" />
          <Target className="absolute -top-6 -right-6 h-24 w-24 text-primary/5" />
        </div>

        <div className="space-y-4 mb-10">
          <h2 className="text-[11px] font-semibold text-gray-400 mb-4">Performance Breakdown</h2>
          {result.results.map((r, i) => (
            <div key={i} className="sleek-card p-6">
              <div className="flex items-start gap-4">
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${r.isCorrect ? 'bg-emerald-100 text-emerald-600' : 'bg-red-50 text-red-500'}`}>
                  {r.isCorrect ? <CheckCircle className="h-5 w-5" /> : <XCircle className="h-5 w-5" />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-gray-900 leading-relaxed mb-3 prose prose-sm max-w-none [&_p]:mb-1">
                    <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>{r.question}</ReactMarkdown>
                  </div>

                  {!r.isCorrect && (
                    <div className="mb-4 p-4 bg-red-50/50 rounded-2xl border border-red-100/50">
                      <div className="flex flex-col gap-2">
                        <span className="text-[11px] font-semibold text-red-400 ">Identified Gap</span>
                        <p className="text-xs text-red-700 font-bold">Your answer: <span className="[&_p]:inline"><ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>{r.userAnswer || 'Timed Out'}</ReactMarkdown></span></p>
                        <p className="text-xs text-emerald-600 font-semibold">Correct protocol: <span className="[&_p]:inline"><ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>{r.correctAnswer}</ReactMarkdown></span></p>
                      </div>
                    </div>
                  )}

                  {r.explanation && (
                    <div className="mb-3">
                      <span className="text-[11px] font-semibold text-gray-400 block mb-1">Explanation</span>
                      <div className="text-xs text-gray-500 font-medium leading-relaxed prose prose-xs max-w-none [&_p]:mb-1">
                        <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>{r.explanation}</ReactMarkdown>
                      </div>
                    </div>
                  )}

                  {r.topic && (
                    <span className="inline-block px-2 py-0.5 bg-gray-50 rounded text-[11px] font-semibold text-gray-400 border border-gray-100">
                      {r.topic}
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-4">
          <button
            onClick={() => {
              setExam(null);
              setResult(null);
              setPhase('dashboard');
            }}
            className="flex-1 px-8 py-5 bg-primary text-white rounded-2xl font-semibold text-xs hover:bg-primary/90 active:scale-[0.97]"
          >
            Back to Dashboard
          </button>
          <button
            onClick={() => window.location.href = '/analytics'}
            className="flex-1 px-8 py-5 bg-gray-50 text-gray-400 rounded-2xl font-semibold text-xs hover:bg-gray-100 transition"
          >
            Mastery Analytics
          </button>
        </div>
      </div>
    );
  }

  return null;
}
