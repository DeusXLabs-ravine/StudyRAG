export const docTitle = (doc) => (doc.title || doc.originalName || doc.url || 'Untitled').replace(/.(pdf|docx?|pptx?|txt|md)$/i, '');

export function docMeta(doc) {
  if (doc.sourceType === 'url') return 'Link';
  if (doc.sourceType === 'note') return 'Note';
  if (doc.sourceType === 'topic') return 'Topic';
  const ext = (doc.fileType || (doc.originalName || '').match(/\.[a-z0-9]{2,5}$/i)?.[0] || '').replace('.', '').toUpperCase();
  const pages = doc.pageCount || doc.extractedMetadata?.pageCount;
  return [ext || 'File', pages ? `${pages} pages` : null].filter(Boolean).join(' · ');
}

export function docDate(doc) {
  const raw = doc.createdAt || doc.uploadDate;
  if (!raw) return '';
  const date = new Date(raw);
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(date).setHours(0, 0, 0, 0)) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return date.toLocaleDateString('en-GB', { weekday: 'short' });
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function docSub(doc) {
  if (doc.url) return doc.url.replace(/^https?:\/\/(www\.)?/, '');
  const date = docDate(doc);
  return date ? `Added ${date}` : '';
}

export const QUALITY = {
  trusted: { label: 'Trusted', cls: 'chip-accent' },
  acceptable: { label: 'Acceptable', cls: '' },
  unverified: { label: 'Unverified', cls: '!bg-orange-50 !text-orange-800' },
};
