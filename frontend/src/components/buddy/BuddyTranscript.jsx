import { useEffect, useRef, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Search, Bookmark, Loader2, ExternalLink, Image as ImageIcon, BrainCircuit, ArrowDown } from 'lucide-react';
import useBuddyStore from '../../store/buddyStore';
import { getGeneratedDiagramImageUrl } from '../../services/diagramService';

const MotionDiv = motion.div;
const MotionButton = motion.button;
const EASE = [0.23, 1, 0.32, 1];

const toolCard = 'rounded-xl bg-white/[0.06] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]';

function ToolEvent({ tool }) {
  const pending = tool.state === 'pending';
  const [imageUrl, setImageUrl] = useState(null);

  useEffect(() => {
    if (tool.name === 'generate_illustration' && tool.state === 'done' && tool.result?.diagramId) {
      getGeneratedDiagramImageUrl(tool.result.diagramId).then(setImageUrl).catch(() => {});
    }
  }, [tool.name, tool.state, tool.result?.diagramId]);

  if (tool.name === 'search_external_knowledge') {
    const result = tool.result;
    if (pending) {
      return (
        <div className={`${toolCard} flex items-center gap-2.5 px-3.5 py-2.5 text-xs text-[#A9B3C4]`}>
          <Search className="h-3.5 w-3.5 shimmer" />
          <span className="shimmer">Searching the web…</span>
        </div>
      );
    }
    return (
      <div className={`${toolCard} p-3.5`}>
        <div className="mb-2 flex items-center justify-between gap-3 text-[11px] text-[#7D889B]">
          <span className="flex items-center gap-1.5 font-semibold text-[#CBD3DF]">
            <Search className="h-3.5 w-3.5" />
            From the web
          </span>
          <span className="truncate">{result?.query || tool.args?.query}</span>
        </div>
        {result?.summary && (
          <p className="text-[13px] leading-relaxed text-[#CBD3DF]">{result.summary}</p>
        )}
        {result?.sources?.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {result.sources.map((s, i) => (
              <a
                key={i}
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex max-w-[200px] items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] text-[#CBD3DF] transition-colors duration-150 hover:bg-white/20 hover:text-white"
              >
                <ExternalLink className="h-3 w-3 flex-none" />
                <span className="truncate">{s.title || s.url}</span>
              </a>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (tool.name === 'generate_illustration') {
    if (pending) {
      return (
        <div className={`${toolCard} flex items-center gap-2.5 px-3.5 py-2.5 text-xs text-[#A9B3C4]`}>
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Drawing a visual…
        </div>
      );
    }
    return (
      <div className={`${toolCard} overflow-hidden p-2.5`}>
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={tool.args?.prompt || 'Illustration'}
            className="aspect-video w-full rounded-lg bg-white object-cover"
          />
        ) : (
          <div className="grid aspect-video place-items-center rounded-lg bg-white/5 text-[#7D889B]">
            <ImageIcon className="h-6 w-6" />
          </div>
        )}
        {tool.result?.explanation && (
          <p className="mt-2.5 px-1 text-[13px] leading-relaxed text-[#CBD3DF]">{tool.result.explanation}</p>
        )}
      </div>
    );
  }

  if (tool.name === 'save_note') {
    return (
      <div className="inline-flex max-w-full items-center gap-2 rounded-full bg-sky-500/15 px-3 py-1.5 text-xs text-sky-200">
        <Bookmark className="h-3.5 w-3.5 flex-none" />
        {pending ? 'Saving note…' : (
          <>
            <span className="font-semibold">Saved to your notes</span>
            {tool.args?.content && <span className="max-w-[160px] truncate text-sky-200/70">· {tool.args.content}</span>}
          </>
        )}
      </div>
    );
  }

  if (tool.name === 'glance_document' && pending) {
    return (
      <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-xs text-[#A9B3C4]">
        <BrainCircuit className="h-3.5 w-3.5 shimmer" />
        <span className="shimmer">Skimming the document…</span>
      </div>
    );
  }

  return null;
}

const VISIBLE_TOOLS = ['search_external_knowledge', 'save_note', 'generate_illustration'];

/** Dark transcript panel for the live call. */
export default function BuddyTranscript({ className = '', maxLines = 80 }) {
  const transcript = useBuddyStore(s => s.live.transcript);
  const tools = useBuddyStore(s => s.live.tools);
  const name = useBuddyStore(s => s.profile?.name) || 'Buddy';
  const scrollRef = useRef(null);
  const [away, setAway] = useState(false);

  const grouped = useMemo(() => {
    const messages = transcript.slice(-maxLines).map(t => ({ kind: 'message', ...t }));
    const events = tools.slice(-30).map(t => ({ kind: 'tool', ...t }));
    const feed = [...messages, ...events].sort((a, b) => a.ts - b.ts);
    const out = [];
    for (const item of feed) {
      const prev = out[out.length - 1];
      if (item.kind === 'message' && prev && prev.kind === 'message' && prev.role === item.role && (item.ts - prev.lastTs) < 4000) {
        prev.text += ' ' + item.text;
        prev.lastTs = item.ts;
      } else {
        out.push({ ...item, lastTs: item.ts });
      }
    }
    return out;
  }, [transcript, tools, maxLines]);

  const last = grouped[grouped.length - 1];

  // Scroll only this panel, never the page.
  useEffect(() => {
    const el = scrollRef.current;
    if (el && !away) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [grouped.length, last?.text, last?.state, away]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const onScroll = () => setAway(el.scrollHeight - el.scrollTop > el.clientHeight + 120);
    el.addEventListener('scroll', onScroll);
    return () => el.removeEventListener('scroll', onScroll);
  }, []);

  const lastMessageIdx = grouped.reduce((n, g, i) => (g.kind === 'message' ? i : n), -1);

  return (
    <div className={`relative flex min-h-0 flex-col ${className}`}>
      <div
        ref={scrollRef}
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4"
        aria-live="polite"
        aria-atomic="false"
      >
        {grouped.length === 0 && (
          <p className="m-auto max-w-[240px] text-center text-[13px] leading-relaxed text-[#7D889B]">
            What you and {name} say shows up here as you talk.
          </p>
        )}
        <AnimatePresence initial={false}>
          {grouped.map((item, idx) => {
            if (item.kind === 'tool') {
              const show = VISIBLE_TOOLS.includes(item.name) || (item.name === 'glance_document' && item.state === 'pending');
              if (!show) return null;
              return (
                <MotionDiv
                  key={`${item.ts}-tool-${idx}`}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.28, ease: EASE }}
                >
                  <ToolEvent tool={item} />
                </MotionDiv>
              );
            }
            const mine = item.role === 'you';
            return (
              <MotionDiv
                key={`${item.ts}-${idx}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.28, ease: EASE }}
                className="flex gap-2.5 text-[13px] leading-[1.55]"
              >
                <span className={`w-9 flex-none truncate pt-0.5 text-[11px] font-semibold ${mine ? 'text-[#7D889B]' : 'text-sky-300'}`}>
                  {mine ? 'You' : name}
                </span>
                <span className={idx === lastMessageIdx ? 'text-white' : 'text-[#A9B3C4]'} style={{ transition: 'color 300ms ease' }}>
                  {item.text}
                </span>
              </MotionDiv>
            );
          })}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {away && (
          <MotionButton
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.18, ease: EASE }}
            onClick={() => {
              setAway(false);
              scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
            }}
            className="btn btn-sm absolute bottom-3 left-1/2 -translate-x-1/2 gap-1.5 bg-white text-ink hover:bg-gray-100 hover:text-ink"
          >
            <ArrowDown className="h-3.5 w-3.5" />
            Latest
          </MotionButton>
        )}
      </AnimatePresence>
    </div>
  );
}
