import { useEffect, useState, useRef } from 'react';
import { getDocument } from '../../services/documentService';
import { Progress, Spinner } from '../ui/kit';

const phases = [
  { key: 'uploading', label: 'Uploading', hint: 'Sending your document to the cloud' },
  { key: 'registering', label: 'Extracting text', hint: 'Reading and parsing your document' },
  { key: 'indexing', label: 'Indexing', hint: 'Organising pages for quick access' },
  { key: 'generating_modules', label: 'Building modules', hint: 'Writing your study modules' },
  { key: 'ready', label: 'Ready', hint: 'Everything is unlocked' },
];

function phaseIndex(status, step) {
  if (status === 'ready') return phases.findIndex(p => p.key === 'ready');
  if (status === 'uploading' || status === 'registering') return phases.findIndex(p => p.key === status);
  if (step === 'indexing') return phases.findIndex(p => p.key === 'indexing');
  if (step === 'generating_modules' || step === 'generating_remaining' || step === 'researching' || step === 'enriching') return phases.findIndex(p => p.key === 'generating_modules');
  // Fallback if processing but no step
  if (status === 'processing') return phases.findIndex(p => p.key === 'indexing'); 
  return 0;
}

export default function ProcessingCard({ documentId, status: initialStatus, metadata: initialMetadata, onReady, title }) {
  const [status, setStatus] = useState(initialStatus || 'uploading');
  const [step, setStep] = useState(initialMetadata?.processingStep || null);
  const [isDelayed, setIsDelayed] = useState(false);
  const cardRef = useRef(null);

  useEffect(() => {
    // Only pull the view to an upload the user just started.
    if (!(documentId || '').startsWith('temp_')) return undefined;
    const timer = setTimeout(() => {
      if (cardRef.current) {
        cardRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 100);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const delayTimer = setTimeout(() => setIsDelayed(true), 15000); // Show delay warning after 15s
    return () => clearTimeout(delayTimer);
  }, []);

  useEffect(() => {
    // If it's a temporary optimistic ID, don't poll the backend yet.
    if ((documentId || '').startsWith('temp_') || status === 'ready' || status === 'failed') return;
    
    const interval = setInterval(async () => {
      try {
        const doc = await getDocument(documentId);
        setStatus(doc.status);
        if (doc.extractedMetadata?.processingStep) {
          setStep(doc.extractedMetadata.processingStep);
        }
        if (doc.status === 'ready') {
          clearInterval(interval);
          onReady?.();
        }
      } catch {
        // silently retry
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [documentId, status, onReady]);

  const currentIdx = Math.max(0, phaseIndex(status, step));
  const phase = phases[currentIdx];
  const failed = status === 'failed';

  return (
    <div ref={cardRef} className="rise flex h-full min-h-[168px] flex-col gap-2.5 rounded-2xl border border-dashed border-sky-200 bg-sky-50/50 p-3.5">
      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-sky-700">
        <span className="flex items-center gap-1.5">
          {!failed && status !== 'ready' && <Spinner />}
          {failed ? <span className="text-danger">Needs attention</span> : phase.label}
        </span>
        {isDelayed && !failed && status !== 'ready' && <span className="font-medium text-gray-500">Taking longer than usual</span>}
      </div>
      <div className="text-sm font-semibold leading-snug">{title || 'Preparing your document'}</div>
      <div className="mt-auto flex flex-col gap-1.5">
        <Progress value={((currentIdx + 1) / phases.length) * 100} className="!bg-sky-100" />
        <span className="text-xs text-gray-500">
          {failed ? 'Processing failed. Please try again.' : `${phase.hint}. You can leave this page.`}
        </span>
      </div>
    </div>
  );
}
