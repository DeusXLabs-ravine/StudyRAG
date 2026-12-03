import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ChevronDown, Headphones, AudioLines, PanelLeftClose, PanelLeftOpen, PanelRightClose, ListTree, X, Check, ArrowUp, Globe, Mic, Image as ImageIcon, Maximize2, Minimize2, Play } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import useModuleStore from '../store/moduleStore';
import useDocumentStore from '../store/documentStore';
import useSettingsStore from '../store/settingsStore';
import useTutorStore from '../store/tutorStore';
import useCourseStore from '../store/courseStore';
import useGameStore from '../store/gameStore';
import { useSubscription } from '../hooks/useSubscription';
import UpgradeModal from '../components/paywall/UpgradeModal';
import PremiumBadge from '../components/common/PremiumBadge';
import useVoiceInput from '../hooks/useVoiceInput';
import LessonViewer from '../components/learn/LessonViewer';
import QuizSection from '../components/learn/QuizSection';
import OnboardingTutorial from '../components/learn/OnboardingTutorial';
import TutorMessage from '../components/chat/TutorMessage';
import XpPopup from '../components/chat/XpPopup';
import AchievementToast from '../components/chat/AchievementToast';
import FormulaInput from '../components/chat/FormulaInput';
import InputPreview from '../components/chat/InputPreview';
import { getTutorGreeting, sendTutorMessage, streamTutorMessage, prioritizeModule, retryModule } from '../services/moduleService';
import { listDiagrams, getModuleDiagrams, generateDiagramForTopic } from '../services/diagramService';
import { getModuleMedicalResources } from '../services/medicalResourceService';
import api from '../services/api';
import { recordLearningInteraction } from '../services/analyticsService';
import GeminiLiveTeacher from '../components/teach/GeminiLiveTeacher';
import PodcastPlayer from '../components/learn/PodcastPlayer';
import { Segmented, Progress, Spinner, EmptyBlock } from '../components/ui/kit';
import SageMark from '../components/ui/SageMark';
import { Skeleton } from '../components/feedback/Skeleton';
import { docTitle } from '../utils/docDisplay';

const MotionDiv = motion.div;
const DRAWER = { duration: 0.32, ease: [0.32, 0.72, 0, 1] };
const ghostBtn = 'flex h-7 w-7 flex-none items-center justify-center rounded-lg text-gray-500 hover:bg-[#EEF1F5] hover:text-ink';

// Stable reference to avoid Zustand infinite re-render loop
const EMPTY_MESSAGES = [];

export default function Learn() {
  const { documentId: routeDocId } = useParams();
  const [searchParams] = useSearchParams();
  const routeCourseId = searchParams.get('courseId');
  const { modules, currentModule, loading: modulesLoading, generating, bridgeGeneratingModuleId, adaptiveRewritingModuleId, fetchModules, fetchCourseModules, stopPolling, setCurrentModule, regenerateQuestions, markModuleCompleted } = useModuleStore();
  const { documents, fetchDocuments } = useDocumentStore();
  const { courses, fetchCourses } = useCourseStore();
  const { settings, tutorial_completed, setTutorialCompleted } = useSettingsStore();
  const [selectedDocId, setSelectedDocId] = useState(routeDocId || null);
  const [selectedCourseId, setSelectedCourseId] = useState(routeCourseId || null);
  const [viewMode, setViewMode] = useState(routeCourseId ? 'course' : 'document');
  const [showQuiz, setShowQuiz] = useState(false);
  const [regeneratingQuestions, setRegeneratingQuestions] = useState(false);
  const [mobileAssistantOpen, setMobileAssistantOpen] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isTutorOpen, setIsTutorOpen] = useState(() => window.innerWidth >= 1280);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isTutorMaximized, setIsTutorMaximized] = useState(false);
  const [isTeachOpen, setIsTeachOpen] = useState(false);
  const [isPodcastOpen, setIsPodcastOpen] = useState(false);
  const [upgradeModal, setUpgradeModal] = useState(null); // 'teach' | 'games' | 'podcast'
  const { canTeach, canGame, canPodcast } = useSubscription();
  const [moduleStartTime, setModuleStartTime] = useState(null);

  // Set start time when a module is selected
  useEffect(() => {
    if (currentModule) {
      setModuleStartTime(Date.now());
    } else {
      setModuleStartTime(null);
    }
  }, [currentModule?.id]);

  // Track IDs of modules explicitly unlocked this session so they can't re-lock
  const unlockedIdsRef = useRef(new Set());

  // Diagram State
  const [diagrams, setDiagrams] = useState([]);
  const [generatedDiagrams, setGeneratedDiagrams] = useState([]);
  const [generatingDiagram, setGeneratingDiagram] = useState(false);
  const [medicalResources, setMedicalResources] = useState([]);
  const [sectionPodcasts, setSectionPodcasts] = useState([]);
  const [activeSectionPodcast, setActiveSectionPodcast] = useState(null); // { sectionIndex, heading, audioUrl, transcript }

  // Sage Tutor State (persisted in Zustand store across navigations)
  const { getConversation, setGreeting, addMessage, patchMessage, tutorInput, setTutorInput, tutorLoading, setTutorLoading } = useTutorStore();
  const moduleId = currentModule?.id;
  const conversation = useTutorStore(state => moduleId && state.conversations[moduleId] ? state.conversations[moduleId] : null);
  const tutorMessages = conversation?.messages || EMPTY_MESSAGES;
  const greetingLoaded = conversation?.greetingLoaded || false;

  useEffect(() => {
    fetchDocuments();
    fetchCourses();
  }, [fetchDocuments, fetchCourses]);

  useEffect(() => {
    if (viewMode === 'course' && selectedCourseId) {
      setCurrentModule(null); // clear stale module from previous doc/course
      if (fetchCourseModules) fetchCourseModules(selectedCourseId);
      setDiagrams([]);
      setSectionPodcasts([]);
    } else if (selectedDocId) {
      setCurrentModule(null); // clear immediately so board doesn't show old doc's content
      fetchModules(selectedDocId);
      listDiagrams(selectedDocId).then(setDiagrams).catch(() => setDiagrams([]));
      // Fetch section podcasts for this document
      api.get(`/podcast/sections/${selectedDocId}`)
        .then(r => setSectionPodcasts(Array.isArray(r.data) ? r.data : []))
        .catch(() => setSectionPodcasts([]));
    } else {
      setDiagrams([]);
      setSectionPodcasts([]);
      stopPolling();
    }
    return () => stopPolling();
  }, [selectedDocId, selectedCourseId, viewMode, fetchModules, fetchCourseModules, stopPolling, setCurrentModule]);

  // Fetch generated diagrams and medical resources when module changes
  useEffect(() => {
    if (currentModule?.id) {
      getModuleDiagrams(currentModule.id)
        .then(setGeneratedDiagrams)
        .catch(() => setGeneratedDiagrams([]));
      getModuleMedicalResources(currentModule.id)
        .then(setMedicalResources)
        .catch(() => setMedicalResources([]));
    } else {
      setGeneratedDiagrams([]);
      setMedicalResources([]);
    }
  }, [currentModule?.id]);

  // Smart Resume: Auto-select the last opened / first incomplete module
  // whenever modules load for a newly selected document or course.
  useEffect(() => {
    if (!modules?.length) return;
    // Check if the current module actually belongs to the loaded modules list
    const moduleInList = currentModule && modules.some(m => m.id === currentModule.id);
    if (!moduleInList) {
      // Pick the last accessed (highest progress attempts) or first incomplete
      const lastAccessed = modules.reduce((best, m) =>
        (m.progress?.attempts ?? 0) > (best?.progress?.attempts ?? -1) ? m : best
        , null);
      const firstIncomplete = modules.find(m => !m.progress?.completed);
      const pick = lastAccessed?.progress?.attempts > 0 ? lastAccessed : (firstIncomplete || modules[0]);
      if (pick) setCurrentModule(pick);
    }
  }, [modules]);

  // TTS is no longer prefetched on module change.
  //
  // The old prefetch split the module into 800-character chunks and synthesized
  // every one of them through the metered /tts/speak endpoint the moment a module
  // opened — whether or not the student ever pressed play, and again whenever the
  // quiz was toggled. That audio could never be used: playback streams the FULL
  // module text through /tts/speak/stream, so it neither matched the prefetched
  // chunks nor read the cache they populated. The only effect was cost — roughly
  // eight metered calls per module open, which exhausted a Pro tier's entire
  // monthly TTS allowance in about four opens without producing a second of
  // audible audio (and a burst of silent 403s on tiers where TTS is disabled).
  //
  // Synthesis now happens only when the student actually presses play, and the
  // server-side content-addressed cache (services/ttsCache.js) makes every repeat
  // playback of the same text instant and free for every user.

  // Fetch tutor greeting when module changes (skip if already cached in store)
  useEffect(() => {
    if (!currentModule?.id) return;

    const conv = getConversation(currentModule.id);
    if (conv.greetingLoaded) {
      // Already have this greeting cached, don't re-fetch
      return;
    }

    setTutorLoading(true);
    let cancelled = false;

    getTutorGreeting(currentModule.id)
      .then(greeting => {
        if (!cancelled) {
          const text = greeting + "\n\nChallenge: Let's see what you've learned. Are you ready?\n\nVisual: Here's a diagram mapping out these concepts.";
          setGreeting(currentModule.id, text);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setGreeting(currentModule.id, `Hi there! I'm Sage, your AI tutor. I'm here to help you with **${currentModule.title}**. What would you like to know?`);
        }
      })
      .finally(() => { if (!cancelled) setTutorLoading(false); });

    return () => { cancelled = true; };
  }, [currentModule?.id]);

  const handleModuleSelect = (module) => {
    // Clear stale visuals from previous module immediately
    setGeneratedDiagrams([]);
    setMedicalResources([]);
    setCurrentModule(module);
    setShowQuiz(false);

    // Opening a lesson that hasn't been written yet bumps it to the front of the
    // generation queue, so attention decides what gets written next rather than
    // the student waiting on modules they don't care about. The outline text is
    // already showing meanwhile, so there is something to read either way.
    if (module.contentStatus === 'pending') {
      prioritizeModule(module.id).catch(() => { /* queue order is best-effort */ });
    }

    // A module whose generation failed has no worker left to pick it up, so
    // opening it triggers the write directly. Refresh once it lands.
    if (module.contentStatus === 'failed') {
      retryModule(module.id)
        .then(() => { if (selectedDocId) fetchModules(selectedDocId); })
        .catch(() => { /* surfaced by the failed state remaining */ });
    }

    // Track reading interaction (non-blocking)
    recordLearningInteraction('text_explanation', 'view').catch(() => { });
  };

  const handleSectionPodcastClick = (sp) => {
    setActiveSectionPodcast(sp);
    setIsPodcastOpen(true);
  };

  const handleTutorSend = async (messageText) => {
    const text = (messageText || tutorInput).trim();
    if (!text || !currentModule || tutorLoading) return;
    setTutorInput('');

    // Track learning style signals from tutor message keywords (non-blocking)
    const lowerText = text.toLowerCase();
    if (/example|analogy|like|imagine|story/.test(lowerText)) {
      recordLearningInteraction('example_analogy', 'request').catch(() => { });
    } else if (/diagram|chart|visual|draw|picture|image/.test(lowerText)) {
      recordLearningInteraction('diagram', 'request').catch(() => { });
    } else if (/step.by.step|walk.*through|how.*do|practice|try/.test(lowerText)) {
      recordLearningInteraction('step_by_step', 'request').catch(() => { });
    } else if (/quiz|test|question/.test(lowerText)) {
      recordLearningInteraction('quiz', 'request').catch(() => { });
    }

    // Detect game/quiz intent from user message
    if (/\b(quiz me|test me|play.*game|start.*game|challenge me|let'?s play|game time|trivia)\b/i.test(text) && currentModule?.id) {
      addMessage(currentModule.id, { role: 'student', text, timestamp: Date.now() });
      // null = random game type (quiz, matching, fill_blank, speed_round)
      handleGameRequest(currentModule.id, null);
      return;
    }

    // Detect calculator intent
    if (/\b(calculator|calc|compute|calculate)\b/i.test(text) && currentModule?.id) {
      addMessage(currentModule.id, { role: 'student', text, timestamp: Date.now() });
      addMessage(currentModule.id, {
        role: 'tutor',
        text: 'Here\'s a scientific calculator with graphing and unit conversion!',
        blocks: [{ type: 'calculator' }],
        timestamp: Date.now(),
      });
      return;
    }

    // Detect plot/graph intent: "plot y=sin(x)", "graph x^2", "plot sin(x) from -5 to 5"
    const plotMatch = text.match(/^(?:plot|graph)\s+(?:y\s*=\s*)?(.+)/i);
    if (plotMatch && currentModule?.id) {
      addMessage(currentModule.id, { role: 'student', text, timestamp: Date.now() });
      const exprText = plotMatch[1].trim();
      // Parse range if provided: "sin(x) from -5 to 5"
      const rangeMatch = exprText.match(/^(.+?)\s+from\s+([-\d.]+)\s+to\s+([-\d.]+)/i);
      const expression = rangeMatch ? rangeMatch[1].trim() : exprText;
      const xMin = rangeMatch ? parseFloat(rangeMatch[2]) : -10;
      const xMax = rangeMatch ? parseFloat(rangeMatch[3]) : 10;

      // Support multiple expressions: "sin(x), cos(x), tan(x)"
      const expressions = expression.split(',').map(e => e.trim()).filter(Boolean);

      addMessage(currentModule.id, {
        role: 'tutor',
        text: `Here's the graph of ${expressions.length > 1 ? 'these functions' : `y = ${expression}`}:`,
        blocks: [{
          type: 'graph',
          expression: expressions.length === 1 ? expressions[0] : undefined,
          expressions: expressions.length > 1 ? expressions : undefined,
          xMin, xMax,
          title: expressions.length > 1 ? 'Multiple Functions' : `y = ${expression}`,
        }],
        timestamp: Date.now(),
      });
      return;
    }

    const studentMsg = { role: 'student', text, timestamp: Date.now() };
    addMessage(currentModule.id, studentMsg);

    // Grab history BEFORE appending the empty streaming placeholder
    const conv = getConversation(currentModule.id);
    const history = conv.messages.slice(-20).map(m => ({
      role: m.role,
      text: m.text,
    }));

    const streamId = `tutor-stream-${Date.now()}`;
    addMessage(currentModule.id, { role: 'tutor', text: '', _streaming: true, _streamId: streamId, timestamp: Date.now() });
    setTutorLoading(true);

    let receivedTokens = false;
    try {
      let accumulated = '';
      for await (const event of streamTutorMessage(currentModule.id, text, history)) {
        if (event.type === 'text' && event.text) {
          receivedTokens = true;
          accumulated += event.text;
          patchMessage(currentModule.id, streamId, m => ({ ...m, text: accumulated }));
        } else if (event.type === 'done') {
          patchMessage(currentModule.id, streamId, m => ({
            ...m,
            _streaming: false,
            _streamId: undefined,
            webSources: event.webSources || [],
          }));
        } else if (event.type === 'error') {
          throw new Error(event.message || 'Stream error');
        }
      }
    } catch {
      if (!receivedTokens) {
        try {
          const { reply, webSources } = await sendTutorMessage(currentModule.id, text, history);
          patchMessage(currentModule.id, streamId, m => ({
            ...m,
            text: reply,
            webSources: webSources || [],
            _streaming: false,
            _streamId: undefined,
          }));
        } catch {
          patchMessage(currentModule.id, streamId, m => ({
            ...m,
            text: "Sorry, I hit a snag. Could you try asking that again?",
            _streaming: false,
            _streamId: undefined,
          }));
        }
      } else {
        patchMessage(currentModule.id, streamId, m => ({ ...m, _streaming: false, _streamId: undefined }));
      }
    } finally {
      setTutorLoading(false);
    }
  };

  // ─── Game Request Handler ─────────────────────────────────
  const handleGameRequest = async (moduleId, gameType) => {
    if (!moduleId) return;
    if (!canGame) { setUpgradeModal('games'); return; }
    if (tutorLoading) {
      // Don't block game requests — just skip the loading guard
      // Game request while loading, proceeding anyway
    }
    setTutorLoading(true);
    try {
      const gameBlock = await useGameStore.getState().generateGame(moduleId, gameType);
      if (gameBlock) {
        addMessage(moduleId, {
          role: 'tutor',
          text: gameBlock.type === 'speed_round' ? "Lightning round! Answer as fast as you can:" :
            gameBlock.type === 'matching' ? "Match the terms with their definitions:" :
              gameBlock.type === 'fill_blank' ? "Fill in the missing words:" :
                "Let's test your knowledge!",
          blocks: [gameBlock],
          timestamp: Date.now(),
        });
      }
    } catch (err) {
      const errMsg = err?.response?.data?.error || err?.message || '';
      const isOverload = errMsg.includes('high demand') || errMsg.includes('503') || errMsg.includes('try again');
      addMessage(currentModule?.id || moduleId, {
        role: 'tutor',
        text: isOverload
          ? "The AI is a bit overloaded right now: high demand! Give it a few seconds and try again."
          : "Couldn't generate a game right now. Let's try again in a moment!",
        timestamp: Date.now(),
      });
    } finally {
      setTutorLoading(false);
    }
  };

  // ─── Game Complete Handler ──────────────────────────────────
  const handleGameComplete = async (result) => {
    try {
      // Strip the 'type: game_complete' action type — submitResult needs gameType, score, etc.
      const { type: _actionType, ...gameResult } = result;
      const submitResult = await useGameStore.getState().submitResult(gameResult);
      if (submitResult && currentModule?.id) {
        const xpBlock = {
          type: 'xp_summary',
          earned: submitResult.xpEarned || 0,
          total: submitResult.totalXP || 0,
          streak: submitResult.streak || 0,
          newAchievements: submitResult.newAchievements || [],
        };
        addMessage(currentModule.id, {
          role: 'tutor',
          text: submitResult.isPerfect ? "Perfect score! You're crushing it!" :
            result.correct > result.total / 2 ? "Great job! Keep it up!" :
              "Good effort! Practice makes perfect.",
          blocks: [xpBlock],
          timestamp: Date.now(),
        });
        // Refresh stats
        useGameStore.getState().fetchStats();
      }
    } catch {
      // XP submission failed silently
    }
  };

  const handleGenerateDiagram = async (topicOverride) => {
    if (!currentModule || generatingDiagram) return;
    setGeneratingDiagram(true);

    // Show generating feedback in chat
    addMessage(currentModule.id, {
      role: 'tutor',
      text: `Generating a visual for **${topicOverride || currentModule.topic || currentModule.title}**... This may take a moment.`,
      timestamp: Date.now(),
    });

    try {
      const topic = topicOverride || currentModule.topic || currentModule.title;
      const docId = currentModule.documentId || currentModule.document_id || null;
      await generateDiagramForTopic({
        topic,
        moduleId: currentModule.id,
        documentId: docId,
        diagramType: 'auto',
        teachingLevel: settings.teaching_level || 'intermediate',
      });

      // Refresh diagrams list for LessonViewer
      const updated = await getModuleDiagrams(currentModule.id);
      setGeneratedDiagrams(updated);

      // Also show diagram in chat if it has mermaid code
      const newDiagram = updated.find(d => d.status === 'ready' && d.diagramCode);
      if (newDiagram?.diagramCode) {
        addMessage(currentModule.id, {
          role: 'tutor',
          text: `Here's the diagram for **${topic}**:\n\n\`\`\`mermaid\n${newDiagram.diagramCode}\n\`\`\`\n\n${newDiagram.description || ''}`,
          timestamp: Date.now(),
        });
      } else {
        addMessage(currentModule.id, {
          role: 'tutor',
          text: `Visual generated! Check the lesson board to see it.`,
          timestamp: Date.now(),
        });
      }
    } catch {
      addMessage(currentModule.id, {
        role: 'tutor',
        text: "Couldn't generate the visual right now. Please try again in a moment!",
        timestamp: Date.now(),
      });
    } finally {
      setGeneratingDiagram(false);
    }
  };

  const isModuleAccessible = (mod, index) => {
    if (index === 0) return true;
    // If this module was explicitly unlocked during this session, keep it accessible
    if (unlockedIdsRef.current.has(mod.id)) return true;
    // Bridge modules are always accessible if the parent was attempted (not completion-gated)
    if (mod.moduleType === 'bridge') {
      const parentMod = modules.find(m => m.id === mod.parentModuleId);
      return parentMod?.progress?.attempts > 0 || parentMod?.progress?.score != null;
    }
    const prevMod = modules[index - 1];
    return prevMod?.progress?.completed;
  };

  const readyDocs = (documents || []).filter(d => d.status === 'ready');
  const readyCourses = (courses || []).filter(c => c.status === 'ready');
  const hasSource = Boolean(selectedDocId || selectedCourseId);
  const hasModules = (modules || []).length > 0;

  const openTeach = () => (canTeach ? setIsTeachOpen(true) : setUpgradeModal('teach'));
  const openPodcast = () => (canPodcast ? setIsPodcastOpen(true) : setUpgradeModal('podcast'));
  const toggleSage = () => {
    if (window.innerWidth >= 1024) setIsTutorOpen((v) => !v);
    else setMobileAssistantOpen(true);
  };

  const moduleListProps = {
    modules,
    currentModule,
    isModuleAccessible,
    generating,
    bridgeGeneratingModuleId,
    adaptiveRewritingModuleId,
    sectionPodcasts,
  };

  const tutorProps = {
    messages: tutorMessages,
    input: tutorInput,
    setInput: setTutorInput,
    onSend: handleTutorSend,
    loading: tutorLoading,
    greetingLoaded,
    currentModule,
    onDiagramRequest: handleGenerateDiagram,
    onGameRequest: handleGameRequest,
    onGameComplete: handleGameComplete,
  };

  const finishQuiz = () => {
    markModuleCompleted(currentModule.id);
    const safeModules = modules || [];
    const currentIndex = safeModules.findIndex(m => m.id === currentModule.id);
    if (currentIndex < safeModules.length - 1) {
      const nextModule = safeModules[currentIndex + 1];
      unlockedIdsRef.current.add(nextModule.id);
      setCurrentModule(nextModule);
    }
    setShowQuiz(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const startQuiz = async () => {
    // Track quiz start as kinesthetic interaction
    recordLearningInteraction('quiz', 'click').catch(() => { });
    const progress = currentModule.progress;
    if (progress?.attempts > 0 && !progress?.completed) {
      setRegeneratingQuestions(true);
      try {
        await regenerateQuestions(currentModule.id);
      } catch {
        // regeneration failed; the current questions stay in place
      } finally {
        setRegeneratingQuestions(false);
      }
    }
    setShowQuiz(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const currentIndex = (modules || []).findIndex(m => m.id === currentModule?.id);
  const nextTitle = currentIndex > -1 ? modules[currentIndex + 1]?.title : null;

  const sourcePicker = viewMode === 'course'
    ? { value: selectedCourseId, items: readyCourses.map(c => [c.id, c.title]), empty: 'Choose a course', pick: (id) => { setSelectedCourseId(id); setSelectedDocId(null); } }
    : { value: selectedDocId, items: readyDocs.map(d => [d.id, docTitle(d)]), empty: 'Choose a document', pick: (id) => { setSelectedDocId(id); setSelectedCourseId(null); } };

  return (
    <div className="flex flex-1 flex-col gap-4 px-3 pb-7 pt-4 md:px-5">
      <XpPopup />
      <AchievementToast />

      {!tutorial_completed && readyDocs.length > 0 && (
        <OnboardingTutorial onComplete={() => setTutorialCompleted(true)} />
      )}

      <header className="flex flex-wrap items-center gap-2">
        <Link to="/library" className="flex h-8 items-center gap-1.5 rounded-full bg-gray-100 pl-2 pr-3 text-[13px] font-medium text-ink hover:text-ink">
          <ArrowLeft className="h-3.5 w-3.5" />Library
        </Link>
        {hasModules && (
          <button type="button" aria-label="Modules" onClick={() => setIsMobileMenuOpen(true)} className={`${ghostBtn} lg:hidden`}>
            <ListTree className="h-4 w-4" />
          </button>
        )}
        <label className="relative ml-1 flex min-w-0 max-w-[420px] flex-1 items-center md:flex-none">
          <span className="sr-only">{sourcePicker.empty}</span>
          <select
            value={sourcePicker.value || ''}
            onChange={(e) => sourcePicker.pick(e.target.value || null)}
            className="w-full cursor-pointer appearance-none truncate bg-transparent pr-6 text-[15px] font-semibold [field-sizing:content]"
          >
            <option value="">{sourcePicker.empty}</option>
            {sourcePicker.items.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
          </select>
          <ChevronDown className="pointer-events-none absolute right-1 h-3.5 w-3.5 text-gray-400" />
        </label>
        <div className="hidden flex-1 md:block" />
        {readyCourses.length > 0 && (
          <Segmented
            size="sm"
            value={viewMode}
            options={[['document', 'Documents'], ['course', 'Courses']]}
            onChange={(mode) => {
              setViewMode(mode);
              if (mode === 'document') setSelectedCourseId(null);
              else setSelectedDocId(null);
            }}
          />
        )}
        {currentModule && (
          <>
            <button type="button" onClick={openPodcast} className="btn btn-soft !h-8 !text-xs" title="Listen to a podcast episode about this module">
              <Headphones className="h-3.5 w-3.5" />Podcast
              {!canPodcast && <PremiumBadge tier="pro" />}
            </button>
            <button type="button" onClick={openTeach} className="flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full bg-ink pl-3 pr-1 text-xs font-semibold text-white" title={canTeach ? 'Start a live lesson with Sage' : 'Upgrade to Pro to use Teach me'}>
              Teach me
              {!canTeach && <PremiumBadge tier="pro" />}
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-ink"><AudioLines className="h-3.5 w-3.5" /></span>
            </button>
            <button type="button" onClick={toggleSage} title="Toggle Sage" aria-label="Toggle Sage" aria-pressed={isTutorOpen} className={`flex h-8 w-8 items-center justify-center rounded-full text-ink transition-colors ${isTutorOpen ? 'bg-gray-100 lg:bg-sky-100' : 'bg-gray-100'}`}>
              <SageMark size={16} />
            </button>
          </>
        )}
      </header>

      {!hasSource ? (
        <div className="rise">
          <EmptyBlock title="Pick something to study" body="Choose a document above and its lessons open on the board.">
            <Link to="/library" className="btn btn-primary">Open your library</Link>
          </EmptyBlock>
        </div>
      ) : modulesLoading ? (
        <div className="flex gap-5">
          <Skeleton className="hidden h-96 w-[220px] !rounded-2xl lg:block" />
          <Skeleton className="h-[500px] flex-1 !rounded-2xl" />
        </div>
      ) : !hasModules ? (
        generating ? (
          <div className="rise">
            <EmptyBlock title="Writing your lessons" body="This usually takes 15 to 20 seconds. The document is already ready for questions.">
              <Spinner className="text-sky-600" />
              <Link to="/chat" className="btn btn-soft">Chat with it meanwhile</Link>
            </EmptyBlock>
          </div>
        ) : (
          <div className="rise">
            <EmptyBlock title="No lessons came out of this file" body="This happens with scanned PDFs that have no readable text. Upload a text-based PDF or paste the content as a .txt file.">
              <Link to="/chat" className="btn btn-soft">Chat with the document</Link>
              <Link to="/library/new" className="btn btn-primary">Upload again</Link>
            </EmptyBlock>
          </div>
        )
      ) : (
        <div className="flex items-start gap-5">
          {isSidebarOpen ? (
            <aside className="sticky top-7 hidden max-h-[calc(100vh-56px)] w-[220px] flex-none flex-col gap-3.5 overflow-y-auto lg:flex">
              <div className="-mb-1.5 flex items-center justify-between pl-1">
                <span className="text-[13px] font-semibold">Modules</span>
                <button type="button" title="Collapse modules" aria-label="Collapse modules" onClick={() => setIsSidebarOpen(false)} className={ghostBtn}>
                  <PanelLeftClose className="h-4 w-4" />
                </button>
              </div>
              <ModuleList {...moduleListProps} handleModuleSelect={handleModuleSelect} onSectionPodcastClick={handleSectionPodcastClick} />
            </aside>
          ) : (
            <aside className="sticky top-7 hidden max-h-[calc(100vh-56px)] w-9 flex-none flex-col items-center gap-1.5 overflow-y-auto py-0.5 lg:flex">
              <button type="button" title="Show modules" aria-label="Show modules" onClick={() => setIsSidebarOpen(true)} className={ghostBtn}>
                <PanelLeftOpen className="h-4 w-4" />
              </button>
              <span className="my-0.5 h-px w-5 flex-none bg-[#EEF1F5]" />
              {modules.map((mod, i) => {
                const accessible = isModuleAccessible(mod, i);
                return (
                  <button key={mod.id} type="button" title={mod.title} disabled={!accessible} onClick={() => handleModuleSelect(mod)} className="flex-none">
                    <ModuleDot mod={mod} index={i} accessible={accessible} active={currentModule?.id === mod.id} />
                  </button>
                );
              })}
            </aside>
          )}

          <section className="min-w-0 flex-1 pb-3">
            {!currentModule ? (
              <EmptyBlock title="Choose a lesson" body="Pick a module on the left to start learning on the board." />
            ) : showQuiz ? (
              <QuizSection
                module={currentModule}
                startTime={moduleStartTime}
                onComplete={finishQuiz}
                onBack={() => { setShowQuiz(false); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
              />
            ) : (
              <LessonViewer
                key={currentModule.id}
                module={currentModule}
                displayNumber={
                  currentModule?.isIntro
                    ? null
                    : (modules || []).filter(m => !m.isIntro).findIndex(m => m.id === currentModule?.id) + 1
                }
                diagrams={diagrams.filter(d => d.status === 'ready')}
                teachingLevel={settings.teaching_level || 'intermediate'}
                generatedDiagrams={generatedDiagrams}
                onGenerateDiagram={handleGenerateDiagram}
                generatingDiagram={generatingDiagram}
                medicalResources={medicalResources}
                onStartQuiz={startQuiz}
                regeneratingQuestions={regeneratingQuestions}
                nextTitle={nextTitle}
              />
            )}
          </section>

          {isTutorOpen && (
            <aside
              className={`fade hidden flex-col overflow-hidden rounded-[18px] border border-line bg-white lg:flex ${isTutorMaximized
                ? 'fixed bottom-3 right-3 top-3 z-40 w-[620px] shadow-[0_24px_60px_rgba(11,18,32,0.22)]'
                : 'sticky top-7 h-[calc(100vh-56px)] w-[300px] flex-none'}`}
            >
              <TutorChat
                {...tutorProps}
                isMaximized={isTutorMaximized}
                onMaximize={() => setIsTutorMaximized((v) => !v)}
                onClose={() => { setIsTutorOpen(false); setIsTutorMaximized(false); }}
              />
            </aside>
          )}
        </div>
      )}

      {upgradeModal && <UpgradeModal feature={upgradeModal} onClose={() => setUpgradeModal(null)} />}

      <GeminiLiveTeacher
        isOpen={isTeachOpen}
        onClose={() => setIsTeachOpen(false)}
        moduleTitle={currentModule?.title || ''}
        moduleTopic={currentModule?.topic || ''}
        content={currentModule?.content || ''}
        teachingLevel={settings.teaching_level || 'intermediate'}
        contextLabel={currentModule ? `Module ${(currentModule.orderIndex ?? 0) + 1}: ${currentModule.title}` : ''}
        documentId={selectedDocId}
        moduleId={currentModule?.id}
      />

      <PodcastPlayer
        isOpen={isPodcastOpen}
        onClose={() => { setIsPodcastOpen(false); setActiveSectionPodcast(null); }}
        moduleTitle={currentModule?.title || ''}
        moduleTopic={currentModule?.topic || ''}
        content={currentModule?.content || ''}
        documentId={selectedDocId}
        moduleId={currentModule?.id}
        teachingLevel={settings.teaching_level || 'intermediate'}
        activeSectionPodcast={activeSectionPodcast}
      />

      <AnimatePresence>
        {isMobileMenuOpen && (
          <>
            <MotionDiv initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setIsMobileMenuOpen(false)} className="fixed inset-0 z-[60] bg-ink/30" />
            <MotionDiv initial={{ transform: 'translateX(-100%)' }} animate={{ transform: 'translateX(0%)' }} exit={{ transform: 'translateX(-100%)' }} transition={DRAWER} className="fixed inset-y-0 left-0 z-[70] flex w-[280px] flex-col bg-white">
              <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
                <h2 className="text-sm font-semibold">Modules</h2>
                <button type="button" aria-label="Close modules" onClick={() => setIsMobileMenuOpen(false)} className={ghostBtn}><X className="h-4 w-4" /></button>
              </div>
              <div className="flex flex-1 flex-col gap-3.5 overflow-y-auto p-3">
                <ModuleList
                  {...moduleListProps}
                  handleModuleSelect={(mod) => { handleModuleSelect(mod); setIsMobileMenuOpen(false); }}
                  onSectionPodcastClick={(sp) => { handleSectionPodcastClick(sp); setIsMobileMenuOpen(false); }}
                />
              </div>
            </MotionDiv>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {mobileAssistantOpen && (
          <>
            <MotionDiv initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMobileAssistantOpen(false)} className="fixed inset-0 z-[60] bg-ink/30 lg:hidden" />
            <MotionDiv initial={{ transform: 'translateY(100%)' }} animate={{ transform: 'translateY(0%)' }} exit={{ transform: 'translateY(100%)' }} transition={DRAWER} className="fixed inset-x-0 bottom-0 z-[70] flex h-[82vh] flex-col overflow-hidden rounded-t-sheet bg-white lg:hidden">
              <TutorChat {...tutorProps} onClose={() => setMobileAssistantOpen(false)} />
            </MotionDiv>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

function ModuleDot({ mod, index, accessible, active }) {
  const done = mod.progress?.completed;
  const tone = done
    ? 'bg-sky-500 text-white'
    : active
      ? 'bg-ink text-white'
      : accessible
        ? 'bg-white text-ink shadow-[inset_0_0_0_1.5px_#C5CCD6]'
        : 'bg-white text-[#A9B3C4] shadow-[inset_0_0_0_1.5px_#DDE3EA]';
  return (
    <span className={`flex h-5 w-5 flex-none items-center justify-center rounded-full text-[10px] font-bold transition-colors ${tone}`}>
      {done ? <Check className="h-3 w-3" strokeWidth={3} /> : mod.moduleType === 'bridge' ? '↺' : mod.isIntro ? '•' : index + 1}
    </span>
  );
}

function Notice({ children }) {
  return (
    <div className="rise flex items-start gap-2.5 rounded-xl bg-sky-50 px-3 py-2.5 text-xs text-sky-800">
      <Spinner className="mt-px flex-none" />
      <span>{children}</span>
    </div>
  );
}

function moduleNote(mod, accessible) {
  if (mod.contentStatus === 'failed') return 'Failed. Open to retry';
  if (mod.contentStatus === 'pending' || mod.contentStatus === 'writing') return 'Writing…';
  if (mod.moduleType === 'bridge') return 'Review, added for you';
  if (!accessible) return 'Locked';
  if ((mod.version || 1) > 1) return `Rewritten for you, v${mod.version}`;
  if (mod.progress?.completed) return 'Complete';
  return mod.progress?.attempts ? 'In progress' : 'Ready';
}

function ModuleList({ modules, currentModule, isModuleAccessible, handleModuleSelect, generating, bridgeGeneratingModuleId, adaptiveRewritingModuleId, sectionPodcasts, onSectionPodcastClick }) {
  const total = (modules || []).length;
  const done = (modules || []).filter(m => m.progress?.completed).length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const groups = Object.entries(
    (modules || []).reduce((acc, mod) => {
      const topic = mod.topic || 'General';
      (acc[topic] ||= []).push(mod);
      return acc;
    }, {})
  );

  return (
    <>
      <div className="flex flex-col gap-1.5 px-1">
        <div className="flex justify-between text-xs">
          <span className="font-semibold">{done} of {total} complete</span>
          <span className="text-gray-500">{pct}%</span>
        </div>
        <Progress value={pct} />
      </div>

      {generating && <Notice>Writing more modules. {total} so far.</Notice>}
      {bridgeGeneratingModuleId && <Notice>Sage is building a review module.</Notice>}
      {adaptiveRewritingModuleId && <Notice>Sage is rewriting this lesson to fit how you learn.</Notice>}

      {groups.map(([topic, topicModules], idx) => {
        const sp = (sectionPodcasts || []).find(p => p.section_index === idx);
        return (
          <div key={topic} className="flex flex-col gap-0.5">
            <div className="px-2 pb-1 text-[11px] text-gray-400">{topic}</div>
            {topicModules.map((mod) => {
              const globalIndex = (modules || []).findIndex(m => m.id === mod.id);
              const accessible = isModuleAccessible(mod, globalIndex);
              const active = currentModule?.id === mod.id;
              const writing = mod.contentStatus === 'pending' || mod.contentStatus === 'writing';
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => accessible && handleModuleSelect(mod)}
                  disabled={!accessible}
                  aria-current={active ? 'true' : undefined}
                  title={mod.regenReason ? `Rewritten for you: ${mod.regenReason}` : undefined}
                  className={`flex w-full items-center gap-2.5 rounded-[10px] p-2 text-left transition-colors disabled:cursor-default ${active ? 'bg-gray-100' : accessible ? 'hover:bg-gray-50' : ''}`}
                >
                  <ModuleDot mod={mod} index={globalIndex} accessible={accessible} active={active} />
                  <span className="min-w-0 flex-1">
                    <span className={`block text-[13px] leading-tight ${active ? 'font-semibold' : 'font-medium'} ${accessible ? '' : 'text-gray-400'}`}>{mod.title}</span>
                    <span className={`mt-px block text-[11px] ${mod.contentStatus === 'failed' ? 'text-danger' : writing ? 'text-sky-700' : 'text-gray-400'}`}>{moduleNote(mod, accessible)}</span>
                  </span>
                </button>
              );
            })}

            {sp && (
              <button
                type="button"
                onClick={() => sp.status === 'ready' && onSectionPodcastClick(sp)}
                disabled={sp.status !== 'ready'}
                className="mt-1 flex items-center gap-2 rounded-[10px] px-2 py-1.5 text-left text-xs enabled:hover:bg-gray-50 disabled:text-gray-400"
              >
                <span className="flex h-[22px] w-[22px] flex-none items-center justify-center rounded-full bg-gray-100">
                  {sp.status === 'generating' ? <Spinner /> : <Play className="ml-px h-2.5 w-2.5" />}
                </span>
                <span className="truncate">
                  Section podcast
                  {sp.duration_secs ? ` · ${Math.max(1, Math.round(sp.duration_secs / 60))} min` : sp.status === 'generating' ? ' · writing…' : ''}
                </span>
              </button>
            )}
          </div>
        );
      })}
    </>
  );
}

const QUICK_ACTIONS = ["I'm confused about this", 'Give me an example', 'Quiz me on this', 'Challenge me', 'Calculator'];

function TutorChat({ messages, input, setInput, onSend, loading, greetingLoaded, currentModule, isMaximized, onMaximize, onClose, onDiagramRequest, onGameRequest, onGameComplete }) {
  const messagesEndRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const fileInputRef = useRef(null);
  const chatTextareaRef = useRef(null);
  const [isPhotoActive, setIsPhotoActive] = useState(false);
  const [isWebSearchEnabled, setIsWebSearchEnabled] = useState(false);

  const a11ySettings = useSettingsStore(state => state.settings);
  const voiceInputEnabled = a11ySettings?.a11y_voice_input === 'true';
  const { isListening: isVoiceListening, isSupported: isVoiceSupported, toggle: voiceToggle } = useVoiceInput({
    onTranscript: (text) => setInput(prev => prev + ' ' + text)
  });

  const handleFormulaInsert = (text, cursorOffset) => {
    const textarea = chatTextareaRef.current;
    if (!textarea) {
      setInput(prev => prev + text);
      return;
    }
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const newValue = input.substring(0, start) + text + input.substring(end);
    setInput(newValue);
    const pos = cursorOffset ? start + text.length + cursorOffset : start + text.length;
    setTimeout(() => {
      textarea.selectionStart = textarea.selectionEnd = pos;
      textarea.focus();
    }, 0);
  };

  const triggerFileUpload = () => fileInputRef.current?.click();
  const handleFileChange = (e) => {
    if (e.target.files?.length > 0) {
      setIsPhotoActive(true);
      // In a real app, we'd process the file here
    }
  };

  useEffect(() => {
    // Scroll only the message list; scrollIntoView would move the whole page
    const list = scrollContainerRef.current;
    list?.scrollTo({ top: list.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  const showChips = greetingLoaded && messages.length <= 1;
  const toolTone = (on) => `flex h-7 min-w-7 items-center justify-center gap-1 rounded-lg px-1.5 text-[11px] font-semibold transition-colors disabled:opacity-40 ${on ? 'bg-sky-50 text-sky-700' : 'text-gray-400 hover:bg-gray-100 hover:text-gray-700'}`;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2.5 border-b border-gray-100 px-3.5 py-3">
        <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-ink text-white"><SageMark size={15} /></span>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-semibold">Sage</div>
          <div className="truncate text-[11px] text-gray-500">{currentModule ? `Tutoring ${currentModule.title}` : 'Select a module'}</div>
        </div>
        {onMaximize && (
          <button type="button" onClick={onMaximize} title={isMaximized ? 'Minimize' : 'Maximize'} aria-label={isMaximized ? 'Minimize' : 'Maximize'} className={ghostBtn}>
            {isMaximized ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        )}
        <button type="button" onClick={onClose} title="Hide Sage" aria-label="Hide Sage" className={ghostBtn}>
          <PanelRightClose className="h-4 w-4" />
        </button>
      </div>

      <div ref={scrollContainerRef} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3.5">
        {!greetingLoaded && <span className="shimmer text-[13px]">Sage is reading this lesson…</span>}

        {messages.map((msg, i) => (
          <TutorMessage
            key={i}
            msg={msg}
            isCompact={!isMaximized}
            onAction={(action) => {
              if (action.type === 'quiz_answer') {
                onSend(action.answer);
              } else if (action.type === 'diagram_request') {
                onDiagramRequest?.(action.title);
              } else if (action.type === 'quiz_request' || action.type === 'game_request') {
                if (currentModule?.id) onGameRequest?.(currentModule.id, null);
              } else if (action.type === 'game_complete') {
                onGameComplete?.(action);
              }
            }}
          />
        ))}

        {showChips && (
          <div className="stagger flex flex-wrap gap-1">
            {QUICK_ACTIONS.map((action) => (
              <button key={action} type="button" onClick={() => onSend(action)} disabled={loading} className="h-7 whitespace-nowrap rounded-full border border-gray-200 bg-white px-2.5 text-xs text-gray-700 transition-colors hover:border-sky-300 hover:text-sky-700 disabled:opacity-50">
                {action}
              </button>
            ))}
          </div>
        )}

        {loading && messages.length > 0 && <span className="shimmer text-[13px]" role="status">Thinking…</span>}
        <div ref={messagesEndRef} />
      </div>

      <form className="border-t border-gray-100 p-2.5" onSubmit={(e) => { e.preventDefault(); onSend(); }}>
        <div className="rounded-[18px] border border-gray-200 transition-colors focus-within:border-sky-300">
          <InputPreview text={input} />
          <div className="flex items-end gap-1.5 py-1 pl-3 pr-1">
            <textarea
              ref={chatTextareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && input.trim() && !loading) {
                  e.preventDefault();
                  onSend();
                }
              }}
              placeholder={currentModule ? 'Ask about this module' : 'Select a module first'}
              aria-label="Message Sage"
              disabled={loading || !currentModule}
              rows={1}
              className="max-h-[100px] min-h-[28px] flex-1 resize-none bg-transparent py-1 text-[13px] outline-none [field-sizing:content] focus-visible:outline-none disabled:opacity-50"
            />
            <button type="submit" aria-label="Send" disabled={!input.trim() || loading || !currentModule} className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-ink text-white disabled:opacity-30">
              <ArrowUp className="h-3.5 w-3.5" strokeWidth={2.5} />
            </button>
          </div>
        </div>
        <div className="mt-1 flex items-center gap-0.5">
          <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" accept="image/*" />
          <button type="button" onClick={triggerFileUpload} title="Add image" aria-label="Add image" disabled={!currentModule} className={toolTone(isPhotoActive)}>
            <ImageIcon className="h-3.5 w-3.5" />{isPhotoActive && 'Loaded'}
          </button>
          <button type="button" onClick={() => setIsWebSearchEnabled(!isWebSearchEnabled)} title="Web search" aria-label="Web search" aria-pressed={isWebSearchEnabled} disabled={!currentModule} className={toolTone(isWebSearchEnabled)}>
            <Globe className="h-3.5 w-3.5" />{isWebSearchEnabled && 'Web'}
          </button>
          {currentModule && <FormulaInput textareaRef={chatTextareaRef} onInsert={handleFormulaInsert} />}
          {voiceInputEnabled && isVoiceSupported && (
            <button type="button" onClick={voiceToggle} title={isVoiceListening ? 'Stop listening' : 'Voice input'} aria-label="Voice input" disabled={!currentModule} className={toolTone(isVoiceListening)}>
              <Mic className="h-3.5 w-3.5" />{isVoiceListening && 'Listening'}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
