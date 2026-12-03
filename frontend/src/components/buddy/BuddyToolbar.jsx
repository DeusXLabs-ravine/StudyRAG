import { useState } from 'react';
import { Mic, MicOff, PhoneOff, Send } from 'lucide-react';
import useBuddyStore from '../../store/buddyStore';

/**
 * Call controls for the dark live screen: mute, type-instead field, End.
 * The Sage handoff offer sits above it as a pill.
 */
export default function BuddyToolbar({
  muted,
  onToggleMute,
  onHangUp,
  onSendText,
  onAcceptSageHandoff,
}) {
  const [draft, setDraft] = useState('');
  const status = useBuddyStore(s => s.live.status);
  const name = useBuddyStore(s => s.profile?.name);
  const sageHandoff = useBuddyStore(s => s.live.sageHandoff);
  const isActive = status === 'listening' || status === 'speaking';

  const submit = (e) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    onSendText?.(text);
    setDraft('');
  };

  return (
    <div className="flex w-full flex-col items-center gap-3">
      {sageHandoff && onAcceptSageHandoff && (
        <div className="pop flex items-center gap-2.5 rounded-full bg-white/[0.06] py-2 pl-3.5 pr-2 text-xs text-[#CBD3DF] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]">
          <span>{sageHandoff.reason || 'This one needs worked steps. Hand it to Sage?'}</span>
          <button
            type="button"
            onClick={onAcceptSageHandoff}
            className="btn btn-sm h-[26px] bg-white px-2.5 text-ink hover:bg-gray-100 hover:text-ink"
          >
            Open in Chat
          </button>
        </div>
      )}

      <div className="flex w-full max-w-[620px] items-center gap-2 rounded-full bg-white/[0.06] p-1.5 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]">
        <button
          type="button"
          onClick={onToggleMute}
          disabled={!isActive}
          aria-label={muted ? 'Unmute mic' : 'Mute mic'}
          aria-pressed={muted}
          className={[
            'grid h-10 w-10 flex-none place-items-center rounded-full transition-[background-color,color,scale] duration-150 active:scale-95 disabled:opacity-40',
            muted ? 'bg-white text-ink' : 'bg-white/10 text-white hover:bg-white/15',
          ].join(' ')}
        >
          {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>

        <form onSubmit={submit} className="flex min-w-0 flex-1 items-center gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={`Type to ${name || 'your buddy'} instead`}
            aria-label="Send a text message"
            className="h-10 min-w-0 flex-1 bg-transparent px-1.5 text-[13px] text-white outline-none placeholder:text-[#7D889B]"
          />
          {draft.trim() && isActive && (
            <button
              type="submit"
              aria-label="Send message"
              className="pop grid h-8 w-8 flex-none place-items-center rounded-full bg-sky-500 text-white transition-[scale,background-color] duration-150 hover:bg-sky-400 active:scale-95"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          )}
        </form>

        <button
          type="button"
          onClick={onHangUp}
          className="btn h-10 flex-none gap-1.5 bg-[#DC2626] px-[18px] text-white hover:bg-[#B91C1C] hover:text-white active:scale-[0.97]"
        >
          <PhoneOff className="h-4 w-4" />
          End
        </button>
      </div>
    </div>
  );
}
