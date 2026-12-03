import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search, Star, Trash2, LayoutGrid, List, ChevronRight } from 'lucide-react';
import useDocumentStore from '../store/documentStore';
import useCourseStore from '../store/courseStore';
import { listModules } from '../services/moduleService';
import * as analyticsService from '../services/analyticsService';
import { useSubscription } from '../hooks/useSubscription';
import UpgradeModal from '../components/paywall/UpgradeModal';
import ProcessingCard from '../components/feedback/ProcessingCard';
import { Skeleton } from '../components/feedback/Skeleton';
import { Segmented, Progress, EmptyBlock, Spinner } from '../components/ui/kit';
import { docTitle, docMeta, docSub, QUALITY } from '../utils/docDisplay';

const BUSY = ['uploading', 'registering', 'processing'];

export default function Library() {
  const navigate = useNavigate();
  const {
    documents, loading,
    fetchDocuments, deleteDocument, refreshDocument, togglePrimary,
  } = useDocumentStore();
  const { courses, fetchCourses } = useCourseStore();
  const { docLimit, docLimitLabel, docCount, isAtDocLimit, isUnlimited } = useSubscription();
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [view, setView] = useState('grid'); // 'grid' | 'list'
  const [activeCourse, setActiveCourse] = useState('all');
  const processingIdsRef = useRef(new Set());
  const pendingRedirectRef = useRef(null);

  useEffect(() => {
    fetchDocuments();
    fetchCourses();
  }, [fetchDocuments, fetchCourses]);

  useEffect(() => {
    const processing = (documents || []).filter(d => d.status === 'processing');
    const processingIds = new Set(processing.map(d => d.id));
    for (const id of processingIdsRef.current) {
      if (!processingIds.has(id)) {
        const doc = (documents || []).find(d => d.id === id);
        if (doc?.status === 'ready' && !pendingRedirectRef.current) {
          pendingRedirectRef.current = id;
        }
      }
    }
    processingIdsRef.current = processingIds;
    if (processing.length === 0 && !pendingRedirectRef.current) return;
    const interval = setInterval(async () => {
      processing.forEach(doc => refreshDocument(doc.id));
      if (pendingRedirectRef.current) {
        try {
          const { modules } = await listModules(pendingRedirectRef.current);
          if (modules?.length > 0) {
            const id = pendingRedirectRef.current;
            pendingRedirectRef.current = null;
            navigate(`/document/${id}`);
          }
        } catch { /* retry */ }
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [documents, refreshDocument, navigate]);

  const handleDelete = useCallback(async (id, e) => {
    e?.stopPropagation();
    if (window.confirm('Delete this document? This cannot be undone.')) {
      await deleteDocument(id);
    }
  }, [deleteDocument]);

  const handleTogglePrimary = useCallback(async (id, current, e) => {
    e?.stopPropagation();
    await togglePrimary(id, !current);
  }, [togglePrimary]);

  // Per-document completion comes from analytics; the list itself does not carry it.
  const [progressById, setProgressById] = useState({});
  useEffect(() => {
    analyticsService.getOverview()
      .then(o => setProgressById(Object.fromEntries((o?.docMastery || []).map(d => [d.id, d.completion]))))
      .catch(() => {});
  }, []);

  const counts = useMemo(() => {
    const docs = documents || [];
    return {
      all: docs.length,
      ready: docs.filter(d => d.status === 'ready').length,
      processing: docs.filter(d => BUSY.includes(d.status)).length,
      failed: docs.filter(d => d.status === 'failed').length,
    };
  }, [documents]);

  // Filtering
  const filtered = useMemo(() => {
    return (documents || []).filter(doc => {
      const matchesStatus = statusFilter === 'all'
        || (statusFilter === 'processing' ? BUSY.includes(doc.status) : doc.status === statusFilter);
      const matchesCourse = activeCourse === 'all' || doc.courseId === activeCourse;
      const q = search.toLowerCase();
      const matchesSearch = !q ||
        docTitle(doc).toLowerCase().includes(q) ||
        (doc.url || '').toLowerCase().includes(q);
      return matchesStatus && matchesCourse && matchesSearch;
    }).sort((a, b) => new Date(b.createdAt || b.uploadDate || 0) - new Date(a.createdAt || a.uploadDate || 0));
  }, [documents, statusFilter, activeCourse, search]);

  const usedCourses = useMemo(() => {
    const ids = new Set((documents || []).map(d => d.courseId).filter(Boolean));
    return courses.filter(c => ids.has(c.id));
  }, [courses, documents]);

  const quotaPct = isUnlimited ? 100 : Math.min((docCount / docLimit) * 100, 100);
  const filtering = Boolean(search) || statusFilter !== 'all' || activeCourse !== 'all';
  const clearFilters = () => { setSearch(''); setStatusFilter('all'); setActiveCourse('all'); };
  const addDocument = () => (isAtDocLimit ? setShowUpgradeModal(true) : navigate('/library/new'));

  const rowProps = (doc) => ({
    doc,
    progress: progressById[doc.id] || 0,
    onOpen: () => navigate(`/document/${doc.id}`),
    onDelete: (e) => { e.preventDefault(); handleDelete(doc.id, e); },
    onStar: (e) => { e.preventDefault(); handleTogglePrimary(doc.id, doc.isPrimary, e); },
  });

  return (
    <div className="page !gap-[18px]">
      {showUpgradeModal && <UpgradeModal feature="documents" onClose={() => setShowUpgradeModal(false)} />}

      <header className="rise flex flex-wrap items-end gap-4">
        <div className="min-w-[220px] flex-1">
          <h1 className="title-page">Library</h1>
          <p className="mt-1 text-[13px] text-gray-500">Everything you’ve uploaded, linked or generated.</p>
        </div>
        <div className="flex min-w-[180px] flex-col gap-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-gray-500">Documents</span>
            <span className="font-semibold tabular-nums">{isUnlimited ? `${counts.all} · unlimited` : `${docCount} / ${docLimitLabel}`}</span>
          </div>
          <Progress value={quotaPct} color={!isUnlimited && isAtDocLimit ? '#B42318' : undefined} />
        </div>
        <button type="button" onClick={addDocument} className="btn btn-primary">
          <Plus className="h-3.5 w-3.5" />Add document
        </button>
      </header>

      <div className="rise flex flex-wrap items-center gap-2" style={{ animationDelay: '40ms' }}>
        <label className="flex h-9 min-w-[220px] flex-1 items-center gap-2 rounded-full bg-gray-100 px-3 text-gray-400 focus-within:ring-2 focus-within:ring-sky-500/40">
          <Search className="h-3.5 w-3.5 flex-none" />
          <input
            type="search"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by title or URL"
            aria-label="Search documents"
            className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none focus-visible:outline-none"
          />
        </label>
        <Segmented
          value={statusFilter}
          onChange={setStatusFilter}
          options={[['all', 'All', counts.all], ['ready', 'Ready', counts.ready], ['processing', 'Processing', counts.processing], ['failed', 'Needs attention', counts.failed]]}
        />
        <Segmented
          value={view}
          onChange={setView}
          options={[
            { value: 'grid', title: 'Grid view', label: <LayoutGrid className="h-3.5 w-3.5" /> },
            { value: 'list', title: 'List view', label: <List className="h-3.5 w-3.5" /> },
          ]}
        />
      </div>

      {usedCourses.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs text-gray-400">Courses</span>
          {[{ id: 'all', name: 'All' }, ...usedCourses].map(c => (
            <button
              key={c.id}
              type="button"
              aria-pressed={activeCourse === c.id}
              onClick={() => setActiveCourse(c.id)}
              className={`h-7 whitespace-nowrap rounded-full border px-3 text-xs font-medium transition-colors ${activeCourse === c.id ? 'border-ink bg-ink text-white' : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'}`}
            >
              {c.name}
            </button>
          ))}
        </div>
      )}

      {loading && !(documents || []).length ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-2">
          {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-[168px] !rounded-2xl" />)}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyBlock
          title={filtering ? 'Nothing matches' : 'Your library is empty'}
          body={filtering ? 'Try a different search or clear the filter.' : 'Upload a PDF, paste a link or drop in notes to start studying.'}
        >
          {filtering
            ? <button type="button" onClick={clearFilters} className="btn btn-soft btn-sm">Clear filters</button>
            : <button type="button" onClick={addDocument} className="btn btn-primary btn-sm"><Plus className="h-3.5 w-3.5" />Add document</button>}
        </EmptyBlock>
      ) : view === 'grid' ? (
        <section key="grid" className="stagger grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-2">
          {filtered.map(doc => (
            BUSY.includes(doc.status) ? (
              <ProcessingCard
                key={doc.id}
                documentId={doc.id}
                title={docTitle(doc)}
                status={doc.status}
                metadata={doc.extractedMetadata}
                onReady={() => refreshDocument(doc.id)}
              />
            ) : <DocCard key={doc.id} {...rowProps(doc)} />
          ))}
        </section>
      ) : (
        <section key="list" className="rise card overflow-hidden">
          <div className="hidden grid-cols-[minmax(0,1fr)_110px_90px_130px_56px] gap-3 border-b border-gray-100 px-4 py-2 text-[11px] text-gray-400 md:grid">
            <span>Title</span><span>Source</span><span>Modules</span><span>Progress</span><span />
          </div>
          {filtered.map(doc => <DocRow key={doc.id} {...rowProps(doc)} />)}
        </section>
      )}
    </div>
  );
}

function StarButton({ doc, onStar }) {
  return (
    <button
      type="button"
      onClick={onStar}
      aria-pressed={!!doc.isPrimary}
      aria-label={doc.isPrimary ? 'Remove star' : 'Star'}
      className={`flex h-6 w-6 items-center justify-center rounded-md hover:bg-gray-100 ${doc.isPrimary ? 'text-ink' : 'text-gray-300 hover:text-gray-500'}`}
    >
      <Star className={`h-3.5 w-3.5 ${doc.isPrimary ? 'fill-current' : ''}`} />
    </button>
  );
}

function DeleteButton({ onDelete }) {
  return (
    <button
      type="button"
      onClick={onDelete}
      aria-label="Delete document"
      className="flex h-6 w-6 items-center justify-center rounded-md text-gray-300 opacity-0 transition-opacity hover:bg-red-50 hover:text-danger focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
    >
      <Trash2 className="h-3.5 w-3.5" />
    </button>
  );
}

// The card is a clickable div (not a button) so Star and Delete can nest inside it.
const openOnKey = (onOpen) => (e) => {
  if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onOpen(); }
};

function DocCard({ doc, progress, onOpen, onDelete, onStar }) {
  const quality = QUALITY[doc.qualityTier];
  const writing = doc.extractedMetadata?.modulesStatus === 'generating';
  return (
    <div
      role="link"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={openOnKey(onOpen)}
      className="card-link group flex min-h-[168px] cursor-pointer flex-col gap-2.5 p-3.5"
    >
      <div className="flex items-center justify-between text-[11px] text-gray-400">
        <span>{docMeta(doc)}</span>
        <span className="-my-1 -mr-1 flex">
          <DeleteButton onDelete={onDelete} />
          <StarButton doc={doc} onStar={onStar} />
        </span>
      </div>
      <div className="line-clamp-2 text-sm font-semibold leading-snug">{docTitle(doc)}</div>
      <div className="-mt-1.5 truncate text-[11px] text-gray-400">{doc.status === 'failed' ? <span className="text-danger">Processing failed</span> : docSub(doc)}</div>
      <div className="mt-auto flex items-center gap-2">
        <Progress value={progress} className="flex-1" />
        <span className="text-xs font-semibold tabular-nums">{progress}%</span>
      </div>
      <div className="flex flex-wrap gap-1">
        {writing
          ? <span className="chip chip-accent"><Spinner className="h-2.5 w-2.5" />Writing modules</span>
          : doc.moduleCount > 0 && <span className="chip">{doc.moduleCount} modules</span>}
        {quality && <span className={`chip ${quality.cls}`}>{quality.label}</span>}
      </div>
    </div>
  );
}

function DocRow({ doc, progress, onOpen, onDelete, onStar }) {
  const busy = BUSY.includes(doc.status);
  return (
    <div
      role="link"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={openOnKey(onOpen)}
      className="group grid cursor-pointer grid-cols-[minmax(0,1fr)_56px] items-center gap-3 border-b border-gray-50 px-4 py-[11px] text-[13px] transition-colors last:border-0 hover:bg-gray-50 md:grid-cols-[minmax(0,1fr)_110px_90px_130px_56px]"
    >
      <span className="min-w-0">
        <span className="block truncate font-semibold">{docTitle(doc)}</span>
        <span className="block truncate text-[11px] text-gray-400">{docSub(doc)}</span>
      </span>
      <span className="hidden text-gray-500 md:block">{docMeta(doc)}</span>
      <span className="hidden tabular-nums text-gray-500 md:block">{doc.moduleCount || '–'}</span>
      <span className="hidden items-center gap-2 md:flex">
        {busy ? <span className="flex items-center gap-1.5 text-xs text-sky-700"><Spinner />Processing</span> : (
          <>
            <Progress value={progress} className="flex-1" />
            <span className="w-8 text-xs tabular-nums">{progress}%</span>
          </>
        )}
      </span>
      <span className="flex items-center justify-end">
        <DeleteButton onDelete={onDelete} />
        <StarButton doc={doc} onStar={onStar} />
        <ChevronRight className="hidden h-3.5 w-3.5 text-gray-300 md:block" />
      </span>
    </div>
  );
}
