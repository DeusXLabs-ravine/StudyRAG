import { useEffect, useRef, useState } from 'react';
import useBuddyStore from '../../store/buddyStore';

/**
 * Mic-level meter. Reads window.__buddyMicStream (set by GeminiLiveSession)
 * so we don't open a second stream. Four bands scaled by volume while
 * listening.
 */
function useMicLevel(active) {
  const [levels, setLevels] = useState([0.15, 0.15, 0.15, 0.15]);
  const rafRef = useRef(null);

  useEffect(() => {
    if (!active) return undefined;
    const stream = typeof window !== 'undefined' ? window.__buddyMicStream : null;
    const AudioCtx = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
    if (!stream || !AudioCtx) return undefined;

    const ctx = new AudioCtx();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.75;
    src.connect(analyser);
    const buf = new Uint8Array(analyser.frequencyBinCount);

    const tick = () => {
      analyser.getByteFrequencyData(buf);
      setLevels([0, 4, 12, 28].map((offset) => {
        let sum = 0;
        for (let i = 0; i < 4; i++) sum += buf[offset + i] || 0;
        return Math.min(1, Math.max(0.1, sum / 4 / 180));
      }));
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      try { ctx.close(); } catch { /* noop */ }
    };
  }, [active]);

  return levels;
}

const fmt = (s) => {
  if (!s && s !== 0) return '';
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

const LABEL = {
  idle: 'Ready',
  connecting: 'Connecting',
  listening: 'Listening',
  speaking: 'Speaking',
  ended: 'Ended',
  error: 'Error',
};

/** Clock + status chip for the dark call header. */
export default function BuddyStatusPill({ muted = false }) {
  const status = useBuddyStore(s => s.live.status);
  const elapsed = useBuddyStore(s => s.live.elapsedSec);
  const live = status === 'listening' || status === 'speaking';
  const levels = useMicLevel(status === 'listening' && !muted);

  const text = muted && live ? 'Muted' : (LABEL[status] || status);
  const tone = status === 'error'
    ? 'bg-red-500/15 text-red-300'
    : muted || !live
      ? 'bg-white/10 text-[#A9B3C4]'
      : 'bg-sky-500/15 text-sky-300';

  return (
    <div className="flex items-center gap-3">
      {live && (
        <span className="text-xs tabular-nums text-[#7D889B]">{fmt(elapsed)}</span>
      )}
      <span className={`inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors duration-200 ${tone}`}>
        {status === 'listening' && !muted ? (
          <span className="flex h-3 items-center gap-[2px]" aria-hidden="true">
            {levels.map((lvl, i) => (
              <span
                key={i}
                className="block w-[2px] origin-center rounded-full bg-current"
                style={{ height: 12, transform: `scaleY(${0.25 + lvl * 0.75})`, transition: 'transform 90ms linear' }}
              />
            ))}
          </span>
        ) : (
          <span className={`h-1.5 w-1.5 rounded-full bg-current ${status === 'connecting' ? 'shimmer' : ''}`} />
        )}
        {text}
      </span>
    </div>
  );
}
