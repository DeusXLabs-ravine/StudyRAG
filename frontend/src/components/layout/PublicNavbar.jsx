import { Link, useLocation } from 'react-router-dom';
import BrandMark from '../ui/BrandMark';
import useAuthStore from '../../store/authStore';

const LINKS = [
  { name: 'Features', path: '/features' },
  { name: 'Pricing', path: '/pricing' },
  { name: 'About', path: '/about' },
];

/**
 * Pill navigation that sits at the top of the white sheet on public pages
 * (see PublicShell). The current page is an ink pill, the rest are soft pills.
 */
export default function PublicNavbar() {
  const { pathname } = useLocation();
  const user = useAuthStore(s => s.user);
  const profile = useAuthStore(s => s.profile);
  const signedIn = Boolean(user && profile?.onboardingCompleted);

  return (
    <nav aria-label="Main" className="flex flex-wrap items-center gap-2">
      <Link to="/" className="mr-3 flex items-center gap-2 text-ink hover:text-ink">
        <BrandMark className="h-[26px] w-[26px]" />
        <span className="text-base font-bold tracking-[-0.01em]">StudyRAG</span>
      </Link>

      {LINKS.map(({ name, path }) => {
        const on = pathname === path;
        return (
          <Link
            key={path}
            to={path}
            aria-current={on ? 'page' : undefined}
            className={[
              'rounded-full px-3.5 py-[7px] text-[13px] font-medium transition-[background-color,color,scale] duration-150 active:scale-[0.97]',
              on ? 'bg-ink text-white hover:text-white' : 'bg-gray-100 text-ink hover:bg-gray-200 hover:text-ink',
            ].join(' ')}
          >
            {name}
          </Link>
        );
      })}

      <div className="flex-1" />

      {signedIn ? (
        <Link to="/study" className="btn btn-primary">Open app</Link>
      ) : (
        <>
          <Link to="/documents" className="rounded-full px-3.5 py-[7px] text-[13px] font-semibold text-ink hover:text-sky-700">
            Sign in
          </Link>
          <Link to="/documents" className="btn btn-primary">Get started</Link>
        </>
      )}
    </nav>
  );
}
