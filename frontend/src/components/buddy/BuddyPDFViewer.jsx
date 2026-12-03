import { useEffect, useRef, useState, useCallback } from 'react';
import { ChevronLeft, ChevronRight, Loader2, X } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { getDocumentViewUrl } from '../../services/documentService';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export default function BuddyPDFViewer({
  documentId,
  documentTitle,
  onPageChange,
  onClose,
}) {
  const canvasRef = useRef(null);
  const wrapperRef = useRef(null);
  const pdfRef = useRef(null);
  const renderTaskRef = useRef(null);

  const [signedUrl, setSignedUrl] = useState(null);
  const [totalPages, setTotalPages] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPageNumber(1);

    (async () => {
      try {
        const { signedUrl: url, totalPages: total } = await getDocumentViewUrl(documentId);
        if (cancelled) return;
        setSignedUrl(url);
        setTotalPages(total || 0);
      } catch (err) {
        if (!cancelled) {
          setError(err?.message || 'Could not load the document');
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [documentId]);

  useEffect(() => {
    if (!signedUrl) return;
    let cancelled = false;

    (async () => {
      try {
        const loadingTask = pdfjsLib.getDocument({ url: signedUrl });
        const pdf = await loadingTask.promise;
        if (cancelled) { pdf.destroy(); return; }
        pdfRef.current = pdf;
        setTotalPages(pdf.numPages);
        setLoading(false);
      } catch (err) {
        if (!cancelled) {
          setError('Could not open PDF');
          setLoading(false);
          console.warn('[BuddyPDFViewer] pdf load failed', err);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        try { renderTaskRef.current.cancel(); } catch { /* noop */ }
      }
      if (pdfRef.current) {
        try { pdfRef.current.destroy(); } catch { /* noop */ }
        pdfRef.current = null;
      }
    };
  }, [signedUrl]);

  const renderPage = useCallback(async (n) => {
    const pdf = pdfRef.current;
    const canvas = canvasRef.current;
    const wrapper = wrapperRef.current;
    if (!pdf || !canvas || !wrapper) return;

    try {
      if (renderTaskRef.current) {
        try { renderTaskRef.current.cancel(); } catch { /* noop */ }
      }
      const page = await pdf.getPage(n);
      const unscaled = page.getViewport({ scale: 1 });
      const containerWidth = Math.max(240, wrapper.clientWidth - 24);
      const scale = Math.min(2.4, containerWidth / unscaled.width);
      const viewport = page.getViewport({ scale });

      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;

      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const task = page.render({ canvasContext: ctx, viewport });
      renderTaskRef.current = task;
      await task.promise;
      renderTaskRef.current = null;
    } catch (err) {
      if (err?.name !== 'RenderingCancelledException') {
        console.warn('[BuddyPDFViewer] render failed', err);
      }
    }
  }, []);

  useEffect(() => {
    if (loading || error) return;
    renderPage(pageNumber);
    onPageChange?.(pageNumber);
  }, [pageNumber, loading, error, renderPage, onPageChange]);

  useEffect(() => {
    if (loading || error) return;
    const onResize = () => renderPage(pageNumber);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [pageNumber, loading, error, renderPage]);

  const goPrev = () => setPageNumber(n => Math.max(1, n - 1));
  const goNext = () => setPageNumber(n => Math.min(totalPages || n, n + 1));

  const onKeyDown = (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); goPrev(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); goNext(); }
  };

  return (
    <div
      className="flex h-full flex-col overflow-hidden rounded-2xl bg-[#F4F1EA] outline-none"
      onKeyDown={onKeyDown}
      tabIndex={0}
    >
      <div className="flex items-center justify-between gap-3 border-b border-[#E6E0D3] px-3.5 py-2.5 text-xs text-[#5B5547]">
        <span className="min-w-0 flex-1 truncate font-semibold text-[#2B2720]" title={documentTitle}>
          {documentTitle || 'Document'}
        </span>
        <span className="flex flex-none items-center gap-1.5 tabular-nums">
          <button
            type="button"
            onClick={goPrev}
            disabled={pageNumber <= 1 || loading || !!error}
            aria-label="Previous page"
            className="grid h-7 w-7 place-items-center rounded-full transition-[background-color,scale] duration-150 hover:bg-[#E6E0D3] active:scale-95 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span>
            <input
              type="number"
              min={1}
              max={totalPages || 1}
              value={pageNumber}
              onChange={(e) => {
                const v = Math.floor(Number(e.target.value) || 1);
                if (v >= 1 && v <= (totalPages || v)) setPageNumber(v);
              }}
              className="w-10 rounded-md border border-[#E6E0D3] bg-white/70 px-1 py-0.5 text-center text-[#2B2720] outline-none focus:border-sky-500"
              aria-label="Go to page"
            />
            <span className="ml-1.5">/ {totalPages || '–'}</span>
          </span>
          <button
            type="button"
            onClick={goNext}
            disabled={!totalPages || pageNumber >= totalPages || loading || !!error}
            aria-label="Next page"
            className="grid h-7 w-7 place-items-center rounded-full transition-[background-color,scale] duration-150 hover:bg-[#E6E0D3] active:scale-95 disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close PDF"
              className="ml-1 grid h-7 w-7 place-items-center rounded-full transition-[background-color,scale] duration-150 hover:bg-[#E6E0D3] active:scale-95"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </span>
      </div>

      <div ref={wrapperRef} className="flex min-h-0 flex-1 items-start justify-center overflow-auto p-3">
        {loading && (
          <div className="flex h-full items-center justify-center gap-2 text-sm text-[#5B5547]">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading PDF…
          </div>
        )}
        {error && !loading && (
          <div className="flex h-full items-center justify-center px-6 text-center text-sm text-[#B42318]">
            {error}
          </div>
        )}
        {!loading && !error && (
          <canvas
            ref={canvasRef}
            className="fade rounded-md bg-white shadow-[0_1px_3px_rgba(43,39,32,0.12)]"
            aria-label={`Page ${pageNumber} of ${totalPages}`}
          />
        )}
      </div>
    </div>
  );
}
