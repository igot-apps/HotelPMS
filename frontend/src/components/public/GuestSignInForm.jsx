import { useEffect, useState } from 'react';
import { ArrowLeft, Loader2, Mail, RotateCw } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../lib/axios';
import { startGuestSession } from '../../lib/guestSession';
import { useHotelWebsite } from '../../lib/hotelWebsite';
import '../../pages/landing.css';

export default function GuestSignInForm({ onSuccess }) {
  const hotel = useHotelWebsite();
  const [step, setStep] = useState('email');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [fullName, setFullName] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState(null);
  const [nameSetup, setNameSetup] = useState(null);
  const [busy, setBusy] = useState(false);
  const [retrySeconds, setRetrySeconds] = useState(0);

  useEffect(() => {
    if (retrySeconds <= 0) return undefined;
    const timer = window.setTimeout(() => setRetrySeconds(value => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [retrySeconds]);

  const retryLabel = retrySeconds >= 60
    ? `${Math.floor(retrySeconds / 60)}:${String(retrySeconds % 60).padStart(2, '0')}`
    : `0:${String(retrySeconds).padStart(2, '0')}`;

  function changeEmail() {
    setStep('email');
    setPassword('');
    setConfirmPassword('');
    setChallenge(null);
    setCode('');
    setRetrySeconds(0);
  }

  function finishSignIn(payload) {
    startGuestSession(payload.guest, payload.token);
    toast.success('Signed in');
    onSuccess?.();
  }

  async function signInWithPassword(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const response = await api.post(hotel ? '/public/auth/hotel/login' : '/public/auth/email/login', { email, password }, { skipErrorToast: true });
      finishSignIn(response.data.data);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not sign in');
    } finally { setBusy(false); }
  }

  async function requestCode(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const intent = step === 'email' && !challenge ? 'continue' : undefined;
      const response = await api.post('/public/auth/email/request', { email, intent }, { skipErrorToast: true });
      const payload = response.data.data;
      if (payload.needsPassword) {
        setEmail(payload.email);
        setStep('password');
        setRetrySeconds(0);
        return;
      }
      setChallenge(payload);
      setCode('');
      setRetrySeconds(60);
    } catch (error) {
      const wait = Number(error.response?.data?.data?.retryAfterSeconds || error.response?.headers?.['retry-after'] || 0);
      if (Number.isFinite(wait) && wait > 0) setRetrySeconds(Math.ceil(wait));
      toast.error(error.response?.data?.message || 'Could not create a code');
    } finally { setBusy(false); }
  }

  async function verifyCode(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const response = await api.post('/public/auth/email/verify', { challengeId: challenge.challengeId, code }, { skipErrorToast: true });
      const payload = response.data.data;
      if (payload.needsName || payload.needsPassword) {
        setNameSetup(payload);
        setPassword('');
        setConfirmPassword('');
        setChallenge(null);
        return;
      }
      finishSignIn(payload);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not verify code');
    } finally { setBusy(false); }
  }

  async function completeProfile(event) {
    event.preventDefault();
    if (nameSetup.needsPassword && password !== confirmPassword) {
      toast.error('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const endpoint = hotel ? '/public/auth/hotel/complete' : '/public/auth/email/complete';
      const response = await api.post(endpoint, { setupToken: nameSetup.setupToken, fullName, phone, password: nameSetup.needsPassword ? password : undefined }, { skipErrorToast: true });
      finishSignIn(response.data.data);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not save your profile');
    } finally { setBusy(false); }
  }

  const inputClass = 'w-full min-w-0 rounded-2xl border border-[#0c2a21]/15 bg-[#fffdf8] px-4 py-3 text-[#0c2a21] outline-none transition placeholder:text-[#0c2a21]/35 focus:border-[#047857] focus:bg-white focus:ring-4 focus:ring-[#047857]/10';
  const buttonClass = 'flex w-full items-center justify-center gap-2 rounded-full bg-[#0c2a21] px-4 py-3.5 font-semibold text-white transition hover:bg-[#047857] disabled:opacity-50';
  const passwordLogin = step === 'password';
  return (
    <div className="w-full min-w-0">
      <p className="lp-mono text-xs font-semibold uppercase tracking-[0.2em] text-[#047857]">{hotel?.propertyName || 'HideOut24 guests'}</p>
      <h1 className="lp-serif mt-2 text-3xl font-semibold leading-tight text-[#0c2a21]">{nameSetup ? 'Set your password' : step === 'reset' ? 'Reset your password' : step === 'email' && !challenge ? 'Sign in or register' : challenge ? 'Verify your email' : 'Sign in to book'}</h1>
      <p className="mt-2 text-sm text-[#0c2a21]/65">{nameSetup ? `Your email is verified. Set a password for ${hotel?.propertyName || 'HideOut24'}.` : !challenge && (step === 'reset' ? 'We’ll email you a code to reset your password.' : passwordLogin ? 'Enter your password to continue.' : 'Enter your email to sign in or create an account.')}</p>
      {nameSetup ? (
        <form onSubmit={completeProfile} className="mt-5 space-y-4">
          {nameSetup.needsName && <>
          <div><label htmlFor="guest-name" className="mb-1.5 block text-sm font-semibold text-[#0c2a21]">Your full name</label><input id="guest-name" className={inputClass} autoComplete="name" value={fullName} onChange={event => setFullName(event.target.value)} minLength={2} maxLength={200} autoFocus required /></div>
          <div>
            <label htmlFor="guest-phone" className="mb-1.5 block text-sm font-semibold text-[#0c2a21]">Ghana mobile number</label>
            <input id="guest-phone" className={inputClass} type="tel" autoComplete="tel" placeholder="024 123 4567" value={phone} onChange={event => setPhone(event.target.value)} aria-describedby="guest-phone-help" required />
            <p id="guest-phone-help" className="mt-1 text-xs text-[#0c2a21]/60">Your phone number will remain unverified.</p>
          </div>
          </>}
          {nameSetup.needsPassword && <>
            <div><label htmlFor="guest-new-password" className="mb-1.5 block text-sm font-semibold text-[#0c2a21]">New password</label><input id="guest-new-password" className={inputClass} type="password" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} minLength={6} maxLength={15} aria-describedby="guest-password-help" required /><p id="guest-password-help" className="mt-1 text-xs text-[#0c2a21]/60">Use 6–15 characters.</p></div>
            <div><label htmlFor="guest-confirm-password" className="mb-1.5 block text-sm font-semibold text-[#0c2a21]">Confirm password</label><input id="guest-confirm-password" className={inputClass} type="password" autoComplete="new-password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} minLength={6} maxLength={15} required /></div>
          </>}
          <button className={buttonClass} disabled={busy}>{busy && <Loader2 size={18} className="animate-spin" />} Continue</button>
          <button type="button" className="w-full text-sm font-semibold text-[#047857] hover:underline" disabled={busy} onClick={() => { setNameSetup(null); changeEmail(); }}>Start again</button>
        </form>
      ) : challenge ? (
        <form onSubmit={verifyCode} className="mt-5 space-y-4">
          <p className="break-all text-sm text-[#0c2a21]/65">Enter the six-digit code for {challenge.email}.</p>
          {challenge.testCode && <div className="rounded-2xl border-2 border-dashed border-[#c2551f]/40 bg-[#fbeee6] p-4 text-center"><p className="lp-mono text-xs font-semibold uppercase tracking-[0.2em] text-[#c2551f]">Simulated email</p><p className="lp-mono mt-1 text-3xl font-bold tracking-[0.3em] text-[#0c2a21]">{challenge.testCode}</p><p className="mt-1 text-xs text-[#0c2a21]/70">Use this code below to continue.</p></div>}
          <div><label htmlFor="guest-code" className="mb-1.5 block text-sm font-semibold text-[#0c2a21]">Verification code</label><input id="guest-code" className={inputClass} inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" value={code} onChange={event => setCode(event.target.value.replace(/\D/g, ''))} required /></div>
          <button className={buttonClass} disabled={busy}>{busy && <Loader2 size={18} className="animate-spin" />} Verify and continue</button>
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="button" className="flex min-h-11 items-center justify-center gap-2 rounded-full border border-[#0c2a21]/20 px-4 py-2.5 text-sm font-semibold text-[#0c2a21] transition hover:border-[#0c2a21]" disabled={busy} onClick={changeEmail}><ArrowLeft size={17} /> Change email</button>
            <button type="button" className="flex min-h-11 items-center justify-center gap-2 rounded-full border border-[#0c2a21]/20 px-4 py-2.5 text-sm font-semibold text-[#0c2a21] transition hover:border-[#0c2a21] disabled:cursor-not-allowed disabled:opacity-60" disabled={busy || retrySeconds > 0} onClick={requestCode}>
              <RotateCw size={16} /> {retrySeconds > 0 ? `Resend in ${retryLabel}` : 'Resend code'}
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={passwordLogin ? signInWithPassword : requestCode} className="mt-5 space-y-4">
          <div><label htmlFor="guest-email" className="mb-1.5 block text-sm font-semibold text-[#0c2a21]">Email address</label><input id="guest-email" className={inputClass} type="email" autoComplete="email" maxLength={200} placeholder="you@example.com" value={email} disabled={busy} readOnly={passwordLogin} onChange={event => { setEmail(event.target.value); if (retrySeconds > 0) setRetrySeconds(0); }} required /></div>
          {passwordLogin && <div><label htmlFor="guest-password" className="mb-1.5 block text-sm font-semibold text-[#0c2a21]">Password</label><input id="guest-password" className={inputClass} type="password" autoComplete="current-password" value={password} disabled={busy} onChange={event => setPassword(event.target.value)} required /></div>}
          <button className={buttonClass} disabled={busy || retrySeconds > 0}>{busy ? <Loader2 size={18} className="animate-spin" /> : step === 'reset' && <Mail size={18} />} {passwordLogin ? 'Sign in' : retrySeconds > 0 ? `Try again in ${retryLabel}` : step === 'reset' ? 'Email me a code' : 'Continue'}</button>
          {step !== 'email' && <div className="flex flex-wrap justify-between gap-3 text-sm font-semibold text-[#047857]">
            <button type="button" disabled={busy} className="hover:underline" onClick={changeEmail}>Change email</button>
            {passwordLogin && <button type="button" disabled={busy} className="hover:underline" onClick={() => { setPassword(''); setStep('reset'); }}>Forgot password?</button>}
          </div>}
        </form>
      )}
    </div>
  );
}
