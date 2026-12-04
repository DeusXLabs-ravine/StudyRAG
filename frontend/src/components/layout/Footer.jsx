import { Link } from 'react-router-dom';

/** Slim footer that sits on the canvas, below the white sheet. */
export default function Footer({ className = '' }) {
  const year = new Date().getFullYear();
  return (
    <footer className={`flex flex-wrap items-center justify-between gap-3 px-4 pb-2 pt-1 text-xs text-gray-500 ${className}`}>
      <span>© {year} StudyRAG</span>
      <div className="flex items-center gap-4">
        <Link to="/privacy" className="text-gray-500 hover:text-ink">Privacy</Link>
        <Link to="/terms" className="text-gray-500 hover:text-ink">Terms</Link>
        <a href="mailto:support@studyrag.co" className="text-gray-500 hover:text-ink">Contact</a>
      </div>
    </footer>
  );
}
