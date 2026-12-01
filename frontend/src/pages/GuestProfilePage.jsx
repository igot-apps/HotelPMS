import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { KeyRound, Loader2, UserRound } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/axios';
import PublicNavbar from '../components/public/PublicNavbar';
import './landing.css';

const field = 'mt-1.5 w-full min-w-0 rounded-2xl border border-[#0c2a21]/15 bg-[#fffdf8] px-4 py-3 text-sm text-[#0c2a21] outline-none transition focus:border-[#047857] focus:bg-white focus:ring-4 focus:ring-[#047857]/10 disabled:opacity-60';

function saveGuestSession(guest, token) {
  try {
    const current = JSON.parse(localStorage.getItem('guestInfo') || '{}');
    localStorage.setItem('guestInfo', JSON.stringify({ ...current, ...guest }));
    if (token) localStorage.setItem('guestToken', token);
  } catch { /* storage unavailable: the page still shows the saved values */ }
  window.dispatchEvent(new Event('guest-session-changed'));
}

export default function GuestProfilePage() {
  const profile = useQuery({ queryKey: ['guestProfile'], queryFn: async () => (await api.get('/public/profile')).data.data });
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [showPassword, setShowPassword] = useState(false);
  const closePassword = () => { setShowPassword(false); setPasswords({ currentPassword: '', newPassword: '', confirmPassword: '' }); };

  useEffect(() => {
    if (!profile.data) return;
    setFullName(profile.data.fullName || '');
    setPhone(profile.data.phone || '');
  }, [profile.data]);

  const saveProfile = useMutation({
    mutationFn: async () => (await api.patch('/public/profile', { fullName, phone })).data.data,
    onSuccess: (data) => {
      profile.refetch();
      saveGuestSession({ fullName: data.fullName, phone: data.phone });
      toast.success('Profile updated.');
    },
  });

  const changePassword = useMutation({
    mutationFn: async () => (await api.post('/public/profile/password', { currentPassword: passwords.currentPassword, newPassword: passwords.newPassword })).data.data,
    onSuccess: (data) => {
      saveGuestSession(data.guest, data.token);
      closePassword();
      toast.success('Password changed.');
    },
  });

  const phoneValid = /^0\d{9}$/.test(phone);
  const profileChanged = profile.data && (fullName.trim() !== profile.data.fullName || phone !== profile.data.phone);
  const passwordMismatch = passwords.confirmPassword && passwords.newPassword !== passwords.confirmPassword;
  const passwordReady = passwords.currentPassword && passwords.newPassword.length >= 6 && passwords.newPassword.length <= 15 && passwords.newPassword === passwords.confirmPassword;
  const setPassword = (key) => (event) => setPasswords((current) => ({ ...current, [key]: event.target.value }));

  return (
    <div className="lp min-h-screen">
      <PublicNavbar />
      <main className="mx-auto max-w-2xl space-y-6 px-4 py-10 sm:px-6 sm:py-14">
        <header className="lp-fade">
          <p className="lp-mono text-xs font-semibold uppercase tracking-[0.2em] text-[var(--leaf)]">Your details</p>
          <h1 className="lp-serif mt-2 text-4xl font-semibold leading-tight text-[var(--ink)] sm:text-5xl">My profile</h1>
          <p className="mt-3 max-w-lg text-[var(--ink-soft)]">Keep your contact details up to date so the hotel can reach you about your bookings.</p>
        </header>

        {profile.isLoading ? (
          <p className="rounded-3xl border border-[#0c2a21]/10 bg-white p-6 text-sm text-[var(--ink-soft)]">Loading your profile…</p>
        ) : profile.isError ? (
          <p role="alert" className="rounded-3xl border border-[var(--clay)]/30 bg-[#fbeee6] p-6 text-sm text-danger-700">Could not load your profile. Please sign in again.</p>
        ) : (
          <>
            <form
              onSubmit={(event) => { event.preventDefault(); if (!saveProfile.isPending && profileChanged && phoneValid) saveProfile.mutate(); }}
              className="lp-fade space-y-4 rounded-3xl border border-[#0c2a21]/10 bg-white p-6 sm:p-8"
            >
              <h2 className="lp-serif flex items-center gap-2.5 text-2xl font-semibold text-[var(--ink)]"><UserRound size={19} className="text-[var(--leaf)]" /> Personal details</h2>
              <label className="block text-sm font-semibold text-[var(--ink)]">Full name
                <input required maxLength={200} value={fullName} onChange={(event) => setFullName(event.target.value)} disabled={saveProfile.isPending} className={field} />
              </label>
              <label className="block text-sm font-semibold text-[var(--ink)]">Phone number
                <input required type="tel" inputMode="numeric" maxLength={10} placeholder="0241234567" value={phone} onChange={(event) => setPhone(event.target.value.replace(/\D/g, '').slice(0, 10))} disabled={saveProfile.isPending} className={field} />
              </label>
              {phone && !phoneValid && <p className="text-sm text-danger-700">Enter a 10-digit Ghana number starting with 0.</p>}
              <label className="block text-sm font-semibold text-[var(--ink)]">Email
                <input value={profile.data.email || ''} disabled className={field} />
                <span className="mt-1 block text-xs font-normal text-[var(--ink-soft)]">Your email is used to sign in and can't be changed here.</span>
              </label>
              <button disabled={saveProfile.isPending || !profileChanged || !phoneValid || fullName.trim().length < 2} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--ink)] px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--leaf)] disabled:opacity-40">
                {saveProfile.isPending && <Loader2 size={16} className="animate-spin" />} Save changes
              </button>
            </form>

            {!showPassword ? (
              <section className="lp-fade flex flex-col gap-4 rounded-3xl border border-[#0c2a21]/10 bg-white p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
                <div>
                  <h2 className="lp-serif flex items-center gap-2.5 text-2xl font-semibold text-[var(--ink)]"><KeyRound size={19} className="text-[var(--leaf)]" /> Password</h2>
                  <p className="mt-1 text-sm text-[var(--ink-soft)]">Set a new password for signing in to this hotel's website.</p>
                </div>
                <button type="button" onClick={() => setShowPassword(true)} className="min-h-11 shrink-0 rounded-full border border-[#0c2a21]/20 px-6 py-2.5 text-sm font-semibold text-[var(--ink)] transition hover:border-[var(--ink)]">Set password</button>
              </section>
            ) : (
            <form
              onSubmit={(event) => { event.preventDefault(); if (!changePassword.isPending && passwordReady) changePassword.mutate(); }}
              className="lp-fade space-y-4 rounded-3xl border border-[#0c2a21]/10 bg-white p-6 sm:p-8"
            >
              <h2 className="lp-serif flex items-center gap-2.5 text-2xl font-semibold text-[var(--ink)]"><KeyRound size={19} className="text-[var(--leaf)]" /> Set password</h2>
              <label className="block text-sm font-semibold text-[var(--ink)]">Current password
                <input required type="password" autoComplete="current-password" value={passwords.currentPassword} onChange={setPassword('currentPassword')} disabled={changePassword.isPending} className={field} />
              </label>
              <label className="block text-sm font-semibold text-[var(--ink)]">New password
                <input required type="password" autoComplete="new-password" minLength={6} maxLength={15} value={passwords.newPassword} onChange={setPassword('newPassword')} disabled={changePassword.isPending} className={field} />
                <span className="mt-1 block text-xs font-normal text-[var(--ink-soft)]">6 to 15 characters.</span>
              </label>
              <label className="block text-sm font-semibold text-[var(--ink)]">Confirm new password
                <input required type="password" autoComplete="new-password" maxLength={15} value={passwords.confirmPassword} onChange={setPassword('confirmPassword')} disabled={changePassword.isPending} className={field} />
              </label>
              {passwordMismatch && <p className="text-sm text-danger-700">The new passwords don't match.</p>}
              <div className="flex flex-wrap gap-2">
                <button disabled={changePassword.isPending || !passwordReady} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--ink)] px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--leaf)] disabled:opacity-40">
                  {changePassword.isPending && <Loader2 size={16} className="animate-spin" />} Save password
                </button>
                <button type="button" disabled={changePassword.isPending} onClick={closePassword} className="min-h-11 rounded-full border border-[#0c2a21]/20 px-6 py-2.5 text-sm font-semibold text-[var(--ink)] transition hover:border-[var(--ink)] disabled:opacity-50">Cancel</button>
              </div>
            </form>
            )}
          </>
        )}
      </main>
    </div>
  );
}
