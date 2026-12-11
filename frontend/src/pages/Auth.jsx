import { useState } from 'react';
import { Mail, ArrowLeft, Inbox } from 'lucide-react';
import { toast } from 'sonner';
import useAuthStore from '../store/authStore';
import BrandMark from '../components/ui/BrandMark';
import { Spinner } from '../components/ui/kit';

export default function Auth() {
  const [step, setStep] = useState('email'); // 'email' | 'sent'
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const { sendMagicLink, signInWithGoogle, signInWithApple, loginWithPin } = useAuthStore();
  const [school, setSchool] = useState({ schoolCode: '', username: '', pin: '' });

  const handleSchoolLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await loginWithPin(school);
    } catch (err) {
      toast.error('Could not sign in', { description: err.message || 'Check your school code, username and PIN.' });
    } finally {
      setLoading(false);
    }
  };

  const startCooldown = () => {
    setResendCooldown(60);
    const interval = setInterval(() => {
      setResendCooldown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const handleSendLink = async (e) => {
    e.preventDefault();
    if (!email.trim()) return;
    setLoading(true);
    try {
      await sendMagicLink(email.trim());
      setStep('sent');
      startCooldown();
      toast.success('Sign-in link sent', {
        description: `Check ${email} to sign in.`,
        icon: <Inbox className="h-4 w-4 text-sky-600" />
      });
    } catch (err) {
      toast.error('Could not send the link', {
        description: err.message || 'Failed to send sign-in link'
      });
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (resendCooldown > 0) return;
    setLoading(true);
    try {
      await sendMagicLink(email.trim());
      startCooldown();
      toast.success('New link sent', {
        description: 'Check your inbox again.',
        icon: <Inbox className="h-4 w-4 text-sky-600" />
      });
    } catch {
      toast.error('Resend failed', {
        description: 'Failed to resend link'
      });
    } finally {
      setLoading(false);
    }
  };

  const handleOAuth = async (provider) => {
    setOauthLoading(provider);
    try {
      if (provider === 'google') await signInWithGoogle();
      else if (provider === 'apple') await signInWithApple();
    } catch (err) {
      toast.error(`Sign in failed`, {
        description: err.message || `Failed to sign in with ${provider}`
      });
      setOauthLoading(null);
    }
  };

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-canvas p-3">
      <div className="rise w-full max-w-[420px]">
        <div className="rounded-sheet bg-white p-7 sm:p-8">
          <div className="mb-7">
            <BrandMark className="mb-5 h-9 w-9 text-ink" />
            <h1 className="title-page">
              {step === 'school' ? 'School sign-in' : step === 'email' ? 'Welcome to StudyRAG' : 'Check your email'}
            </h1>
            <p className="mt-2 text-sm text-gray-500">
              {step === 'school'
                ? 'Use the school code, username and PIN your teacher gave you.'
                : step === 'email'
                  ? 'Sign in or create an account to get started.'
                  : `We sent a sign-in link to ${email}.`}
            </p>
          </div>

          {step === 'school' ? (
            <form onSubmit={handleSchoolLogin} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="school-code" className="field-label">School code</label>
                <input id="school-code" className="field" autoComplete="off" autoCapitalize="none" value={school.schoolCode}
                  onChange={(e) => setSchool({ ...school, schoolCode: e.target.value })} required />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="school-user" className="field-label">Username</label>
                <input id="school-user" className="field" autoComplete="username" autoCapitalize="none" value={school.username}
                  onChange={(e) => setSchool({ ...school, username: e.target.value })} required />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="school-pin" className="field-label">PIN</label>
                <input id="school-pin" className="field" type="password" inputMode="numeric" autoComplete="current-password" value={school.pin}
                  onChange={(e) => setSchool({ ...school, pin: e.target.value })} required />
              </div>
              <button type="submit" disabled={loading} className="btn btn-primary btn-lg w-full gap-2.5 hover:text-white active:scale-[0.99]">
                {loading && <Spinner className="h-4 w-4 !border-white/30 !border-t-white" />}
                {loading ? 'Signing in' : 'Sign in'}
              </button>
              <button type="button" onClick={() => setStep('email')} className="inline-flex items-center justify-center gap-1 text-[13px] font-medium text-gray-500 hover:text-ink">
                <ArrowLeft className="h-4 w-4" /> Back to email sign-in
              </button>
            </form>
          ) : step === 'email' ? (
            <>
              <div className="mb-5 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => handleOAuth('google')}
                  disabled={oauthLoading !== null}
                  className="btn btn-outline btn-lg w-full gap-2.5 active:scale-[0.99]"
                >
                  {oauthLoading === 'google' ? (
                    <Spinner className="h-4 w-4" />
                  ) : (
                    <svg className="w-5 h-5" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                    </svg>
                  )}
                  Continue with Google
                </button>

                <button
                  type="button"
                  onClick={() => handleOAuth('apple')}
                  disabled={oauthLoading !== null}
                  className="btn btn-ink btn-lg w-full gap-2.5 active:scale-[0.99]"
                >
                  {oauthLoading === 'apple' ? (
                    <Spinner className="h-4 w-4 !border-white/30 !border-t-white" />
                  ) : (
                    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.702z" />
                    </svg>
                  )}
                  Continue with Apple
                </button>
              </div>

              <div className="mb-5 flex items-center gap-3 text-xs text-gray-400">
                <span className="h-px flex-1 bg-gray-100" />
                or
                <span className="h-px flex-1 bg-gray-100" />
              </div>

              <form onSubmit={handleSendLink} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="auth-email" className="field-label">Email address</label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                    <input
                      id="auth-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="field pl-10"
                      required
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading || !email.trim()}
                  className="btn btn-primary btn-lg w-full gap-2.5 hover:text-white active:scale-[0.99]"
                >
                  {loading && <Spinner className="h-4 w-4 !border-white/30 !border-t-white" />}
                  {loading ? 'Sending' : 'Continue with email'}
                </button>
              </form>
              <button type="button" onClick={() => setStep('school')} className="mt-4 w-full text-center text-[13px] font-semibold text-sky-700 transition-colors hover:text-sky-800">
                Signing in from school? Use your school code
              </button>
            </>
          ) : (
            <div>
              <p className="mb-6 text-sm leading-relaxed text-gray-600">
                Click the link in your email to sign in or sign up. If you don&apos;t see it, check your spam folder.
              </p>
              <div className="flex items-center justify-between text-[13px]">
                <button
                  type="button"
                  onClick={() => setStep('email')}
                  className="inline-flex items-center gap-1 font-medium text-gray-500 transition-colors hover:text-ink"
                >
                  <ArrowLeft className="h-4 w-4" /> Change email
                </button>
                <button
                  type="button"
                  onClick={handleResend}
                  disabled={resendCooldown > 0}
                  className="font-semibold text-sky-700 transition-colors hover:text-sky-800 disabled:text-gray-400"
                >
                  {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend link'}
                </button>
              </div>
            </div>
          )}
        </div>

        <p className="mt-4 text-center text-xs text-gray-500">
          By continuing, you agree to our Terms of Service and Privacy Policy.
        </p>
      </div>
    </div>
  );
}
