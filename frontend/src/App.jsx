import { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Outlet, useParams, useLocation } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import Rail from './components/layout/Rail';
import useSettingsStore from './store/settingsStore';
import AuthGuard from './components/auth/AuthGuard';
import ErrorBoundary from './components/common/ErrorBoundary';
import Home from './pages/Home';
import Study from './pages/Study';
import Library from './pages/Library';
import NewDocument from './pages/NewDocument';
import Learn from './pages/Learn';
import Chat from './pages/Chat';
import Quiz from './pages/Quiz';
import Flashcards from './pages/Flashcards';
import Me from './pages/Me';
import Exam from './pages/Exam';
import Settings from './pages/Settings';
import Simulations from './pages/Simulations';
import Buddy from './pages/Buddy';
import About from './pages/About';
import Features from './pages/Features';
import Pricing from './pages/Pricing';
import PaymentVerify from './pages/PaymentVerify';
import AuthCallback from './pages/AuthCallback';
import { Toaster } from 'sonner';
import AccessibilityEffects from './components/accessibility/AccessibilityEffects';
import ReadingRuler from './components/accessibility/ReadingRuler';
import BreakReminder from './components/accessibility/BreakReminder';
import LocationObserver from './components/buddy/LocationObserver';
import useAuthStore from './store/authStore';

// Signed-in shell: ink rail on the canvas, page inside a white sheet.
// The rail stays mounted so its active pill can slide between destinations.
function ProtectedLayout() {
  const { pathname } = useLocation();
  return (
    <AuthGuard>
      <div className="flex min-h-[100dvh] gap-3 bg-canvas p-2 pb-[88px] md:p-3">
        <Rail />
        <LocationObserver />
        <main key={pathname.split('/')[1]} className="fade relative flex min-w-0 flex-1 flex-col rounded-sheet bg-white">
          <Outlet />
        </main>
      </div>
    </AuthGuard>
  );
}

export default function App() {
  const initialize = useAuthStore(state => state.initialize);
  useEffect(() => { initialize(); }, [initialize]);
  const reducedMotion = useSettingsStore(state => state.settings.a11y_reduced_motion === 'true');

  return (
    <ErrorBoundary>
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
    <Router>
      <Routes>
        {/* Public routes */}
        <Route path="/" element={<Home />} />
        <Route path="/about" element={<About />} />
        <Route path="/features" element={<Features />} />
        <Route path="/pricing" element={<Pricing />} />
        <Route path="/auth/callback" element={<AuthCallback />} />

        {/* Protected app routes */}
        <Route element={<ProtectedLayout />}>
          {/* Core 4 destinations */}
          <Route path="/study" element={<Study />} />
          <Route path="/library" element={<Library />} />
          <Route path="/library/new" element={<NewDocument />} />
          <Route path="/chat" element={<Chat />} />
          <Route path="/me" element={<Me />} />

          {/* Document detail — new canonical route */}
          <Route path="/document/:documentId" element={<Learn />} />

          {/* Quiz / Flashcards as push-routes (launched from document detail) */}
          <Route path="/quiz" element={<Quiz />} />
          <Route path="/quiz/:documentId" element={<Quiz />} />
          <Route path="/flashcards" element={<Flashcards />} />
          <Route path="/flashcards/:documentId" element={<Flashcards />} />

          {/* Advanced study surfaces */}
          <Route path="/exam" element={<Exam />} />
          <Route path="/simulations" element={<Simulations />} />

          {/* Study Buddy — Max-tier voice partner (page handles its own tier gate) */}
          <Route path="/buddy" element={<Buddy />} />

          {/* Settings kept for deep-links from Me */}
          <Route path="/settings" element={<Settings />} />

          {/* Payments */}
          <Route path="/payment/verify" element={<PaymentVerify />} />

          {/* ── Legacy redirects (Phase 1 backwards-compat) ── */}
          <Route path="/documents" element={<Navigate to="/library" replace />} />
          <Route path="/learn" element={<Navigate to="/library" replace />} />
          <Route path="/learn/:documentId" element={<LegacyLearnRedirect />} />
          <Route path="/analytics" element={<Navigate to="/me" replace />} />
        </Route>
      </Routes>

      <Toaster
        position="bottom-right"
        closeButton
        toastOptions={{
          className: 'rounded-2xl border border-line shadow-[0_12px_32px_rgba(11,18,32,0.12)] p-4',
          style: { fontFamily: 'Outfit, sans-serif' },
        }}
      />
      <AccessibilityEffects />
      <ReadingRuler />
      <BreakReminder />
    </Router>
    </MotionConfig>
    </ErrorBoundary>
  );
}

// Redirect /learn/:id → /document/:id
function LegacyLearnRedirect() {
  const { documentId } = useParams();
  return <Navigate to={`/document/${documentId}`} replace />;
}

