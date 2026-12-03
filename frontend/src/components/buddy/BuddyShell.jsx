import { useEffect, useState, useCallback } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Settings, X, BookOpen } from 'lucide-react';
import BuddyOrb from './BuddyOrb';
import BuddyTranscript from './BuddyTranscript';
import BuddyToolbar from './BuddyToolbar';
import BuddyStatusPill from './BuddyStatusPill';
import BuddyDocumentPicker from './BuddyDocumentPicker';
import BuddyPDFViewer from './BuddyPDFViewer';
import { Toggle } from '../ui/kit';
import useBuddy from '../../hooks/useBuddy';
import useBuddyStore from '../../store/buddyStore';

const MotionDiv = motion.div;

const MODES = {
  feynman: { label: 'Feynman', blurb: 'You explain, Buddy quizzes back.' },
  exam_prep: { label: 'Exam prep', blurb: 'Go over questions and explain answers.' },
  cofocus: { label: 'Co-focus', blurb: 'Side by side on a document.' },
  ambient: { label: 'Ambient', blurb: 'Quiet company while you study.' },
  freeform: { label: 'Freeform', blurb: 'Just talk, no structure.' },
};

const RELATIONSHIP = {
  new_friend: 'New friend',
  close_friend: 'Close friend',
  rival: 'Friendly rival',
  mentor: 'Mentor',
};

const HUMOR = { dry: 'Dry humour', witty: 'Witty', goofy: 'Goofy' };

function traitsOf(profile) {
  const out = [];
  const p = profile?.personality || {};
  if (HUMOR[p.humor]) out.push(HUMOR[p.humor]);
  if (p.confidence === 'assertive') out.push('Pushes back');
  if (p.energy === 'high') out.push('High energy');
  if (p.energy === 'low') out.push('Unhurried');
  const interests = (profile?.interests || []).slice(0, 2);
  if (interests.length) out.push(`Into ${interests.join(' & ')}`);
  return out.slice(0, 4);
}

export default function BuddyShell({ onExit, onSettings, onOpenSage }) {
  const { start, stop, sendText, sendPageUpdate } = useBuddy();
  const [muted, setMuted] = useState(false);
  const [hiddenDocId, setHiddenDocId] = useState(null);

  const status = useBuddyStore(s => s.live.status);
  const profile = useBuddyStore(s => s.profile);
  const voices = useBuddyStore(s => s.voices);
  const sessionGoal = useBuddyStore(s => s.sessionContext.sessionGoal);
  const documentId = useBuddyStore(s => s.sessionContext.documentId);
  const documentTitle = useBuddyStore(s => s.sessionContext.documentTitle);
  const documentIsPdf = useBuddyStore(s => s.sessionContext.documentIsPdf);
  const pageNumber = useBuddyStore(s => s.sessionContext.pageNumber);
  const setSessionContext = useBuddyStore(s => s.setSessionContext);
  const lastError = useBuddyStore(s => s.live.lastError);
  const sageHandoff = useBuddyStore(s => s.live.sageHandoff);

  useEffect(() => () => stop(), [stop]);

  const isPreSession = status === 'idle' || status === 'ended' || status === 'error';
  const canCoRead = Boolean(documentId);
  // Hidden state belongs to one document: picking another brings the pane back.
  const coReadHidden = canCoRead && hiddenDocId === documentId;
  const setCoReadHidden = (hide) => setHiddenDocId(hide ? documentId : null);
  const showCoRead = canCoRead && !coReadHidden;
  const name = profile?.name || 'Buddy';
  const goal = MODES[sessionGoal] || MODES.freeform;
  const voice = voices?.find(v => v.id === profile?.voice_id);
  const tagline = [RELATIONSHIP[profile?.relationship_mode], voice?.label].filter(Boolean).join(' · ');
  const traits = traitsOf(profile);

  const handleHangUp = () => {
    stop();
    onExit?.();
  };

  const toggleMute = () => {
    setMuted(m => {
      const next = !m;
      try {
        window.__buddyMicStream?.getAudioTracks().forEach(t => { t.enabled = !next; });
      } catch { /* noop */ }
      return next;
    });
  };

  const acceptSageHandoff = () => {
    const reason = sageHandoff?.reason || '';
    stop();
    onOpenSage?.(reason);
  };

  const handlePageChange = useCallback((n) => {
    setSessionContext({ pageNumber: n });
    sendPageUpdate?.(n);
  }, [sendPageUpdate, setSessionContext]);

  const docLine = documentTitle
    ? `${documentTitle}${showCoRead && documentIsPdf && pageNumber ? ` · page ${pageNumber}` : ''}`
    : 'No document';

  const statusLong = status === 'speaking'
    ? `${name} is speaking. Interrupt anytime.`
    : muted
      ? 'Your mic is off'
      : status === 'listening'
        ? `Speak now, ${name} is listening`
        : status === 'connecting'
          ? `Connecting to ${name}…`
          : goal.blurb;

  /* ── Setup ─────────────────────────────────────────────── */
  if (isPreSession) {
    return (
      <div className="page flex-1">
        <header className="flex items-center gap-2">
          <h1 className="title-page">Study Buddy</h1>
          <span className="rounded-full bg-ink px-2 py-[3px] text-[10px] font-bold text-white">MAX</span>
          <div className="flex-1" />
          {onSettings && (
            <button type="button" onClick={onSettings} className="btn btn-soft btn-sm gap-1.5">
              <Settings className="h-3.5 w-3.5" />
              Edit {name}
            </button>
          )}
        </header>

        <section className="grid items-stretch gap-5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr))]">
          <div className="rise relative flex min-h-[420px] flex-col items-center justify-center gap-4 overflow-hidden rounded-[20px] bg-ink p-6 text-white">
            <div
              className="pointer-events-none absolute inset-0"
              style={{ background: 'radial-gradient(420px 260px at 50% 42%, rgba(14,165,233,0.16), rgba(14,165,233,0) 70%)' }}
            />
            <BuddyOrb size={150} status="idle" className="relative" />
            <div className="relative text-center">
              <div className="font-wide text-[28px] leading-tight">{name}</div>
              {tagline && <div className="mt-1 text-[13px] text-[#A9B3C4]">{tagline}</div>}
            </div>
            {traits.length > 0 && (
              <div className="relative flex flex-wrap justify-center gap-1.5">
                {traits.map(t => (
                  <span key={t} className="rounded-full bg-white/[0.08] px-2.5 py-1 text-xs text-[#CBD3DF]">{t}</span>
                ))}
              </div>
            )}
          </div>

          <div className="rise flex flex-col gap-4" style={{ animationDelay: '60ms' }}>
            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-semibold">How do you want to study?</span>
              <div role="radiogroup" aria-label="Session mode" className="flex flex-col gap-1">
                {Object.entries(MODES).map(([key, m]) => {
                  const active = sessionGoal === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setSessionContext({ sessionGoal: key })}
                      className={[
                        'flex items-center gap-3 rounded-xl border px-3 py-[11px] text-left transition-[border-color,background-color,scale] duration-150 active:scale-[0.99]',
                        active ? 'border-sky-500 bg-sky-50' : 'border-gray-200 bg-white hover:border-sky-300',
                      ].join(' ')}
                    >
                      <span
                        className={`h-4 w-4 flex-none rounded-full bg-white transition-[border-width,border-color] duration-150 ${active ? 'border-[5px] border-sky-500' : 'border-[1.5px] border-gray-300'}`}
                      />
                      <span className="w-[84px] flex-none text-[13px] font-semibold">{m.label}</span>
                      <span className="text-xs text-gray-500">{m.blurb}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-semibold">
                Bring a document <span className="font-normal text-gray-400">(optional)</span>
              </span>
              <BuddyDocumentPicker />
              {canCoRead && (
                <label className="flex cursor-pointer items-center gap-2.5 pt-1.5 text-[13px]">
                  <Toggle
                    checked={!coReadHidden}
                    onChange={(on) => setCoReadHidden(!on)}
                    label="Open the document side by side"
                  />
                  <span>
                    Open it side by side <span className="text-gray-500">· {name} follows the page you&apos;re on</span>
                  </span>
                </label>
              )}
            </div>

            <div className="mt-auto flex flex-col gap-2">
              <button
                type="button"
                onClick={() => start()}
                disabled={!profile?.id || status === 'connecting'}
                className="btn btn-ink h-[46px] w-full gap-2.5 text-sm active:scale-[0.99]"
              >
                {status === 'error' ? 'Try again' : `Call ${name}`}
                <span className="text-xs font-medium text-[#A9B3C4]">· {goal.label}</span>
              </button>
              <span className="text-center text-[11px] text-gray-400">
                Everything you say stays private. {name} only remembers what you save.
              </span>
            </div>
          </div>
        </section>

        <AnimatePresence>
          {lastError && (
            <MotionDiv
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              role="alert"
              className="mx-auto max-w-md rounded-xl bg-[#FEF3F2] px-3.5 py-2.5 text-[13px] text-[#B42318]"
            >
              {lastError}
            </MotionDiv>
          )}
        </AnimatePresence>
      </div>
    );
  }

  /* ── Live call ─────────────────────────────────────────── */
  return (
    <div className="fade flex h-[calc(100dvh-24px)] min-h-0 flex-1 flex-col gap-5 rounded-sheet bg-ink px-4 pb-5 pt-[18px] text-white sm:px-7">
      <header className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={handleHangUp}
          aria-label="Close the call"
          className="grid h-8 w-8 place-items-center rounded-full bg-white/[0.08] text-[#CBD3DF] transition-[background-color,scale] duration-150 hover:bg-white/15 active:scale-95"
        >
          <X className="h-4 w-4" />
        </button>
        <div className="min-w-0">
          <div className="text-sm font-semibold">
            {name} <span className="font-normal text-[#7D889B]">· {goal.label}</span>
          </div>
          <div className="truncate text-xs text-[#7D889B]">{docLine}</div>
        </div>
        <div className="flex-1" />
        {canCoRead && (
          <button
            type="button"
            onClick={() => setCoReadHidden(!coReadHidden)}
            aria-pressed={showCoRead}
            className="hidden h-7 items-center gap-1.5 rounded-full bg-white/10 px-3 text-xs font-semibold text-[#CBD3DF] transition-[background-color,scale] duration-150 hover:bg-white/15 active:scale-95 sm:inline-flex"
          >
            <BookOpen className="h-3.5 w-3.5" />
            {showCoRead ? 'Hide document' : 'Study together'}
          </button>
        )}
        <BuddyStatusPill muted={muted} />
      </header>

      <section className="flex min-h-0 flex-1 flex-col gap-5 overflow-hidden lg:flex-row">
        {showCoRead && (
          <div className="rise h-[40vh] min-h-0 flex-1 lg:h-auto">
            {documentIsPdf ? (
              <BuddyPDFViewer
                documentId={documentId}
                documentTitle={documentTitle}
                onPageChange={handlePageChange}
                onClose={() => setCoReadHidden(true)}
              />
            ) : (
              <div className="flex h-full flex-col overflow-hidden rounded-2xl bg-[#F4F1EA] text-[#2B2720]">
                <div className="flex items-center justify-between gap-3 border-b border-[#E6E0D3] px-3.5 py-2.5 text-xs">
                  <span className="min-w-0 truncate font-semibold" title={documentTitle}>{documentTitle || 'Document'}</span>
                  <button
                    type="button"
                    onClick={() => setCoReadHidden(true)}
                    aria-label="Close the document"
                    className="grid h-7 w-7 place-items-center rounded-full transition-colors duration-150 hover:bg-[#E6E0D3]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="m-auto max-w-xs p-8 text-center text-[13px] leading-relaxed text-[#5B5547]">
                  {name} has this document in mind. Ask about it: quotes, summaries, key points.
                </div>
              </div>
            )}
          </div>
        )}

        <div className={`relative flex min-h-0 min-w-0 flex-col items-center gap-[18px] ${showCoRead ? 'flex-1 lg:basis-[380px]' : 'flex-1'}`}>
          <div
            className="pointer-events-none absolute -inset-5"
            style={{ background: 'radial-gradient(460px 300px at 50% 26%, rgba(14,165,233,0.14), rgba(14,165,233,0) 70%)' }}
          />
          <div className={`relative ${showCoRead ? 'pt-2' : 'pt-4 sm:pt-7'}`}>
            <BuddyOrb size={showCoRead ? 130 : 190} />
          </div>
          <div
            className={`relative text-center text-[13px] transition-colors duration-200 ${muted ? 'text-[#7D889B]' : 'text-[#CBD3DF]'}`}
            aria-live="polite"
          >
            {statusLong}
          </div>
          <div className="relative flex min-h-[90px] w-full max-w-[620px] flex-1 flex-col overflow-hidden rounded-2xl bg-white/[0.04] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07)]">
            <BuddyTranscript className="flex-1" />
          </div>
        </div>
      </section>

      <AnimatePresence>
        {lastError && (
          <MotionDiv
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            role="alert"
            className="mx-auto max-w-md rounded-full bg-red-500/15 px-4 py-2 text-[13px] text-red-300"
          >
            {lastError}
          </MotionDiv>
        )}
      </AnimatePresence>

      <footer className="flex flex-col items-center gap-2">
        <BuddyToolbar
          muted={muted}
          onToggleMute={toggleMute}
          onHangUp={handleHangUp}
          onSendText={sendText}
          onAcceptSageHandoff={onOpenSage ? acceptSageHandoff : null}
        />
      </footer>
    </div>
  );
}
