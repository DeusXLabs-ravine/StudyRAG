import { useEffect, useRef, useState } from 'react';
import { BookOpen, Check, ChevronDown, X } from 'lucide-react';
import { listDocuments } from '../../services/documentService';
import useBuddyStore from '../../store/buddyStore';

/**
 * BuddyDocumentPicker
 *
 * Pre-session pickable: the user chooses ONE document for Buddy to hold in
 * mind during the session. The selection flows into `sessionContext` and the
 * backend composes it into the system prompt / kickstart. If nothing is
 * picked, Buddy just opens freeform.
 *
 * Small and flat: a button flips an inline panel with a searchable list.
 */
export default function BuddyDocumentPicker() {
  const documentId    = useBuddyStore(s => s.sessionContext.documentId);
  const documentTitle = useBuddyStore(s => s.sessionContext.documentTitle);
  const setSessionContext = useBuddyStore(s => s.setSessionContext);

  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [docs, setDocs] = useState([]);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const rootRef = useRef(null);

  // Fetch on first open so we don't hit the API on every /buddy mount.
  useEffect(() => {
    if (!open || docs.length) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const list = await listDocuments();
        if (!cancelled) setDocs(Array.isArray(list) ? list : []);
      } catch (err) {
        if (!cancelled) setError(err?.message || 'Could not load your documents.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [open, docs.length]);

  // Click-outside close
  useEffect(() => {
    if (!open) return;
    const onClick = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

  // vectorStore.formatDoc() returns { originalName, filename, ... } — no `title`.
  // Strip the extension from originalName for a cleaner display title.
  const titleOf = (doc) => {
    const raw = doc?.originalName || doc?.filename || '';
    if (!raw) return 'Untitled document';
    return raw.replace(/\.[a-z0-9]{1,6}$/i, '') || raw;
  };

  // Normalise the file type so BuddyShell can decide whether to mount the PDF
  // viewer. We check `fileType` (e.g. '.pdf' or 'pdf') but also fall back to
  // the originalName extension. Always strip any leading dot so comparisons
  // like ft === 'pdf' work regardless of how the backend stored the extension.
  const fileTypeOf = (doc) => {
    if (!doc) return null;
    const ft = (doc.fileType || '').toLowerCase().replace(/^\./, '').trim();
    if (ft) return ft;
    const raw = doc.originalName || doc.filename || '';
    const m = raw.match(/\.([a-z0-9]{1,6})$/i);
    return m ? m[1].toLowerCase() : null;
  };

  const pick = (doc) => {
    const ft = fileTypeOf(doc);
    setSessionContext({
      documentId: doc.id,
      documentTitle: titleOf(doc),
      documentFileType: ft,
      documentIsPdf: ft === 'pdf',
    });
    setOpen(false);
  };

  const clear = (e) => {
    e.stopPropagation();
    setSessionContext({
      documentId: null,
      documentTitle: null,
      documentFileType: null,
      documentIsPdf: false,
    });
  };

  const filtered = query.trim()
    ? docs.filter(d => titleOf(d).toLowerCase().includes(query.trim().toLowerCase()))
    : docs;

  return (
    <div ref={rootRef} className="relative w-full">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className={[
          'flex h-10 w-full items-center gap-2.5 rounded-xl border px-3 text-[13px] transition-[border-color,background-color] duration-150',
          documentId ? 'border-sky-500 bg-sky-50 text-sky-900' : 'border-gray-200 bg-white text-gray-700 hover:border-sky-300',
        ].join(' ')}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <BookOpen className="h-4 w-4 flex-none" />
        <span className="flex-1 truncate text-left">
          {documentTitle
            ? <span className="font-semibold">{documentTitle}</span>
            : 'Choose from your library'}
        </span>
        {documentId ? (
          <span
            role="button"
            tabIndex={0}
            onClick={clear}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clear(e); } }}
            className="grid h-6 w-6 cursor-pointer place-items-center rounded-full hover:bg-sky-100"
            aria-label="Clear selected document"
          >
            <X className="h-3.5 w-3.5" />
          </span>
        ) : (
          <ChevronDown className={`h-4 w-4 text-gray-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
        )}
      </button>

      {open && (
        <div
          className="pop absolute z-40 mt-1.5 flex max-h-72 w-full origin-top flex-col overflow-hidden rounded-2xl border border-line bg-white py-2 shadow-[0_12px_32px_rgba(11,18,32,0.10)]"
          role="listbox"
        >
          <div className="border-b border-line px-3 pb-2">
            <input
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search your library"
              className="field h-9"
              autoFocus
            />
          </div>
          <div className="flex-1 overflow-y-auto py-1">
            {loading && <div className="px-3 py-4 text-xs text-gray-500">Loading your library…</div>}
            {!loading && error && <div className="px-3 py-3 text-xs text-[#B42318]">{error}</div>}
            {!loading && !error && filtered.length === 0 && (
              <div className="px-3 py-4 text-xs text-gray-500">
                {docs.length === 0 ? 'Nothing in your library yet.' : 'No matches.'}
              </div>
            )}
            {!loading && !error && filtered.map(doc => {
              const selected = doc.id === documentId;
              const title = titleOf(doc);
              const sub = doc.sourceType === 'url' ? doc.sourceUrl
                : doc.sourceType === 'note' ? 'Note'
                : doc.sourceType === 'topic' ? 'Topic'
                : doc.fileType || null;
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => pick(doc)}
                  className={[
                    'flex w-full items-start gap-2.5 px-3 py-2 text-left transition-colors duration-150',
                    selected ? 'bg-sky-50 text-sky-900' : 'text-ink hover:bg-gray-50',
                  ].join(' ')}
                  role="option"
                  aria-selected={selected}
                >
                  <BookOpen className={`mt-0.5 h-4 w-4 flex-none ${selected ? 'text-sky-600' : 'text-gray-400'}`} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium">{title}</div>
                    {sub && <div className="truncate text-[11px] text-gray-500">{sub}</div>}
                  </div>
                  {selected && <Check className="h-4 w-4 flex-none text-sky-600" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
