import { useState, useEffect } from 'react';
import { Layers, RotateCcw, ChevronLeft, ChevronRight, ChevronDown, Shuffle, Play, Trash2, Clock, Library, BookOpen } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import ReactMarkdown from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import * as flashcardService from '../services/flashcardService';
import useDocumentStore from '../store/documentStore';
import { MorphingSquare } from '../components/ui/morphing-square';
import { Spinner } from '../components/ui/kit';
import { AILoader } from '../components/ui/ai-loader';
import TTSButton from '../components/common/TTSButton';

const QUALITY_BUTTONS = [
  { quality: 1, label: 'Again', color: 'bg-[#FEF3F2] text-[#B42318] hover:bg-[#FEE4E2]', desc: 'Forgot completely' },
  { quality: 2, label: 'Hard', color: 'bg-tile text-gray-700 hover:bg-[#EBEFF4]', desc: 'Took effort' },
  { quality: 3, label: 'Good', color: 'bg-sky-50 text-sky-800 hover:bg-sky-100', desc: 'Recalled correctly' },
  { quality: 4, label: 'Easy', color: 'bg-ink text-white hover:bg-[#1B2740]', desc: 'Instant recall' },
];

const MotionDiv = motion.div;

export default function Flashcards() {
  const { documents, fetchDocuments } = useDocumentStore();
  const [decks, setDecks] = useState([]);
  const [currentDeck, setCurrentDeck] = useState(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [selectedDocId, setSelectedDocId] = useState(null);
  const [studyMode, setStudyMode] = useState(false); // smart study mode
  const [sessionStartTime, setSessionStartTime] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchDocuments();
    loadDecks();
  }, [fetchDocuments]);

  const readyDocs = (documents || []).filter(d => d.status === 'ready');

  const loadDecks = async () => {
    setLoading(true);
    try {
      const data = await flashcardService.listFlashcards();
      setDecks(Array.isArray(data) ? data : []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  const handleGenerate = async () => {
    setError(null);
    setGenerating(true);
    try {
      const deck = await flashcardService.generateFlashcards({
        numCards: 20,
        documentId: selectedDocId,
      });
      setDecks(prev => [...prev, deck]);
      setCurrentDeck(deck);
      setCurrentIndex(0);
      setFlipped(false);
      setSessionStartTime(Date.now());
    } catch (err) {
      setError(err.message || 'Failed to generate flashcards.');
    } finally {
      setGenerating(false);
    }
  };

  const handleGenerateAdaptive = async () => {
    setError(null);
    setGenerating(true);
    try {
      const deck = await flashcardService.generateAdaptiveFlashcards({ numCards: 20 });
      setDecks(prev => [...prev, deck]);
      setCurrentDeck(deck);
      setCurrentIndex(0);
      setFlipped(false);
      setStudyMode(true);
      setSessionStartTime(Date.now());
    } catch (err) {
      setError(err.message || 'Failed to generate adaptive flashcards.');
    } finally {
      setGenerating(false);
    }
  };

  const startSmartStudy = async (deckId) => {
    setError(null);
    try {
      const queue = await flashcardService.getStudyQueue(deckId);
      setCurrentDeck(queue);
      setCurrentIndex(0);
      setFlipped(false);
      setStudyMode(true);
      setSessionStartTime(Date.now());
    } catch (err) {
      setError(err.message || 'Failed to load study queue.');
    }
  };

  const handleReview = async (quality) => {
    if (!currentDeck) return;
    const card = currentDeck.cards[currentIndex];
    const durationSeconds = sessionStartTime ? Math.round((Date.now() - sessionStartTime) / 1000) : null;
    try {
      const updatedCard = await flashcardService.reviewFlashcard(card.id, quality, durationSeconds);
      const updatedCards = [...currentDeck.cards];
      updatedCards[currentIndex] = updatedCard;
      setCurrentDeck({ ...currentDeck, cards: updatedCards });
    } catch {
      // ignore
    }
    // Reset timer for next card or keep it cumulative? 
    // Usually study session duration is for the whole session.
    // If I reset it here, I get per-card time. If I don't, I get cumulative time.
    // The RPC 'get_study_time_by_mode' sums duration_seconds.
    // If I want total time per day, cumulative is risky if I don't reset.
    // Wait, if I don't reset, and I have 20 cards, each 'review' call will have 
    // a larger and larger duration. Summing them would be wrong.
    // So I should reset it.
    setSessionStartTime(Date.now());

    // Move to next
    if (currentIndex < currentDeck.cards.length - 1) {
      setCurrentIndex(currentIndex + 1);
      setFlipped(false);
    }
  };

  const handleShuffle = () => {
    if (!currentDeck) return;
    const shuffled = [...currentDeck.cards].sort(() => Math.random() - 0.5);
    setCurrentDeck({ ...currentDeck, cards: shuffled });
    setCurrentIndex(0);
    setFlipped(false);
  };

  const handleDeleteDeck = async (deckId, e) => {
    e.stopPropagation();
    if (!confirm('Delete this deck?')) return;
    try {
      await flashcardService.deleteDeck(deckId);
      setDecks(prev => prev.filter(d => d.id !== deckId));
    } catch {
      // ignore
    }
  };

  const currentCard = currentDeck?.cards[currentIndex];

  const getCardStats = (cards) => {
    if (!cards) return {};
    return {
      new: cards.filter(c => c.status === 'new').length,
      learning: cards.filter(c => c.status === 'learning').length,
      mastered: cards.filter(c => c.status === 'mastered').length,
      total: cards.length,
    };
  };

  // Deck selection / generation view
  if (!currentDeck) {
    return (
      <div className="page max-w-2xl stagger">
        {error && (
          <div className="flex items-start gap-3 rounded-2xl bg-[#FEF3F2] px-4 py-3 text-sm text-[#B42318]">
            <span className="flex-1">{error}</span>
            <button onClick={() => setError(null)} aria-label="Dismiss" className="shrink-0 text-[#B42318]/60 hover:text-[#B42318]">✕</button>
          </div>
        )}
        <div>
          <h1 className="title-page">Flashcards</h1>
          <p className="mt-1.5 max-w-md text-sm text-gray-500">Review what you have learned, and come back to the cards you keep missing.</p>
        </div>

        <div className="card flex flex-col gap-3.5 p-5">
          <label htmlFor="fc-source" className="field-label">Build a deck from</label>
          <div className="flex flex-col items-stretch gap-2 sm:flex-row">
            <div className="relative flex-1">
              <select
                id="fc-source"
                value={selectedDocId || ''}
                onChange={e => setSelectedDocId(e.target.value || null)}
                className="field w-full appearance-none pr-10"
              >
                <option value="">All documents</option>
                {readyDocs.map(doc => (
                  <option key={doc.id} value={doc.id}>{doc.originalName}</option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            </div>
            <button onClick={handleGenerate} disabled={generating} className="btn btn-primary btn-lg">
              {generating ? <Spinner /> : <Play className="h-4 w-4" />}
              Create deck
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[20px] bg-ink p-6 text-white">
          <div className="max-w-sm">
            <h2 className="font-wide text-xl">Smart review</h2>
            <p className="mt-1.5 text-[13px] leading-normal text-[#A9B3C4]">
              Focus on the concepts you know least across your whole library.
            </p>
          </div>
          <button
            onClick={handleGenerateAdaptive}
            disabled={generating}
            className="btn btn-lg bg-white text-ink hover:bg-gray-100 hover:text-ink"
          >
            {generating ? <Spinner /> : <BookOpen className="h-4 w-4" />}
            Start session
          </button>
        </div>

        <section className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <h2 className="title-section">Saved decks</h2>
            <span className="chip">{decks.length} {decks.length === 1 ? 'deck' : 'decks'}</span>
          </div>

          {loading ? (
            <div className="flex items-center justify-center rounded-2xl border border-line py-16">
              <Spinner className="h-5 w-5" />
            </div>
          ) : decks.length > 0 ? (
            <div className="stagger grid grid-cols-1 gap-2">
              {decks.map(deck => {
                const stats = getCardStats(deck.cards);
                return (
                  <div key={deck.id} className="card-tile flex flex-col items-stretch gap-3 p-3.5 sm:flex-row sm:items-center">
                    <button
                      onClick={() => { setCurrentDeck(deck); setCurrentIndex(0); setFlipped(false); setStudyMode(false); setSessionStartTime(Date.now()); }}
                      className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
                    >
                      <span className="grid h-10 w-10 flex-none place-items-center rounded-xl bg-white text-sky-700">
                        <Layers className="h-[18px] w-[18px]" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold">{deck.name || `${deck.cards.length} cards`}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className="chip">{stats.new ?? 0} new</span>
                          <span className="chip">{stats.learning ?? 0} learning</span>
                          <span className="chip chip-accent">{stats.mastered ?? 0} mastered</span>
                        </span>
                      </span>
                    </button>
                    <div className="flex items-center justify-end gap-1.5">
                      <button onClick={() => startSmartStudy(deck.id)} className="btn btn-primary btn-sm" title="Smart study">
                        <Clock className="h-3.5 w-3.5" /> Smart study
                      </button>
                      <button
                        onClick={(e) => handleDeleteDeck(deck.id, e)}
                        className="btn btn-icon text-gray-400 hover:bg-white hover:text-[#B42318]"
                        title="Delete deck"
                        aria-label="Delete deck"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-gray-300 px-5 py-14 text-center">
              <div className="text-[15px] font-semibold">No flashcards yet</div>
              <p className="mx-auto mt-1 max-w-xs text-[13px] text-gray-500">Create a deck from your documents to start reviewing.</p>
            </div>
          )}
        </section>
      </div>
    );
  }

  // Flashcard study view
  const stats = getCardStats(currentDeck.cards);

  if (!currentDeck.cards || currentDeck.cards.length === 0) {
    return (
      <div className="max-w-xl mx-auto px-4 py-8 text-center">
        <p className="text-gray-500 font-medium">This deck has no cards.</p>
        <button onClick={() => setCurrentDeck(null)} className="mt-4 px-4 py-2 bg-primary text-white rounded-xl font-bold text-sm">Back to Decks</button>
      </div>
    );
  }

  return (
    <div className="page max-w-2xl">
      <div className="flex items-center justify-between mb-6">
        <button
          onClick={() => { setCurrentDeck(null); setStudyMode(false); loadDecks(); }}
          className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 rounded-xl text-xs font-semibold text-gray-600 hover:text-primary transition active:scale-[0.97]"
        >
          <ChevronLeft className="h-4 w-4" /> Back to Decks
        </button>
        <div className="text-center">
          <p className="text-[11px] font-semibold text-gray-400 mb-1">Progress</p>
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-gray-900">
              {currentIndex + 1} / {currentDeck.cards.length}
            </span>
            {studyMode && currentDeck.dueCount !== undefined && (
              <span className="text-[11px] font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-lg ">{currentDeck.dueCount} Due</span>
            )}
          </div>
        </div>
        <button
          onClick={handleShuffle}
          className="p-2.5 text-gray-400 hover:text-primary rounded-xl hover:bg-primary/5 border border-transparent hover:border-primary/20 transition"
          title="Shuffle Deck"
        >
          <Shuffle className="h-4 w-4" />
        </button>
      </div>

      {/* Progress Bar */}
      <div className="w-full bg-gray-100 rounded-full h-2 mb-10 overflow-hidden">
        <MotionDiv
          initial={{ width: 0 }}
          animate={{ width: `${((currentIndex + 1) / currentDeck.cards.length) * 100}%` }}
          className="bg-primary h-full rounded-full transition"
        />
      </div>

      {/* Card area */}
      {currentCard && (
        <div className="mb-10">
          <div
            onClick={() => setFlipped(!flipped)}
            className="relative w-full cursor-pointer"
            style={{ perspective: '2000px' }}
          >
            <AnimatePresence mode="wait">
              <MotionDiv
                key={flipped ? 'back' : 'front'}
                initial={{ rotateY: 90, opacity: 0 }}
                animate={{ rotateY: 0, opacity: 1 }}
                exit={{ rotateY: -90, opacity: 0 }}
                transition={{ duration: 0.28, ease: [0.23, 1, 0.32, 1] }}
                className={`w-full min-h-[220px] md:min-h-[280px] flex items-center justify-center p-6 md:p-8 rounded-[20px] border text-center transition-colors ${flipped
 ? 'bg-sky-50 border-sky-100 text-ink'
 : 'bg-white border-line'
 }`}
              >
                <div className="max-w-md">
                  <p className="text-[11px] font-semibold text-gray-400 mb-6">
                    {flipped ? 'Answer' : 'Question'}
                  </p>
                  <div className="text-xl md:text-3xl font-semibold text-gray-900 leading-tight prose prose-xl max-w-none [&_p]:mb-1 [&_ul]:text-left [&_ol]:text-left">
                    <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>{flipped ? currentCard.back : currentCard.front}</ReactMarkdown>
                  </div>
                  {currentCard.topic && (
                    <div className="mt-8 flex justify-center">
                      <span className="chip">
                        {currentCard.topic}
                      </span>
                    </div>
                  )}
                </div>
              </MotionDiv>
            </AnimatePresence>
          </div>
          <div className="flex justify-center mt-6">
            <TTSButton text={flipped ? currentCard.back : currentCard.front} scale={1.2} />
          </div>
        </div>
      )}

      {/* Rating Buttons */}
      <AnimatePresence>
        {flipped && (
          <MotionDiv
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8"
          >
            {QUALITY_BUTTONS.map(btn => (
              <button
                key={btn.quality}
                onClick={() => handleReview(btn.quality)}
                className={`flex flex-col items-center gap-1.5 px-4 py-4 rounded-2xl text-xs font-semibold ${btn.color} border border-transparent hover:border-current/20 transition active:scale-[0.97]`}
              >
                <span>{btn.label}</span>
                <span className="text-[11px] font-bold opacity-60 tracking-tighter">{btn.desc}</span>
              </button>
            ))}
          </MotionDiv>
        )}
      </AnimatePresence>

      {/* Navigation and Stats */}
      <div className="flex flex-col items-center gap-8">
        <div className="flex items-center justify-center gap-6">
          <button
            onClick={() => { setCurrentIndex(Math.max(0, currentIndex - 1)); setFlipped(false); }}
            disabled={currentIndex === 0}
            className="w-14 h-14 rounded-full bg-white border border-gray-200 flex items-center justify-center text-gray-400 hover:text-primary hover:border-primary transition disabled:opacity-30 disabled:pointer-events-none"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>

          <button
            onClick={() => { setCurrentIndex(Math.min(currentDeck.cards.length - 1, currentIndex + 1)); setFlipped(false); }}
            disabled={currentIndex === currentDeck.cards.length - 1}
            className="w-14 h-14 rounded-full bg-primary flex items-center justify-center text-white hover:bg-primary/90 transition disabled:opacity-30 disabled:pointer-events-none"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        </div>

        <div className="flex justify-center gap-6 text-[11px] font-semibold text-gray-400">
          <span>{stats.new ?? 0} new</span>
          <span>{stats.learning ?? 0} learning</span>
          <span className="text-sky-700">{stats.mastered ?? 0} mastered</span>
        </div>
      </div>
    </div>
  );
}
