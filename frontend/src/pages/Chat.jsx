import { useState, useRef, useEffect, useCallback, memo } from 'react';
import { ArrowUp, Globe, Plus, ChevronDown, Image as ImageIcon, Mic, History, PanelLeftClose, PanelLeftOpen, X, AudioLines, FileText } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import * as chatService from '../services/chatService';
import useDocumentStore from '../store/documentStore';
import useGameStore from '../store/gameStore';
import useSettingsStore from '../store/settingsStore';
import useVoiceInput from '../hooks/useVoiceInput';
import TutorMessage from '../components/chat/TutorMessage';
import XpBar from '../components/chat/XpBar';
import XpPopup from '../components/chat/XpPopup';
import AchievementToast from '../components/chat/AchievementToast';
import FormulaInput from '../components/chat/FormulaInput';
import InputPreview from '../components/chat/InputPreview';
import { ChatInput } from '@/components/ui/chat-input';
import GeminiLiveTeacher from '../components/teach/GeminiLiveTeacher';
import { useSubscription } from '../hooks/useSubscription';
import UpgradeModal from '../components/paywall/UpgradeModal';
import PremiumBadge from '../components/common/PremiumBadge';
import SageMark from '../components/ui/SageMark';
import { docTitle } from '../utils/docDisplay';
import {
  appendMessageToChatSession,
  createChatSession,
  hydrateChatSessions,
  loadActiveChatSessionId,
  loadStoredChatSessions,
  replaceMessageInChatSession,
  resolveActiveChatSessionId,
  saveActiveChatSessionId,
  saveStoredChatSessions,
  upsertChatSession,
} from '../utils/chatSessions';

const MotionAside = motion.aside;
const MotionDiv = motion.div;
const EASE = [0.23, 1, 0.32, 1];

const CHIPS = ['Quiz me', 'Calculator', 'Plot sin(x)', 'Simulate a projectile', 'Challenge me'];

const iconBtn = 'flex h-[30px] min-w-[30px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition-colors';
const toolTone = (on) => (on ? 'bg-sky-50 text-sky-700' : 'text-gray-400 hover:bg-gray-100 hover:text-gray-700');
const ghostBtn = 'flex h-7 w-7 flex-none items-center justify-center rounded-lg text-gray-500 hover:bg-[#EEF1F5] hover:text-ink';

function sessionGroup(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Earlier';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return 'Earlier';
}

// Outside Chat so it is not re-created on every keystroke
const HistoryList = memo(function HistoryList({ sessions, documents, activeSessionId, onSelect }) {
  const visible = (sessions || []).filter((s) => s.messages?.length > 0 || s.id === activeSessionId);
  if (!visible.length) return <p className="px-2.5 py-2 text-xs text-gray-400">Your chats will show up here.</p>;

  const nameFor = (id) => {
    const doc = (documents || []).find((d) => d.id === id);
    return doc ? docTitle(doc) : 'All documents';
  };

  return ['Today', 'Yesterday', 'Earlier'].map((label) => {
    const rows = visible.filter((s) => sessionGroup(s.updatedAt) === label);
    if (!rows.length) return null;
    return (
      <div key={label} className="flex flex-col gap-0.5 pb-2">
        <span className="px-2.5 pb-1 pt-1.5 text-[11px] text-gray-400">{label}</span>
        {rows.map((session) => {
          const on = session.id === activeSessionId;
          return (
            <button
              key={session.id}
              type="button"
              aria-current={on ? 'true' : undefined}
              onClick={() => onSelect(session.id)}
              className={`rounded-[10px] px-2.5 py-2 text-left transition-colors ${on ? 'bg-white shadow-[0_0_0_1px_#E6EAF0]' : 'hover:bg-[#EEF1F5]'}`}
            >
              <span className={`block truncate text-[13px] ${on ? 'font-semibold' : ''}`}>{session.title}</span>
              <span className="mt-0.5 block truncate text-[11px] text-gray-400">{nameFor(session.documentId)}</span>
            </button>
          );
        })}
      </div>
    );
  });
});

function Sources({ sources, open, onToggle }) {
  return (
    <div className="mt-2 flex flex-col gap-1.5 pl-10">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex h-7 items-center gap-1.5 self-start rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-semibold text-gray-500 hover:text-ink">
        <FileText className="h-3.5 w-3.5" />
        {sources.length} source{sources.length === 1 ? '' : 's'}
        <ChevronDown className={`h-3 w-3 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="stagger grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-1.5">
          {sources.map((src, i) => (
            <div key={i} className="rounded-[10px] bg-gray-50 px-3 py-2.5 text-xs leading-normal">
              <div className="font-semibold">{i + 1} · {src.documentName}</div>
              <div className="mt-0.5 text-gray-500">“{src.excerpt}”</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Chat() {
  const { documents, fetchDocuments } = useDocumentStore();
  // Use tutor-style messages: { role, text, blocks?, webSources?, timestamp }
  const [chatSessions, setChatSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [selectedDocId, setSelectedDocId] = useState('');
  const [expandedSources, setExpandedSources] = useState({});
  const [isWebSearchEnabled, setIsWebSearchEnabled] = useState(false);
  const [isPhotoActive, setIsPhotoActive] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(true);
  const [isTeachOpen, setIsTeachOpen] = useState(false);
  const [selectedTeachDocId, setSelectedTeachDocId] = useState(null);
  const [showTeachDocPicker, setShowTeachDocPicker] = useState(false);
  const [showTeachUpgrade, setShowTeachUpgrade] = useState(false);
  const { canTeach } = useSubscription();
  const [lastMessageTime, setLastMessageTime] = useState(Date.now());
  const voiceInputEnabled = useSettingsStore(state => state.settings.a11y_voice_input === 'true');
  const { isListening: isVoiceListening, isSupported: isVoiceSupported, toggle: voiceToggle } = useVoiceInput({
    onTranscript: (text) => setInput(prev => prev + (prev ? ' ' : '') + text),
  });
  const messagesEndRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const fileInputRef = useRef(null);
  const chatTextareaRef = useRef(null);
  const teachPickerRef = useRef(null);

  const activeSession = chatSessions.find(session => session.id === activeSessionId) || null;
  const messages = activeSession?.messages || [];

  useEffect(() => {
    let cancelled = false;

    fetchDocuments();

    const initializeSessions = (legacyHistory = []) => {
      const nextSessions = hydrateChatSessions({
        storedSessions: loadStoredChatSessions(),
        legacyHistory,
      });
      const nextActiveSessionId = resolveActiveChatSessionId(
        nextSessions,
        loadActiveChatSessionId(),
      );

      if (cancelled) return;

      setChatSessions(nextSessions);
      setActiveSessionId(nextActiveSessionId);

      const nextActiveSession = nextSessions.find(session => session.id === nextActiveSessionId);
      setSelectedDocId(nextActiveSession?.documentId || '');
    };

    chatService.getChatHistory()
      .then(data => initializeSessions(Array.isArray(data) ? data : []))
      .catch(() => initializeSessions());

    return () => {
      cancelled = true;
    };
  }, [fetchDocuments]);

  useEffect(() => {
    // Scroll only the message list; scrollIntoView would move the whole page
    const list = scrollContainerRef.current;
    list?.scrollTo({ top: list.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    if (chatSessions.length === 0) return;
    saveStoredChatSessions(chatSessions);
  }, [chatSessions]);

  useEffect(() => {
    saveActiveChatSessionId(activeSessionId);
  }, [activeSessionId]);

  // Close teach doc picker when clicking outside
  useEffect(() => {
    if (!showTeachDocPicker) return;
    const handleClickOutside = (e) => {
      if (teachPickerRef.current && !teachPickerRef.current.contains(e.target)) {
        setShowTeachDocPicker(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showTeachDocPicker]);

  useEffect(() => {
    if (!activeSessionId) return;

    setChatSessions(prev => {
      const currentSession = prev.find(session => session.id === activeSessionId);
      if (!currentSession) return prev;

      const nextDocumentId = selectedDocId || null;
      if (currentSession.documentId === nextDocumentId) {
        return prev;
      }

      return upsertChatSession(prev, {
        ...currentSession,
        documentId: nextDocumentId,
      });
    });
  }, [activeSessionId, selectedDocId]);

  const readyDocs = (documents || []).filter(d => d.status === 'ready');

  // ─── Add message helper ────────────────────────────────────
  const ensureActiveSession = useCallback(() => {
    if (activeSessionId) {
      return activeSessionId;
    }

    const nextSession = createChatSession();
    setChatSessions(prev => upsertChatSession(prev, nextSession));
    setActiveSessionId(nextSession.id);
    return nextSession.id;
  }, [activeSessionId]);

  const updateSession = useCallback((sessionId, updater) => {
    setChatSessions(prev => {
      const existingSession = prev.find(session => session.id === sessionId)
        || createChatSession({ id: sessionId, documentId: selectedDocId || null });
      return upsertChatSession(prev, updater(existingSession));
    });
  }, [selectedDocId]);

  const addMessage = useCallback((msg, sessionId = activeSessionId || ensureActiveSession()) => {
    updateSession(sessionId, session => appendMessageToChatSession(
      {
        ...session,
        documentId: selectedDocId || session.documentId || null,
      },
      { ...msg, timestamp: msg.timestamp || Date.now() },
    ));
  }, [activeSessionId, ensureActiveSession, selectedDocId, updateSession]);

  const patchMessage = useCallback((sessionId, predicate, updater) => {
    updateSession(sessionId, session => replaceMessageInChatSession(session, predicate, updater));
  }, [updateSession]);

  const handleSelectSession = useCallback((sessionId) => {
    const nextSession = chatSessions.find(session => session.id === sessionId);
    setActiveSessionId(sessionId);
    setSelectedDocId(nextSession?.documentId || '');
    setExpandedSources({});
  }, [chatSessions]);

  // ─── Game request handler ──────────────────────────────────
  const handleGameRequest = async (gameType, sessionId = activeSessionId || ensureActiveSession()) => {
    if (loading) return;
    if (!selectedDocId) {
      addMessage({ role: 'tutor', text: 'Please select a document first so I can generate a game from your study materials!' }, sessionId);
      return;
    }

    setLoading(true);
    try {
      // Get modules for the selected document to pick one
      const { default: api } = await import('../services/api');
      const { data } = await api.get('/modules', { params: { documentId: selectedDocId } });
      const modules = data.modules || [];
      if (modules.length === 0) {
        addMessage({ role: 'tutor', text: 'No modules found for this document yet. Upload a document and wait for processing to complete!' }, sessionId);
        return;
      }

      // Pick a random module
      const randomModule = modules[Math.floor(Math.random() * modules.length)];
      const gameBlock = await useGameStore.getState().generateGame(randomModule.id, gameType);

      if (gameBlock) {
        addMessage({
          role: 'tutor',
          text: gameBlock.type === 'speed_round' ? "Lightning round! Answer as fast as you can:" :
            gameBlock.type === 'matching' ? "Match the terms with their definitions:" :
              gameBlock.type === 'fill_blank' ? "Fill in the missing words:" :
                "Let's test your knowledge!",
          blocks: [gameBlock],
        }, sessionId);
      }
    } catch (err) {
      const errMsg = err?.response?.data?.error || err?.message || '';
      const isOverload = errMsg.includes('high demand') || errMsg.includes('503');
      addMessage({
        role: 'tutor',
        text: isOverload
          ? "The AI is experiencing high demand right now. Try again in a few seconds!"
          : "Couldn't generate a game right now. Try again in a moment!",
      }, sessionId);
    } finally {
      setLoading(false);
    }
  };

  // ─── Game complete handler ─────────────────────────────────
  const handleGameComplete = async (result, sessionId = activeSessionId || ensureActiveSession()) => {
    try {
      const { type: _actionType, ...gameResult } = result;
      const submitResult = await useGameStore.getState().submitResult(gameResult);
      if (submitResult) {
        addMessage({
          role: 'tutor',
          text: submitResult.isPerfect ? "Perfect score!" :
            gameResult.correct > gameResult.total / 2 ? "Great job!" : "Good effort! Keep practicing.",
          blocks: [{
            type: 'xp_summary',
            earned: submitResult.xpEarned || 0,
            total: submitResult.totalXP || 0,
            streak: submitResult.streak || 0,
            newAchievements: submitResult.newAchievements || [],
          }],
        }, sessionId);
        useGameStore.getState().fetchStats();
      }
    } catch { /* silent */ }
  };

  // ─── Diagram generation handler ─────────────────────────────
  const handleDiagramRequest = async (topic, sessionId = activeSessionId || ensureActiveSession()) => {
    if (loading) return;
    if (!selectedDocId) {
      addMessage({ role: 'tutor', text: 'Select a document first so I can generate a diagram from your study materials!' }, sessionId);
      return;
    }

    setLoading(true);
    addMessage({ role: 'tutor', text: `Generating a visual for **${topic || 'this topic'}**... This may take a moment.` }, sessionId);

    try {
      const { default: api } = await import('../services/api');
      // Get modules to find a relevant one
      const { data } = await api.get('/modules', { params: { documentId: selectedDocId } });
      const modules = data.modules || [];
      if (modules.length === 0) {
        addMessage({ role: 'tutor', text: 'No modules found for this document yet.' }, sessionId);
        return;
      }

      // Find a module matching the topic, or pick first
      const targetModule = (topic
        ? modules.find(m => m.title?.toLowerCase().includes(topic.toLowerCase()) || m.topic?.toLowerCase().includes(topic.toLowerCase()))
        : null) || modules[0];

      const { generateDiagramForTopic, getModuleDiagrams } = await import('../services/diagramService');
      await generateDiagramForTopic({
        topic: topic || targetModule.topic || targetModule.title,
        moduleId: targetModule.id,
        documentId: selectedDocId,
        diagramType: 'auto',
        teachingLevel: 'intermediate',
      }, sessionId);

      const diagrams = await getModuleDiagrams(targetModule.id);
      const newDiagram = diagrams.find(d => d.status === 'ready' && d.diagramCode);
      if (newDiagram?.diagramCode) {
        addMessage({
          role: 'tutor',
          text: `Here's the diagram for **${topic || targetModule.topic}**:\n\n\`\`\`mermaid\n${newDiagram.diagramCode}\n\`\`\`\n\n${newDiagram.description || ''}`,
        }, sessionId);
      } else {
        addMessage({ role: 'tutor', text: 'Visual generated! It may take a moment to render. Check back shortly.' }, sessionId);
      }
    } catch {
      addMessage({ role: 'tutor', text: "Couldn't generate the visual right now. Please try again in a moment!" }, sessionId);
    } finally {
      setLoading(false);
    }
  };

  // ─── Simulation request handler ──────────────────────────────
  const handleSimulationRequest = async (query, sessionId = activeSessionId || ensureActiveSession()) => {
    setLoading(true);
    try {
      const { generateSimulationParams } = await import('../services/simulationService');
      const result = await generateSimulationParams(query, null, selectedDocId || null);
      if (result?.simulationId) {
        addMessage({
          role: 'tutor',
          text: result.explanation || `Here's an interactive **${result.title || result.simulationId}** simulation:`,
          blocks: [{
            type: 'simulation',
            simulationId: result.simulationId,
            params: result.params || {},
            suggestedExperiment: result.suggestedExperiment || null,
          }],
        }, sessionId);
      } else {
        // Fallback — pick a simulation based on keyword matching
        const simMap = {
          projectile: { id: 'projectile_motion', title: 'Projectile Motion' },
          pendulum: { id: 'pendulum', title: 'Pendulum' },
          spring: { id: 'spring_mass', title: 'Spring-Mass System' },
          collision: { id: 'collision', title: '1D Collision' },
        };
        const match = Object.entries(simMap).find(([kw]) => query.toLowerCase().includes(kw));
        const sim = match ? match[1] : simMap.projectile;
        addMessage({
          role: 'tutor',
          text: `Here's an interactive **${sim.title}** simulation! Adjust the parameters and press Play.`,
          blocks: [{ type: 'simulation', simulationId: sim.id, params: {} }],
        }, sessionId);
      }
    } catch {
      // Fallback without backend
      const simMap = {
        projectile: { id: 'projectile_motion', title: 'Projectile Motion' },
        pendulum: { id: 'pendulum', title: 'Pendulum' },
        spring: { id: 'spring_mass', title: 'Spring-Mass System' },
        collision: { id: 'collision', title: '1D Collision' },
      };
      const match = Object.entries(simMap).find(([kw]) => query.toLowerCase().includes(kw));
      const sim = match ? match[1] : simMap.projectile;
      addMessage({
        role: 'tutor',
        text: `Here's an interactive **${sim.title}** simulation! Adjust the parameters and press Play.`,
        blocks: [{ type: 'simulation', simulationId: sim.id, params: {} }],
      }, sessionId);
    } finally {
      setLoading(false);
    }
  };

  // ─── Formula insert handler ────────────────────────────────
  const handleFormulaInsert = (text) => {
    setInput(prev => prev + text);
  };

  // ─── Main send handler ─────────────────────────────────────
  const handleSend = async (text) => {
    const query = (text || input).trim();
    if (!query || loading) return;
    setInput('');
    const sessionId = activeSessionId || ensureActiveSession();

    // ── Keyword: game/quiz ──
    if (/\b(quiz me|test me|play.*game|start.*game|challenge me|let'?s play|game time|trivia)\b/i.test(query)) {
      addMessage({ role: 'student', text: query }, sessionId);
      handleGameRequest(null, sessionId);
      return;
    }

    // ── Keyword: calculator ──
    if (/\b(calculator|calc|compute|calculate)\b/i.test(query)) {
      addMessage({ role: 'student', text: query }, sessionId);
      addMessage({ role: 'tutor', text: 'Here\'s a scientific calculator with graphing and unit conversion!', blocks: [{ type: 'calculator' }] }, sessionId);
      return;
    }

    // ── Keyword: simulation ──
    if (/\b(simulat(?:e|ion)|physics lab|projectile|pendulum|spring[\s-]?mass|collision)\b/i.test(query)) {
      addMessage({ role: 'student', text: query }, sessionId);
      handleSimulationRequest(query, sessionId);
      return;
    }

    // ── Keyword: plot/graph ──
    const plotMatch = query.match(/^(?:plot|graph)\s+(?:y\s*=\s*)?(.+)/i);
    if (plotMatch) {
      addMessage({ role: 'student', text: query }, sessionId);
      const exprText = plotMatch[1].trim();
      const rangeMatch = exprText.match(/^(.+?)\s+from\s+([-\d.]+)\s+to\s+([-\d.]+)/i);
      const expression = rangeMatch ? rangeMatch[1].trim() : exprText;
      const xMin = rangeMatch ? parseFloat(rangeMatch[2]) : -10;
      const xMax = rangeMatch ? parseFloat(rangeMatch[3]) : 10;
      const expressions = expression.split(',').map(e => e.trim()).filter(Boolean);
      addMessage({
        role: 'tutor',
        text: `Here's the graph of ${expressions.length > 1 ? 'these functions' : `y = ${expression}`}:`,
        blocks: [{
          type: 'graph',
          expression: expressions.length === 1 ? expressions[0] : undefined,
          expressions: expressions.length > 1 ? expressions : undefined,
          xMin, xMax,
          title: expressions.length > 1 ? 'Multiple Functions' : `y = ${expression}`,
        }],
      }, sessionId);
      return;
    }

    // ── Normal chat send (streaming) ──
    addMessage({ role: 'student', text: query }, sessionId);
    // Add empty tutor message that fills in as tokens arrive
    const streamingId = `stream-${Date.now()}`;
    addMessage({ role: 'tutor', text: '', _streaming: true, _streamId: streamingId, timestamp: Date.now() }, sessionId);
    setLoading(true);

    const durationSeconds = Math.round((Date.now() - lastMessageTime) / 1000);
    setLastMessageTime(Date.now());

    try {
      let accumulated = '';
      for await (const event of chatService.streamQuery(query, selectedDocId || null, durationSeconds)) {
        if (event.type === 'text') {
          accumulated += event.text;
          patchMessage(
            sessionId,
            message => message._streamId === streamingId,
            message => ({ ...message, text: accumulated }),
          );
        } else if (event.type === 'done') {
          patchMessage(
            sessionId,
            message => message._streamId === streamingId,
            message => ({
              ...message,
              _streaming: false,
              _streamId: undefined,
              webSources: event.webSources || [],
              _sources: event.sources || [],
              _id: event.id,
              timestamp: event.timestamp || message.timestamp,
            }),
          );
        } else if (event.type === 'error') {
          patchMessage(
            sessionId,
            message => message._streamId === streamingId,
            message => ({
              ...message,
              text: "Sorry, I'm having trouble responding right now. Please try again in a moment!",
              _streaming: false,
              _streamId: undefined,
            }),
          );
        }
      }
    } catch {
      patchMessage(
        sessionId,
        message => message._streamId === streamingId,
        message => ({
          ...message,
          text: "Sorry, I'm having trouble responding right now. There's a lot of activity on our servers - please try again in a moment!",
          _streaming: false,
          _streamId: undefined,
        }),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleNewChat = useCallback(() => {
    const currentSession = chatSessions.find(session => session.id === activeSessionId);
    if (currentSession && currentSession.messages.length === 0) {
      setSelectedDocId(currentSession.documentId || '');
      setIsSidebarOpen(false);
      return;
    }

    const nextSession = createChatSession();
    setChatSessions(prev => upsertChatSession(prev, nextSession));
    setActiveSessionId(nextSession.id);
    setSelectedDocId('');
    setExpandedSources({});
    setIsSidebarOpen(false);
  }, [activeSessionId, chatSessions]);

  const toggleSource = (msgIdx) => {
    setExpandedSources(prev => ({ ...prev, [msgIdx]: !prev[msgIdx] }));
  };

  const triggerFileUpload = useCallback(() => fileInputRef.current?.click(), []);
  const handleFileChange = useCallback((e) => {
    if (e.target.files && e.target.files[0]) setIsPhotoActive(true);
  }, []);
  const handleInputChange = useCallback((e) => setInput(e.target.value), []);

  const pickSession = (id) => {
    handleSelectSession(id);
    setIsSidebarOpen(false);
  };

  const activeDoc = readyDocs.find((d) => d.id === selectedDocId);
  const groundedIn = activeDoc ? docTitle(activeDoc) : 'all your documents';
  const teachDoc = readyDocs.find((d) => d.id === selectedTeachDocId);
  const streaming = messages.some((m) => m._streaming && m.text);

  const openTeach = () => {
    if (!canTeach) { setShowTeachUpgrade(true); return; }
    if (selectedTeachDocId !== null) setIsTeachOpen(true);
    else setShowTeachDocPicker((v) => !v);
  };

  const startTeach = (id) => {
    setSelectedTeachDocId(id);
    setShowTeachDocPicker(false);
    setIsTeachOpen(true);
  };

  const history = (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <HistoryList sessions={chatSessions} documents={documents} activeSessionId={activeSessionId} onSelect={pickSession} />
      </div>
      <XpBar />
    </>
  );

  const newChatButton = (
    <button type="button" onClick={handleNewChat} className="btn btn-ink !h-[34px] flex-1">
      <Plus className="h-3.5 w-3.5" />New chat
    </button>
  );

  return (
    <div className="relative flex h-[calc(100dvh-96px)] w-full overflow-hidden rounded-sheet md:h-[calc(100dvh-24px)]">
      <XpPopup />
      <AchievementToast />
      <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" accept="image/*" />

      {historyOpen ? (
        <aside aria-label="Chat history" className="hidden w-[248px] flex-none flex-col gap-3.5 border-r border-[#EDF0F4] bg-gray-50 px-2.5 py-3.5 md:flex">
          <div className="flex items-center gap-1.5 pl-1">
            {newChatButton}
            <button type="button" title="Collapse history" aria-label="Collapse history" onClick={() => setHistoryOpen(false)} className={ghostBtn}>
              <PanelLeftClose className="h-4 w-4" />
            </button>
          </div>
          {history}
        </aside>
      ) : (
        <aside className="hidden w-14 flex-none flex-col items-center gap-1.5 border-r border-[#EDF0F4] bg-gray-50 py-3.5 md:flex">
          <button type="button" title="Show history" aria-label="Show history" onClick={() => setHistoryOpen(true)} className={ghostBtn}>
            <PanelLeftOpen className="h-4 w-4" />
          </button>
          <button type="button" title="New chat" aria-label="New chat" onClick={handleNewChat} className="flex h-8 w-8 items-center justify-center rounded-full bg-ink text-white">
            <Plus className="h-3.5 w-3.5" />
          </button>
        </aside>
      )}

      <AnimatePresence>
        {isSidebarOpen && (
          <>
            <MotionDiv initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setIsSidebarOpen(false)} className="fixed inset-0 z-[60] bg-ink/30 md:hidden" />
            <MotionAside
              initial={{ transform: 'translateX(-100%)' }}
              animate={{ transform: 'translateX(0%)' }}
              exit={{ transform: 'translateX(-100%)' }}
              transition={{ duration: 0.32, ease: [0.32, 0.72, 0, 1] }}
              className="fixed inset-y-0 left-0 z-[70] flex w-[280px] flex-col gap-3 bg-gray-50 p-3 md:hidden"
            >
              <div className="flex items-center gap-1.5">
                {newChatButton}
                <button type="button" aria-label="Close history" onClick={() => setIsSidebarOpen(false)} className={ghostBtn}><X className="h-4 w-4" /></button>
              </div>
              {history}
            </MotionAside>
          </>
        )}
      </AnimatePresence>

      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 flex-none items-center gap-2.5 border-b border-[#EDF0F4] px-4 md:px-5">
          <button type="button" aria-label="Show history" onClick={() => setIsSidebarOpen(true)} className={`${ghostBtn} md:hidden`}>
            <History className="h-4 w-4" />
          </button>
          <h1 className="min-w-0 flex-1 truncate text-sm font-semibold">{messages.length ? activeSession?.title : 'New chat'}</h1>
          <label className="relative flex min-w-0 max-w-[220px] items-center">
            <span className="sr-only">Study material</span>
            <select
              value={selectedDocId || ''}
              onChange={(e) => setSelectedDocId(e.target.value)}
              className="h-[30px] w-full cursor-pointer appearance-none truncate rounded-full bg-gray-100 pl-3 pr-7 text-xs font-medium text-gray-700"
            >
              <option value="">All documents</option>
              {readyDocs.map((doc) => <option key={doc.id} value={doc.id}>{docTitle(doc)}</option>)}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 h-3 w-3 text-gray-500" />
          </label>
        </header>

        <div ref={scrollContainerRef} className="min-h-0 flex-1 overflow-y-auto px-4 pb-3 pt-7 md:px-5">
          {messages.length === 0 && !loading && (
            <div className="stagger mx-auto mt-10 flex max-w-[560px] flex-col items-center gap-2.5 text-center md:mt-[72px]">
              <h2 className="title-page !text-[32px]">What’s the plan?</h2>
              <p className="text-sm text-gray-500">Ask anything about your study materials, or start with one of these.</p>
              <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                {CHIPS.map((chip) => (
                  <button key={chip} type="button" onClick={() => handleSend(chip)} className="h-8 rounded-full border border-gray-200 bg-white px-3.5 text-[13px] text-gray-700 transition-colors hover:border-sky-300 hover:text-sky-700">
                    {chip}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mx-auto flex max-w-[720px] flex-col gap-[22px]">
            {messages.map((msg, idx) => (
              // Empty streaming placeholders are covered by the thinking row below
              msg._streaming && !msg.text ? null : (
                <div key={`${activeSessionId}-${idx}`} className="rise">
                  <TutorMessage
                    msg={msg}
                    isCompact={false}
                    onAction={(action) => {
                      if (action.type === 'quiz_answer') handleSend(action.answer);
                      else if (action.type === 'quiz_request' || action.type === 'game_request') handleGameRequest(null);
                      else if (action.type === 'game_complete') handleGameComplete(action);
                      else if (action.type === 'diagram_request') handleDiagramRequest(action.title);
                    }}
                  />
                  {msg.role === 'tutor' && msg._sources?.length > 0 && (
                    <Sources sources={msg._sources} open={Boolean(expandedSources[idx])} onToggle={() => toggleSource(idx)} />
                  )}
                </div>
              )
            ))}

            {loading && !streaming && (
              <div className="fade flex items-center gap-3" role="status">
                <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-ink text-white"><SageMark size={15} /></span>
                <span className="shimmer text-[13px]">Reading your notes…</span>
              </div>
            )}
          </div>
          <div ref={messagesEndRef} className="h-2" />
        </div>

        <div className="flex-none px-3 pb-3 pt-2 md:px-5 md:pb-[18px]">
          <form
            onSubmit={(e) => { e.preventDefault(); handleSend(); }}
            className="mx-auto max-w-[720px] rounded-[18px] border border-gray-200 bg-white shadow-[0_8px_24px_rgba(11,18,32,0.06)] transition-colors focus-within:border-sky-300"
          >
            <InputPreview text={input} />
            <div className="flex items-end gap-2 py-2.5 pl-3.5 pr-2.5">
              <ChatInput
                ref={chatTextareaRef}
                value={input}
                onChange={handleInputChange}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder="Ask Sage anything, or try: quiz me, plot sin(x)…"
                className="h-[30px] max-h-[160px] min-h-[30px] flex-1 [field-sizing:content] resize-none border-0 bg-transparent px-0 py-1 text-sm shadow-none focus-visible:outline-none focus-visible:ring-0"
                disabled={loading}
              />
              {input.trim() ? (
                <button key="send" type="submit" disabled={loading} aria-label="Send" className="pop flex h-8 w-8 flex-none items-center justify-center rounded-full bg-ink text-white disabled:opacity-40">
                  <ArrowUp className="h-4 w-4" strokeWidth={2.5} />
                </button>
              ) : (
                <div className="relative flex-none" ref={teachPickerRef}>
                  <button
                    type="button"
                    onClick={openTeach}
                    title={canTeach ? 'Talk it through with Sage' : 'Upgrade to Pro to talk with Sage'}
                    className="flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full bg-gray-100 pl-3 pr-[3px] text-xs font-semibold"
                  >
                    Talk
                    {!canTeach && <PremiumBadge variant="chip" tier="pro" />}
                    <span className="flex h-[26px] w-[26px] items-center justify-center rounded-full bg-ink text-white"><AudioLines className="h-3.5 w-3.5" /></span>
                  </button>
                  <AnimatePresence>
                    {showTeachDocPicker && (
                      <MotionDiv
                        initial={{ opacity: 0, transform: 'scale(0.96)' }}
                        animate={{ opacity: 1, transform: 'scale(1)' }}
                        exit={{ opacity: 0, transform: 'scale(0.98)', transition: { duration: 0.1 } }}
                        transition={{ duration: 0.18, ease: EASE }}
                        className="absolute bottom-full right-0 z-50 mb-2 flex max-h-64 w-[240px] origin-bottom-right flex-col overflow-y-auto rounded-[14px] bg-white p-1.5 shadow-[0_12px_32px_rgba(11,18,32,0.16),0_0_0_1px_#E6EAF0]"
                      >
                        <span className="px-2.5 pb-1 pt-1.5 text-[11px] text-gray-400">Talk about</span>
                        <button type="button" onClick={() => startTeach('')} className="truncate rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-gray-50">All documents</button>
                        {readyDocs.map((doc) => (
                          <button key={doc.id} type="button" onClick={() => startTeach(doc.id)} className="flex-none truncate rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-gray-50">{docTitle(doc)}</button>
                        ))}
                      </MotionDiv>
                    )}
                  </AnimatePresence>
                </div>
              )}
            </div>

            <div className="flex items-center gap-0.5 border-t border-gray-100 px-2 py-1.5">
              <button type="button" onClick={triggerFileUpload} title="Attach image" aria-label="Attach image" className={`${iconBtn} ${toolTone(isPhotoActive)}`}>
                <ImageIcon className="h-4 w-4" />
                {isPhotoActive && 'Image'}
              </button>
              <button type="button" onClick={() => setIsWebSearchEnabled(!isWebSearchEnabled)} title="Web search" aria-label="Web search" aria-pressed={isWebSearchEnabled} className={`${iconBtn} ${toolTone(isWebSearchEnabled)}`}>
                <Globe className="h-4 w-4" />
                {isWebSearchEnabled && 'Web'}
              </button>
              <FormulaInput textareaRef={chatTextareaRef} onInsert={handleFormulaInsert} />
              {voiceInputEnabled && isVoiceSupported && (
                <button type="button" onClick={voiceToggle} title={isVoiceListening ? 'Stop listening' : 'Voice input'} aria-label="Voice input" className={`${iconBtn} ${toolTone(isVoiceListening)}`}>
                  <Mic className="h-4 w-4" />
                  {isVoiceListening && 'Listening'}
                </button>
              )}
              <span className="ml-auto min-w-0 truncate pl-2 text-[11px] text-gray-400">Grounded in {groundedIn}</span>
            </div>
          </form>
        </div>
      </section>

      {showTeachUpgrade && <UpgradeModal feature="teach" onClose={() => setShowTeachUpgrade(false)} />}

      <GeminiLiveTeacher
        isOpen={isTeachOpen}
        onClose={() => { setIsTeachOpen(false); setSelectedTeachDocId(null); }}
        moduleTitle={teachDoc ? docTitle(teachDoc) : 'Your Knowledge Vault'}
        content=""
        moduleTopic=""
        contextLabel={teachDoc ? docTitle(teachDoc) : 'Full Knowledge Vault'}
        teachingLevel="intermediate"
        documentId={selectedTeachDocId || null}
      />
    </div>
  );
}
