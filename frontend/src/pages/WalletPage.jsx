import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Wallet } from 'lucide-react';
import toast from 'react-hot-toast';
import { checkPayoutNumber, fetchWallet, requestWithdrawal, savePayoutAccount } from '../api/payouts';
import { SkeletonCards } from '../components/ui/Skeleton';
import EmptyState from '../components/ui/EmptyState';

const money = (n) => `GHS ${Number(n || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const when = (v) => new Date(v).toLocaleString('en-GH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Accra' });
const message = (error) => error.response?.data?.message || 'Could not reach the server. Check the status below before trying again.';
const field = 'mt-1 w-full min-h-11 rounded-lg border border-border bg-background px-3 text-text outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20';
const ENTRY = {
  GuestPayment: 'Guest payment', CollectionFee: 'Payment fee', Withdrawal: 'Withdrawal', WithdrawalFee: 'Transfer fee',
  WithdrawalReturned: 'Withdrawal returned', WithdrawalRestored: 'Withdrawal confirmed', FeeCorrection: 'Transfer fee correction', Adjustment: 'Adjustment by HideOut24',
};
const TONE = { Paid: 'bg-success-50 text-success-700', Pending: 'bg-warning-50 text-warning-700', Failed: 'bg-danger-50 text-danger-700', Reversed: 'bg-danger-50 text-danger-700' };

function NumberForm({ current, onSaved, onCancel }) {
  const [form, setForm] = useState({ phone: '', network: 'MTN' });
  const [holder, setHolder] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (patch) => { setForm((f) => ({ ...f, ...patch })); setHolder(''); };
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setError('');
    try {
      if (!holder) setHolder((await checkPayoutNumber(form)).holderName);
      else { await savePayoutAccount({ ...form, holderName: holder, password }); toast.success('Withdrawal number saved.'); onSaved(); }
    } catch (e) { setError(message(e)); }
    setBusy(false);
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-text">Network
          <select value={form.network} onChange={(e) => set({ network: e.target.value })} className={field}><option value="MTN">MTN MoMo</option><option value="TELECEL">Telecel Cash</option><option value="AT">AT Money</option></select>
        </label>
        <label className="block text-sm font-medium text-text">Mobile money number
          <input required inputMode="tel" autoComplete="tel" value={form.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="0241234567" className={field} />
        </label>
      </div>
      {holder && <>
        <p className="rounded-lg bg-primary-50 p-3 text-sm text-text">This number is registered to <b>{holder}</b>. Save it only if this is correct.</p>
        {current && <p className="text-sm text-warning-700">For safety, a changed number can be used after 24 hours.</p>}
        <label className="block text-sm font-medium text-text">Your password
          <input required type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={field} />
        </label>
      </>}
      {error && <p role="alert" className="rounded-lg bg-danger-50 px-3 py-2 text-sm text-danger-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button disabled={busy} className="btn-primary inline-flex min-h-11 items-center gap-2">{busy && <Loader2 size={16} className="animate-spin" />}{holder ? 'Save number' : 'Check name'}</button>
        {onCancel && <button type="button" onClick={onCancel} className="btn-secondary min-h-11">Cancel</button>}
      </div>
    </form>
  );
}

function WithdrawForm({ wallet, onDone }) {
  const [amount, setAmount] = useState('');
  const [password, setPassword] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const value = Number(amount) || 0;
  const fee = Math.ceil(value * wallet.feePercent - 1e-9) / 100;
  const submit = async (event) => {
    event.preventDefault(); setError('');
    if (!confirming) { setConfirming(true); return; }
    setBusy(true);
    try {
      const result = await requestWithdrawal({ amount: value, password });
      (result.status === 'Paid' ? toast.success : toast)(result.message);
      setAmount(''); setPassword(''); setConfirming(false);
    } catch (e) { setError(message(e)); }
    setBusy(false); onDone();
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block text-sm font-medium text-text">Amount (GHS)
        <input required type="number" inputMode="decimal" min={wallet.minimum} step="0.01" value={amount} onChange={(e) => { setAmount(e.target.value); setConfirming(false); }} className={field} />
      </label>
      {value > 0 && <p className="text-sm text-text-muted">Up to {money(fee)} is held for the transfer fee. Any part not charged comes back to your balance.</p>}
      {confirming && <>
        <p className="rounded-lg bg-primary-50 p-3 text-sm text-text">Send <b>{money(value)}</b> to <b>{wallet.account.holderName}</b> ({wallet.account.channel} {wallet.account.receiver})? This cannot be undone once sent.</p>
        <label className="block text-sm font-medium text-text">Your password
          <input required type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={field} />
        </label>
      </>}
      {error && <p role="alert" className="rounded-lg bg-danger-50 px-3 py-2 text-sm text-danger-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button disabled={busy} className="btn-primary inline-flex min-h-11 items-center gap-2">{busy && <Loader2 size={16} className="animate-spin" />}{confirming ? 'Confirm withdrawal' : 'Withdraw'}</button>
        {confirming && !busy && <button type="button" onClick={() => setConfirming(false)} className="btn-secondary min-h-11">Back</button>}
      </div>
    </form>
  );
}

export default function WalletPage() {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const { data, isLoading, error } = useQuery({
    queryKey: ['hotelWallet'], queryFn: fetchWallet,
    refetchInterval: (query) => (query.state.data?.withdrawals.some((w) => w.status === 'Pending') ? 10000 : false),
  });
  const reload = () => queryClient.invalidateQueries({ queryKey: ['hotelWallet'] });
  if (isLoading) return <SkeletonCards count={2} className="grid gap-4 md:grid-cols-2" cardClassName="h-48" label="Loading wallet…" />;
  if (!data) return <div className="rounded-xl border border-danger-200 bg-danger-50 p-6 text-danger-700">{message(error)}</div>;
  const pending = data.withdrawals.some((w) => w.status === 'Pending');
  const blocked = !data.available ? 'Withdrawals are not switched on yet.' : data.paused ? 'Withdrawals are paused for now. Your balance is safe.'
    : !data.account ? 'Add your mobile money number first.' : !data.account.usable ? `Your new number can be used from ${when(data.account.usableFrom)}.`
    : pending ? 'A withdrawal is being processed. You can start another when it finishes.' : '';
  return (
    <div className="space-y-6">
      <div><h1 className="page-title flex items-center gap-2"><Wallet size={24} /> Wallet</h1><p className="mt-1 text-sm text-text-muted">Online guest payments collected for your hotel.</p></div>
      {data.mode !== 'live' && <p className="rounded-xl border border-warning-200 bg-warning-50 p-3 text-sm text-warning-800">Test mode: no real money moves.</p>}
      {!data.platformWallet && <p className="rounded-xl border border-border bg-surface p-3 text-sm text-text">Guest payments go straight to your hotel's own Moolre wallet. Withdraw them in your Moolre account.</p>}
      <div className="grid gap-4 md:grid-cols-2">
        <section className="card p-5">
          <p className="text-sm text-text-muted">Available balance</p>
          <p className="mb-4 mt-1 text-3xl font-semibold text-text">{money(data.balance)}</p>
          {blocked ? <p className="rounded-lg bg-secondary-50 p-3 text-sm text-text">{blocked}</p> : <WithdrawForm wallet={data} onDone={reload} />}
        </section>
        <section className="card p-5">
          <h2 className="mb-3 font-semibold text-text">Withdrawal number</h2>
          {data.account && !editing ? <>
            <p className="font-semibold text-text">{data.account.holderName}</p>
            <p className="mb-4 text-sm text-text-muted">{data.account.channel} · {data.account.receiver}</p>
            <button onClick={() => setEditing(true)} className="btn-secondary min-h-11">Change number</button>
          </> : <NumberForm current={data.account} onSaved={() => { setEditing(false); reload(); }} onCancel={data.account ? () => setEditing(false) : null} />}
        </section>
      </div>
      <section className="card p-5">
        <h2 className="mb-3 font-semibold text-text">Withdrawals</h2>
        {data.withdrawals.length === 0 ? <EmptyState icon={Wallet} title="No withdrawals yet">Withdrawals you make will show here.</EmptyState> : (
          <ul className="divide-y divide-border">{data.withdrawals.map((w) => (
            <li key={w.withdrawalId} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
              <div className="min-w-0"><p className="font-semibold text-text">{money(w.amount)} <span className="font-normal text-text-muted">to {w.holderName} ({w.channel} {w.receiver})</span></p><p className="text-text-muted">{when(w.createdAt)} · by {w.requestedBy} · fee {money(w.fee)}</p></div>
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${TONE[w.status] || ''}`}>{w.status}</span>
            </li>))}</ul>)}
      </section>
      <section className="card p-5">
        <h2 className="mb-3 font-semibold text-text">Balance history</h2>
        {data.entries.length === 0 ? <p className="text-sm text-text-muted">Online payments and withdrawals will show here.</p> : (
          <ul className="divide-y divide-border">{data.entries.map((e) => (
            <li key={e.entryId} className="flex items-center justify-between gap-3 py-3 text-sm">
              <div className="min-w-0"><p className="text-text">{ENTRY[e.type] || e.type}</p><p className="break-words text-text-muted">{when(e.createdAt)}{e.note ? ` · ${e.note}` : ''}</p></div>
              <span className={`shrink-0 font-semibold ${e.amount < 0 ? 'text-text' : 'text-success-700'}`}>{e.amount > 0 ? '+' : '−'}{money(Math.abs(e.amount))}</span>
            </li>))}</ul>)}
      </section>
    </div>
  );
}
