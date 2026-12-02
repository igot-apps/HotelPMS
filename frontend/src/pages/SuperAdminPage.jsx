import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertTriangle, Building2, Eye, EyeOff, ExternalLink, LoaderCircle, LogOut, ShieldCheck, UserCog, Users, Wallet } from 'lucide-react';
import BrandMark from '../components/ui/BrandMark';
import toast from 'react-hot-toast';
import { getPlatformPaymentStatus, platformLogin } from '../api/platformAdmins';
import PlatformPropertiesPage from './PlatformPropertiesPage';
import PlatformAdminsPage from './PlatformAdminsPage';
import PlatformAccountPage from './PlatformAccountPage';
import PlatformAiPage from './PlatformAiPage';
import PlatformPayoutsPage from './PlatformPayoutsPage';
import { usePlatformAuthStore } from '../store/platformAuthStore';

const TABS = [
  { id: 'hotels', label: 'Hotels', icon: Building2 },
  { id: 'payouts', label: 'Withdrawals', icon: Wallet },
  { id: 'admins', label: 'Administrators', icon: Users },
  { id: 'account', label: 'My account', icon: UserCog },
  { id: 'ai', label: 'AI assistants', icon: ShieldCheck },
];

/** Always-visible indicator of whether Moolre payments are live (real money) or sandbox (test). */
function PaymentModeBadge() {
  const { data, isError } = useQuery({ queryKey: ['platform-payment-status'], queryFn: async () => (await getPlatformPaymentStatus()).data.data, staleTime: 60_000 });
  if (isError) return <span className="rounded-full bg-secondary-100 px-3 py-1 text-xs font-semibold text-text-muted">Payments: status unavailable</span>;
  if (!data) return null;
  const live = data.moolreMode === 'live';
  const details = [
    live ? 'Live Moolre: real money is charged.' : 'Moolre sandbox: test payments only, no real money moves.',
    data.platformWalletConfigured ? `Platform wallet ${data.platformAccountHint}${data.platformWebhookSecretConfigured ? '' : ' (no webhook secret)'}.` : 'Platform wallet keys are not set.',
    `${data.hotelsWithOwnKeys} hotel(s) use their own Moolre keys, also in ${live ? 'live' : 'sandbox'} mode.`,
  ].join(' ');
  return (
    <span title={details} aria-label={details} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${live ? 'bg-success-50 text-success-700 ring-1 ring-success-200' : 'bg-warning-50 text-warning-800 ring-1 ring-warning-200'}`}>
      <span className={`h-2 w-2 rounded-full ${live ? 'bg-success-600' : 'bg-warning-500'}`} />
      {live ? 'Moolre LIVE' : 'Moolre TEST (sandbox)'}
      {!data.platformWalletConfigured && <span className="font-semibold text-danger-700">· platform keys missing</span>}
    </span>
  );
}

export default function SuperAdminPage() {
  // Separate from the hotel staff session (useAuthStore), so both can be open in one browser.
  const user = usePlatformAuthStore((state) => state.user);
  const isAuthenticated = usePlatformAuthStore((state) => state.isAuthenticated);
  const login = usePlatformAuthStore((state) => state.login);
  const logout = usePlatformAuthStore((state) => state.logout);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [accessError, setAccessError] = useState('');
  // The open tab lives in the address (?tab=...) so a refresh or Back keeps it.
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const tab = TABS.some(({ id }) => id === requestedTab) ? requestedTab : 'hotels';
  const setTab = (id) => { if (id !== tab) setSearchParams(id === 'hotels' ? {} : { tab: id }); };

  const signIn = useMutation({
    mutationFn: ({ email, password: pw }) => platformLogin(email, pw),
    onSuccess: (response) => {
      const { user: signedInUser, accessToken, refreshToken } = response.data.data;
      login(signedInUser, { accessToken, refreshToken });
      setPassword('');
      toast.success('Signed in to platform administration.');
    },
    onError: (error) => setAccessError(error.response?.data?.message || 'Could not sign in. Check your email and password.'),
  });

  const submit = (event) => {
    event.preventDefault();
    setAccessError('');
    const value = identifier.trim();
    const isLegacyPhone = /^\d{10}$/.test(value);
    if (!isLegacyPhone && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) { setAccessError('Enter your administrator email address.'); return; }
    if (!password) { setAccessError('Enter your password.'); return; }
    signIn.mutate({ email: value, password });
  };

  const handleLogout = () => { logout(); setPassword(''); setAccessError(''); setTab('hotels'); };

  if (isAuthenticated && user) {
    return (
      <div className="min-h-screen bg-background text-text">
        <header className="sticky top-0 z-20 bg-gradient-to-b from-primary-800 to-primary-900 text-white shadow-sm">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3">
              <BrandMark className="h-10 w-10" />
              <span><strong className="block font-display text-base font-semibold sm:text-lg">HideOut24 Platform</strong><span className="text-xs text-primary-200">Super administrator</span></span>
            </div>
            <div className="flex items-center gap-3">
              <PaymentModeBadge />
              <Link to="/discover" className="hidden min-h-11 items-center gap-2 rounded-lg border border-white/20 px-3 py-2 text-sm font-semibold text-white hover:bg-white/10 md:inline-flex"><ExternalLink size={16} /> Hotel discovery</Link>
              <span className="hidden text-right sm:block"><strong className="block text-sm">{user.fullName}</strong><span className="text-xs text-primary-200">{user.email || 'Platform administrator'}</span></span>
              <button onClick={handleLogout} className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-3 py-2 text-sm font-semibold text-white hover:bg-white/10"><LogOut size={16} /> <span className="hidden sm:inline">Sign out</span></button>
            </div>
          </div>
          <nav className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 sm:px-6 lg:px-8" aria-label="Platform sections">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button key={id} onClick={() => setTab(id)} aria-current={tab === id ? 'page' : undefined}
                className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-sm font-semibold ${tab === id ? 'border-primary-300 text-white' : 'border-transparent text-primary-200 hover:text-white'}`}>
                <Icon size={16} /> {label}
              </button>
            ))}
            <Link to="/discover" className="inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 border-transparent px-3 py-3 text-sm font-semibold text-primary-200 md:hidden"><ExternalLink size={16} /> Hotel discovery</Link>
          </nav>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          {!user.email && (
            <div className="mb-6 flex items-start gap-3 rounded-xl border border-warning-200 bg-warning-50 p-4 text-sm leading-6 text-warning-800">
              <AlertTriangle size={18} className="mt-0.5 shrink-0" />
              <span>Your account has no verified email yet. <button onClick={() => setTab('account')} className="font-semibold underline">Add one under My account</button> — you will need it to reset your password. Phone sign-in stops once your email is verified.</span>
            </div>
          )}
          {tab === 'hotels' && <PlatformPropertiesPage />}
          {tab === 'payouts' && <PlatformPayoutsPage />}
          {tab === 'admins' && <PlatformAdminsPage currentUserId={user.userId} />}
          {tab === 'account' && <PlatformAccountPage />}
          {tab === 'ai' && <PlatformAiPage />}
        </main>
      </div>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-b from-primary-800 to-primary-900 px-4 py-10">
      <section className="w-full max-w-md rounded-xl border border-white/10 bg-surface p-7 shadow-2xl sm:p-9">
        <div className="mb-7 flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary-600 text-white"><ShieldCheck size={24} /></span>
          <span><span className="block text-xs font-bold uppercase tracking-[0.16em] text-primary-700">HideOut24</span><h1 className="page-title">Platform administration</h1></span>
        </div>
        <p className="mb-6 text-sm leading-6 text-text-muted">Sign in with your personal administrator account. Hotel staff accounts cannot access this area.</p>
        <form onSubmit={submit} className="space-y-4">
          <label className="block text-sm font-semibold text-text" htmlFor="superadmin-email">Email</label>
          <input id="superadmin-email" type="text" autoComplete="username" inputMode="email" value={identifier}
            onChange={(event) => setIdentifier(event.target.value)} placeholder="you@example.com" maxLength={200}
            className="-mt-2 w-full rounded-lg border border-border bg-background px-4 py-3 text-text outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20" />
          <label className="block text-sm font-semibold text-text" htmlFor="superadmin-password">Password</label>
          <div className="relative -mt-2">
            <input id="superadmin-password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full rounded-lg border border-border bg-background px-4 py-3 pr-12 text-text outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20" />
            <button type="button" onClick={() => setShowPassword((shown) => !shown)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute inset-y-0 right-3 text-text-muted hover:text-text">
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          {accessError && <p role="alert" className="rounded-lg bg-danger-50 px-3 py-2 text-sm text-danger-700">{accessError}</p>}
          <button type="submit" disabled={signIn.isPending} className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary-600 px-4 py-3 font-semibold text-white shadow-lg shadow-primary-600/20 transition hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-60">
            {signIn.isPending ? <><LoaderCircle className="animate-spin" size={18} /> Signing in…</> : 'Sign in to platform'}
          </button>
          <Link to="/superadmin/reset-password" className="block text-center text-sm font-semibold text-primary-700 hover:underline">Forgot your password?</Link>
          <p className="text-center text-xs text-text-muted">Original administrator without an email yet? Enter your 10-digit phone number instead.</p>
        </form>
      </section>
    </main>
  );
}
