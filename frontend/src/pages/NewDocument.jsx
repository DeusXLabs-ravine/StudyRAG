import { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Upload, Link2, StickyNote, Search, ArrowLeft } from 'lucide-react';
import { FileUpload } from '@/components/ui/file-upload';
import useDocumentStore from '../store/documentStore';
import { useSubscription } from '../hooks/useSubscription';
import UpgradeModal from '../components/paywall/UpgradeModal';

const TABS = [
  { id: 'file',  label: 'Upload',  icon: Upload },
  { id: 'url',   label: 'Link',    icon: Link2 },
  { id: 'note',  label: 'Paste',   icon: StickyNote },
  { id: 'topic', label: 'Topic',   icon: Search },
];

export default function NewDocument() {
  const navigate = useNavigate();
  const { uploadDocument, addUrl, addNote, addTopic } = useDocumentStore();
  const { isAtDocLimit } = useSubscription();
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [tab, setTab] = useState('file');

  // URL tab
  const [urlInput, setUrlInput] = useState('');
  const [urlLoading, setUrlLoading] = useState(false);

  // Note tab
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteLoading, setNoteLoading] = useState(false);

  // Topic tab
  const [topicInput, setTopicInput] = useState('');
  const [topicDesc, setTopicDesc] = useState('');
  const [topicLoading, setTopicLoading] = useState(false);

  const checkLimit = () => {
    if (isAtDocLimit) { setShowUpgradeModal(true); return false; }
    return true;
  };

  const handleFiles = useCallback((files) => {
    if (!checkLimit()) return;
    files.forEach(file => uploadDocument(file).catch(() => {}));
    navigate('/library');
  }, [uploadDocument, navigate]);

  const handleUrl = async (e) => {
    e.preventDefault();
    if (!urlInput.trim() || !checkLimit()) return;
    setUrlLoading(true);
    try {
      await addUrl(urlInput.trim());
      navigate('/library');
    } catch { /* error in store */ }
    finally { setUrlLoading(false); }
  };

  const handleNote = async (e) => {
    e.preventDefault();
    if (!noteContent.trim() || !checkLimit()) return;
    setNoteLoading(true);
    try {
      await addNote(noteTitle.trim(), noteContent.trim());
      navigate('/library');
    } catch { /* error in store */ }
    finally { setNoteLoading(false); }
  };

  const handleTopic = async (e) => {
    e.preventDefault();
    if (!topicInput.trim() || !checkLimit()) return;
    setTopicLoading(true);
    try {
      await addTopic(topicInput.trim(), topicDesc.trim());
      navigate('/library');
    } catch { /* error in store */ }
    finally { setTopicLoading(false); }
  };

  return (
    <div className="page max-w-2xl stagger">
      {showUpgradeModal && (
        <UpgradeModal feature="documents" onClose={() => setShowUpgradeModal(false)} />
      )}

      {/* Back */}
      <button
        onClick={() => navigate('/library')}
        className="btn btn-soft btn-sm self-start"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Library
      </button>

      <h1 className="title-page">Add document</h1>
      <p className="mb-1 text-sm text-gray-500">Upload a file, paste a URL, add notes, or generate from a topic.</p>

      {/* Segmented tabs */}
      <div className="flex gap-1 rounded-full bg-gray-100 p-1">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-2 text-[13px] font-semibold transition-[background-color,color,scale] duration-150 active:scale-[0.97] ${
 tab === id
 ? 'bg-ink text-white'
 : 'text-gray-500 hover:text-gray-700'
 }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {/* Tab panels */}
      <div className="rise overflow-hidden rounded-2xl border border-line">
        {tab === 'file' && (
          <div className="p-2">
            <div className="border-2 border-dashed border-gray-200 hover:border-sky-300 rounded-xl overflow-hidden transition-colors">
              <FileUpload onChange={handleFiles} />
            </div>
          </div>
        )}

        {tab === 'url' && (
          <form onSubmit={handleUrl} className="p-6 space-y-4">
            <div>
              <label className="field-label">
                Web URL
              </label>
              <input
                type="url"
                value={urlInput}
                onChange={e => setUrlInput(e.target.value)}
                placeholder="https://example.com/article"
                className="field w-full"
              />
              <p className="text-xs text-gray-500 mt-1.5">Articles, Wikipedia pages, blog posts, documentation.</p>
            </div>
            <button
              type="submit"
              disabled={urlLoading || !urlInput.trim()}
              className="btn btn-primary btn-lg w-full"
            >
              {urlLoading ? 'Adding...' : 'Add URL'}
            </button>
          </form>
        )}

        {tab === 'note' && (
          <form onSubmit={handleNote} className="p-6 space-y-4">
            <div>
              <label className="field-label">
                Title (optional)
              </label>
              <input
                type="text"
                value={noteTitle}
                onChange={e => setNoteTitle(e.target.value)}
                placeholder="My notes on..."
                className="field w-full"
              />
            </div>
            <div>
              <label className="field-label">
                Content
              </label>
              <textarea
                value={noteContent}
                onChange={e => setNoteContent(e.target.value)}
                placeholder="Paste or type your notes here..."
                rows={8}
                className="field w-full resize-none"
              />
            </div>
            <button
              type="submit"
              disabled={noteLoading || !noteContent.trim()}
              className="btn btn-primary btn-lg w-full"
            >
              {noteLoading ? 'Saving...' : 'Save notes'}
            </button>
          </form>
        )}

        {tab === 'topic' && (
          <form onSubmit={handleTopic} className="p-6 space-y-4">
            <div>
              <label className="field-label">
                Topic
              </label>
              <input
                type="text"
                value={topicInput}
                onChange={e => setTopicInput(e.target.value)}
                placeholder="e.g. Photosynthesis, World War II, React hooks"
                className="field w-full"
              />
            </div>
            <div>
              <label className="field-label">
                Additional context (optional)
              </label>
              <textarea
                value={topicDesc}
                onChange={e => setTopicDesc(e.target.value)}
                placeholder="Any specific angle, level (beginner/advanced), or focus area..."
                rows={3}
                className="field w-full resize-none"
              />
            </div>
            <p className="text-xs text-gray-500">A document with study modules is generated from this topic.</p>
            <button
              type="submit"
              disabled={topicLoading || !topicInput.trim()}
              className="btn btn-primary btn-lg w-full"
            >
              {topicLoading ? 'Generating...' : 'Generate from topic'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
