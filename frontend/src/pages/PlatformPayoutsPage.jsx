import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Wallet } from 'lucide-react';
import toast from 'react-hot-toast';
import { adjustHotelWallet, checkWithdrawal, fetchPaymentMode, fetchPayoutOverview, resendWithdrawal, setLivePayouts, setPaymentMode, setPayoutsPaused } from '../api/payouts';
import { getPlatformProperties } from '../api/platformProperties';
import { SkeletonCards } from '../components/ui/Skeleton';
import EmptyState from '../components/ui/EmptyState';

const money = (n) => `GHS ${Number(n || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const when = (v) => new Date(v).toLocaleString('en-GH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Accra' });
const message = (e) => e.response?.data?.message || 'Could not reach the server. Refresh to see the latest status.';
const field = 'mt-1 w-full min-h-11 rounded-lg border border-border bg-background px-3 text-text';

function AdjustForm({ onDone }) {
  const empty = { propertyId: '', amount: '', reason: '', password: '' };
  const [form, setForm] = useState(empty);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const hotels = useQuery({ queryKey: ['payout-hotels', search], queryFn: async () => (await getPlatformProperties({ limit: 100, search })).data.data });
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await adjustHotelWallet({ ...form, propertyId: Number(form.propertyId), amount: Number(form.amount) }); toast.success('Balance updated.'); setForm(empty); onDone(); }
    catch (e) { setError(message(e)); }
    setBusy(false);
  };
  return (
    <form onSubmit={submit} className="card space-y-4 p-5">
      <div><h2 className="font-semibold text-text">Adjust a hotel balance</h2><p className="text-sm text-text-muted">For opening balances, or money already paid to a hotel outside the app. Use a minus sign to reduce a balance.</p></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium text-text">Find hotel<input type="search" value={search} onChange={(e) => { setSearch(e.target.value); setForm((f) => ({ ...f, propertyId: '' })); }} className={field} /></label>
        <label className="text-sm font-medium text-text">Hotel<select required value={form.propertyId} onChange={set('propertyId')} className={field}><option value="">Choose a hotel</option>{(hotels.data || []).map((h) => <option key={h.propertyId} value={h.propertyId}>{h.propertyName}</option>)}</select></label>
        <label className="text-sm font-medium text-text">Amount (GHS)<input required type="number" step="0.01" value={form.amount} onChange={set('amount')} className={field} /></label>
        <label className="text-sm font-medium text-text">Reason<input required name="adjustment-reason" autoComplete="off" minLength={5} maxLength={300} value={form.reason} onChange={set('reason')} className={field} /></label>
        <label className="text-sm font-medium text-text">Your password<input required type="password" autoComplete="new-password" value={form.password} onChange={set('password')} className={field} /></label>
      </div>
      {error && <p role="alert" className="text-sm text-danger-700">{error}</p>}
      <button disabled={busy} className="btn-primary min-h-11">{busy ? 'Saving…' : 'Save adjustment'}</button>
    </form>
  );
}

const MODE_WARNINGS = {
  live: [
    'Guest bookings and hotel subscriptions will charge real money, for every hotel.',
    'This includes hotels that use their own Moolre keys.',
    'Test bookings and subscriptions already marked paid stay as they are. Check and clear them first.',
    'Test balances are hidden. Live balances start separately.',
    'Live withdrawals are turned off. You turn them on again as a separate step.',
    'Make sure Moolre has whitelisted your fixed IPs and allowed you to hold money for several hotels.',
  ],
  sandbox: [
    'Nobody can pay you. Bookings and subscriptions can be marked paid without any money arriving.',
    'Anyone can book a room for free using the test number.',
    'A real payment that has not been confirmed yet may not be recorded until you go back to live.',
    'Live balances are hidden and stay safe until you go back to live.',
  ],
};

function PaymentModeSwitch({ onDone }) {
  const { data, error: loadError } = useQuery({ queryKey: ['payment-mode'], queryFn: fetchPaymentMode });
  const empty = { confirm: '', password: '' };
  const [asking, setAsking] = useState(false);
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const close = () => { setAsking(false); setForm(empty); setError(''); };
  if (loadError) return <p role="alert" className="text-sm text-danger-700">{message(loadError)}</p>;
  if (!data) return <SkeletonCards count={1} className="grid" cardClassName="h-24" label="Loading payment mode…" />;
  const live = data.mode === 'live';
  const next = live ? 'sandbox' : 'live';
  const word = live ? 'TEST' : 'LIVE';
  const save = async (event) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await setPaymentMode({ mode: next, ...form }); toast.success(next === 'live' ? 'Payments are live.' : 'Payments are in test mode.'); close(); onDone(); }
    catch (e) { setError(message(e)); }
    setBusy(false);
  };
  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0"><h2 className="font-semibold text-text">Payment mode: {live ? 'Live (real money)' : 'Test (sandbox)'}</h2>
          <p className="text-sm text-text-muted">Controls every Moolre payment: guest bookings, hotel subscriptions and withdrawals.</p>
          {!live && !data.liveAllowedHere && <p className="text-sm text-text-muted">Live mode is only available on the online server.</p>}</div>
        {!asking && (live || data.liveAllowedHere) && <button onClick={() => setAsking(true)} className={`${live ? 'btn-danger' : 'btn-secondary'} min-h-11`}>{live ? 'Switch to test' : 'Go live'}</button>}
      </div>
      {asking && <form onSubmit={save} className="mt-4 space-y-4">
        <div role="alert" className={`rounded-xl border p-3 text-sm ${live ? 'border-danger-200 bg-danger-50 text-danger-700' : 'border-warning-200 bg-warning-50 text-warning-800'}`}>
          <p className="font-semibold">Before you switch to {live ? 'test mode' : 'live'}</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">{MODE_WARNINGS[next].map((text) => <li key={text}>{text}</li>)}</ul>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-medium text-text">Type {word} to confirm<input required name="mode-confirm" autoComplete="off" value={form.confirm} onChange={(e) => setForm((f) => ({ ...f, confirm: e.target.value }))} className={field} /></label>
          <label className="text-sm font-medium text-text">Your password<input required type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} className={field} /></label>
        </div>
        {error && <p role="alert" className="text-sm text-danger-700">{error}</p>}
        <div className="flex flex-wrap gap-2"><button disabled={busy || form.confirm !== word} className={`${live ? 'btn-danger' : 'btn-primary'} min-h-11`}>{busy ? 'Checking…' : live ? 'Switch to test mode' : 'Go live with real money'}</button><button type="button" onClick={close} className="btn-secondary min-h-11">Cancel</button></div>
      </form>}
    </section>
  );
}

function LiveSwitch({ data, onDone }) {
  const [asking, setAsking] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (enabled) => {
    setBusy(true); setError('');
    try { await setLivePayouts({ enabled, password: enabled ? password : undefined }); toast.success(enabled ? 'Live withdrawals are on.' : 'Live withdrawals are off.'); setAsking(false); setPassword(''); onDone(); }
    catch (e) { setError(message(e)); }
    setBusy(false);
  };
  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="font-semibold text-text">Live withdrawals: {data.liveEnabled ? 'On' : 'Off'}</h2>
          <p className="text-sm text-text-muted">{data.mode === 'live' ? 'Lets real money be sent to hotels.' : 'Has no effect in sandbox. Once payments are live, it lets real money be sent to hotels.'}</p></div>
        {data.liveEnabled ? <button disabled={busy} onClick={() => save(false)} className="btn-danger min-h-11">Turn live off</button>
          : !asking && <button onClick={() => setAsking(true)} className="btn-secondary min-h-11">Turn live on</button>}
      </div>
      {asking && !data.liveEnabled && <form onSubmit={(e) => { e.preventDefault(); save(true); }} className="mt-4 space-y-3">
        <label className="block text-sm font-medium text-text">Your password<input required type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={field} /></label>
        <div className="flex flex-wrap gap-2"><button disabled={busy} className="btn-primary min-h-11">{busy ? 'Saving…' : 'Allow real withdrawals'}</button><button type="button" onClick={() => { setAsking(false); setPassword(''); setError(''); }} className="btn-secondary min-h-11">Cancel</button></div>
      </form>}
      {error && <p role="alert" className="mt-3 text-sm text-danger-700">{error}</p>}
    </section>
  );
}

export default function PlatformPayoutsPage() {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const { data, isLoading, error } = useQuery({ queryKey: ['platform-payouts'], queryFn: fetchPayoutOverview });
  const run = async (work, done) => {
    setBusy(true);
    try { await work(); toast.success(done); } catch (e) { toast.error(message(e)); }
    setBusy(false); queryClient.invalidateQueries({ queryKey: ['platform-payouts'] });
  };
  if (isLoading) return <SkeletonCards count={3} className="grid gap-4 md:grid-cols-3" cardClassName="h-28" label="Loading withdrawals…" />;
  if (!data) return <p className="text-danger-700">{message(error)}</p>;
  const missing = [!data.setup.privateKey && 'the Moolre private key', !data.setup.proxy && 'the fixed-IP proxy'].filter(Boolean);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="page-title">Withdrawals</h1><p className="text-sm text-text-muted">{data.mode === 'live' ? 'Live: real money moves.' : 'Sandbox: no real money moves.'}</p></div>
        <button disabled={busy} onClick={() => (data.paused ? window.confirm('Let hotels withdraw money?') : true) && run(() => setPayoutsPaused(!data.paused), data.paused ? 'Withdrawals are on.' : 'Withdrawals are paused.')} className={`${data.paused ? 'btn-primary' : 'btn-danger'} min-h-11`}>{data.paused ? 'Turn withdrawals on' : 'Pause all withdrawals'}</button>
      </div>
      {missing.length > 0 && <p className="rounded-xl border border-warning-200 bg-warning-50 p-3 text-sm text-warning-800">Not set on the server: {missing.join(', ')}.</p>}
      {data.shortfall > 0 && <p role="alert" className="rounded-xl border border-danger-200 bg-danger-50 p-3 text-sm text-danger-700">The Moolre wallet is {money(data.shortfall)} short of what hotels are owed. Check it before letting hotels withdraw.</p>}
      <PaymentModeSwitch onDone={() => queryClient.invalidateQueries()} />
      <LiveSwitch data={data} onDone={() => queryClient.invalidateQueries({ queryKey: ['platform-payouts'] })} />
      <div className="grid gap-4 sm:grid-cols-3">
        {[['Owed to hotels', money(data.owed)], ['Moolre wallet', data.moolreBalance === null ? 'Not available' : money(data.moolreBalance)], ['Status', data.paused ? 'Paused' : 'On']].map(([label, value]) => <div key={label} className="card p-5"><p className="text-sm text-text-muted">{label}</p><p className="mt-1 text-xl font-semibold text-text">{value}</p></div>)}
      </div>
      <section className="card p-5">
        <h2 className="mb-3 font-semibold text-text">Recent withdrawals</h2>
        {data.withdrawals.length === 0 ? <EmptyState icon={Wallet} title="No withdrawals yet">Hotel withdrawals will show here.</EmptyState> : <ul className="divide-y divide-border">{data.withdrawals.map((w) => (
          <li key={w.withdrawalId} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <div className="min-w-0"><p className="font-semibold text-text">{w.hotel} · {money(w.amount)}</p><p className="break-all text-text-muted">{when(w.createdAt)} · {w.holderName} ({w.channel} {w.receiver}) · {w.reference}</p></div>
            <div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-secondary-100 px-3 py-1 text-xs font-semibold text-text">{w.status}{w.code ? ` · ${w.code}` : ''}</span>
              {w.status === 'Pending' && <><button disabled={busy} onClick={() => run(() => checkWithdrawal(w.withdrawalId), 'Checked with Moolre.')} className="btn-secondary min-h-11">Check</button>
                {w.code === 'SS07' && <button disabled={busy} onClick={() => window.confirm(`Send ${money(w.amount)} again with the same reference?`) && run(() => resendWithdrawal(w.withdrawalId), 'Sent again.')} className="btn-secondary min-h-11">Send again</button>}</>}
            </div>
          </li>))}</ul>}
      </section>
      <section className="card p-5">
        <h2 className="mb-3 font-semibold text-text">Hotel balances</h2>
        {data.hotels.length === 0 ? <p className="text-sm text-text-muted">No online payments recorded yet.</p> : <ul className="divide-y divide-border">{data.hotels.map((h) => <li key={h.propertyId} className="flex justify-between gap-3 py-2 text-sm"><span className="min-w-0 text-text">{h.name}</span><b className="shrink-0 text-text">{money(h.balance)}</b></li>)}</ul>}
      </section>
      <AdjustForm onDone={() => queryClient.invalidateQueries({ queryKey: ['platform-payouts'] })} />
    </div>
  );
}
