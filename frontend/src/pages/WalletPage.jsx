import { useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight, FlaskConical, Info, Loader2, Receipt, Send, Smartphone, Wallet } from 'lucide-react';
import toast from 'react-hot-toast';
import { checkPayoutNumber, fetchWallet, requestWithdrawal, savePayoutAccount } from '../api/payouts';
import { SkeletonCards } from '../components/ui/Skeleton';
import EmptyState from '../components/ui/EmptyState';

const money = (n) => `GHS ${Number(n || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const when = (v) => new Date(v).toLocaleString('en-GH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Accra' });
const day = (v) => new Date(v).toLocaleDateString('en-GH', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Accra' });
const time = (v) => new Date(v).toLocaleTimeString('en-GH', { timeStyle: 'short', timeZone: 'Africa/Accra' });
const FEES = new Set(['CollectionFee', 'WithdrawalFee', 'FeeCorrection']);
const message = (error) => error.response?.data?.message || 'Could not reach the server. Check the status below before trying again.';
const field = 'mt-1 w-full min-h-11 rounded-lg border border-border bg-background px-3 text-text outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20';
const ENTRY = {
  GuestPayment: 'Guest payment', CollectionFee: 'Payment fee', Withdrawal: 'Withdrawal', WithdrawalFee: 'Transfer fee',
  WithdrawalReturned: 'Withdrawal returned', WithdrawalRestored: 'Withdrawal confirmed', FeeCorrection: 'Transfer fee correction', Adjustment: 'Adjustment by HideOut24',
};
const pageButton = 'min-h-10 items-center gap-1 rounded-lg border border-border bg-surface px-3 text-sm font-semibold text-text hover:bg-secondary-50 disabled:cursor-not-allowed disabled:opacity-40';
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
  const [entryPage, setEntryPage] = useState(1);
  const [showAllWithdrawals, setShowAllWithdrawals] = useState(false);
  const { data, isLoading, isPlaceholderData, error } = useQuery({
    queryKey: ['hotelWallet', entryPage], queryFn: () => fetchWallet(entryPage), placeholderData: keepPreviousData,
    refetchInterval: (query) => (query.state.data?.withdrawals.some((w) => w.status === 'Pending') ? 10000 : false),
  });
  const reload = () => queryClient.invalidateQueries({ queryKey: ['hotelWallet'] });
  if (isLoading) return <SkeletonCards count={2} className="grid gap-4 md:grid-cols-2" cardClassName="h-48" label="Loading wallet…" />;
  if (!data) return <div className="rounded-xl border border-danger-200 bg-danger-50 p-6 text-danger-700">{message(error)}</div>;
  const pending = data.withdrawals.some((w) => w.status === 'Pending');
  const blocked = !data.available ? 'Withdrawals are not switched on yet.' : data.paused ? 'Withdrawals are paused for now. Your balance is safe.'
    : !data.account ? 'Add your mobile money number first.' : !data.account.usable ? `Your new number can be used from ${when(data.account.usableFrom)}.`
    : pending ? 'A withdrawal is being processed. You can start another when it finishes.' : '';
  const shownWithdrawals = showAllWithdrawals ? data.withdrawals : data.withdrawals.slice(0, 5);
  const first = (data.entryPage - 1) * data.entryPageSize + 1;
  const days = [];
  for (const e of data.entries) {
    const label = day(e.createdAt);
    if (days.at(-1)?.label === label) days.at(-1).items.push(e); else days.push({ label, items: [e] });
  }
  return (
    <div className="space-y-6">
      <div><h1 className="page-title flex items-center gap-2"><Wallet size={24} /> Wallet</h1><p className="mt-1 text-sm text-text-muted">Online guest payments collected for your hotel.</p></div>
      {data.mode !== 'live' && <p className="flex items-start gap-2 rounded-xl border border-warning-200 bg-warning-50 p-3 text-sm text-warning-800"><FlaskConical size={18} className="mt-0.5 shrink-0" /> Test mode: no real money moves.</p>}
      {!data.platformWallet && <p className="flex items-start gap-2 rounded-xl border border-border bg-surface p-3 text-sm text-text"><Info size={18} className="mt-0.5 shrink-0 text-primary-600" /> Guest payments go straight to your hotel's own Moolre wallet. Withdraw them in your Moolre account.</p>}
      <div className="grid gap-4 lg:grid-cols-5">
        <section className="card p-5 lg:col-span-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Available balance</p>
          <p className="mt-1 font-display text-4xl font-semibold text-primary-900">{money(data.balance)}</p>
          <p className="mb-5 mt-1 text-sm text-text-muted">Ready to send to your withdrawal number.</p>
          {blocked ? <p className="flex items-start gap-2 rounded-lg bg-secondary-50 p-3 text-sm text-text"><Info size={18} className="mt-0.5 shrink-0 text-text-muted" /> {blocked}</p> : <WithdrawForm wallet={data} onDone={reload} />}
        </section>
        <section className="card p-5 lg:col-span-2">
          <h2 className="mb-3 font-semibold text-text">Withdrawal number</h2>
          {data.account && !editing ? <>
            <div className="mb-4 flex items-center gap-3 rounded-lg border border-border bg-background p-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-50 text-primary-700"><Smartphone size={20} /></span>
              <div className="min-w-0">
                <p className="truncate font-semibold text-text">{data.account.holderName}</p>
                <p className="text-sm text-text-muted">{data.account.channel} · {data.account.receiver}</p>
              </div>
            </div>
            {!data.account.usable && <p className="mb-4 text-sm text-warning-700">Usable from {when(data.account.usableFrom)}.</p>}
            <button onClick={() => setEditing(true)} className="btn-secondary min-h-11">Change number</button>
          </> : <NumberForm current={data.account} onSaved={() => { setEditing(false); reload(); }} onCancel={data.account ? () => setEditing(false) : null} />}
        </section>
      </div>
      <section className="card p-5">
        <h2 className="mb-1 font-semibold text-text">Withdrawals</h2>
        {data.withdrawals.length === 0 ? <EmptyState icon={Send} title="No withdrawals yet">Withdrawals you make will show here.</EmptyState> : <>
          <ul className="divide-y divide-border">{shownWithdrawals.map((w) => (
            <li key={w.withdrawalId} className="flex items-center gap-3 py-3 text-sm">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary-50 text-text-muted"><Send size={16} /></span>
              <div className="min-w-0 flex-1">
                <p className="break-words text-text"><span className="font-semibold">{money(w.amount)}</span> <span className="text-text-muted">to {w.holderName} · {w.channel} {w.receiver}</span></p>
                <p className="text-xs text-text-muted">{when(w.createdAt)} · by {w.requestedBy} · fee {money(w.fee)}</p>
              </div>
              <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${TONE[w.status] || ''}`}>{w.status}</span>
            </li>))}</ul>
          {data.withdrawals.length > 5 && (
            <button onClick={() => setShowAllWithdrawals((v) => !v)} className="mt-2 min-h-10 text-sm font-semibold text-primary-600 hover:text-primary-700">
              {showAllWithdrawals ? 'Show fewer' : `Show all ${data.withdrawals.length}`}
            </button>
          )}
        </>}
      </section>
      <section className="card p-5">
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold text-text">Balance history</h2>
          {data.entriesTotal > 0 && <p className="text-xs text-text-muted">{first}–{first + data.entries.length - 1} of {data.entriesTotal}</p>}
        </div>
        {data.entries.length === 0 ? <EmptyState icon={Wallet} title="No activity yet">Online payments and withdrawals will show here.</EmptyState> : (
          <div className={isPlaceholderData ? 'opacity-60' : ''}>{days.map((group) => (
            <div key={group.label}>
              <p className="mt-3 border-b border-border pb-1 text-xs font-semibold uppercase tracking-wide text-text-muted">{group.label}</p>
              <ul className="divide-y divide-border">{group.items.map((e) => {
                const fee = FEES.has(e.type);
                const Icon = fee ? Receipt : e.amount > 0 ? ArrowDownLeft : ArrowUpRight;
                return (
                  <li key={e.entryId} className="flex items-center gap-3 py-2.5 text-sm">
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${!fee && e.amount > 0 ? 'bg-success-50 text-success-700' : 'bg-secondary-50 text-text-muted'}`}><Icon size={16} /></span>
                    <div className="min-w-0 flex-1">
                      <p className={fee ? 'text-text-muted' : 'font-medium text-text'}>{ENTRY[e.type] || e.type}</p>
                      <p className="break-words text-xs text-text-muted">{time(e.createdAt)}{e.note ? ` · ${e.note}` : ''}</p>
                    </div>
                    <span className={`shrink-0 tabular-nums font-semibold ${e.amount < 0 ? 'text-text' : 'text-success-700'}`}>{e.amount > 0 ? '+' : '−'}{money(Math.abs(e.amount))}</span>
                  </li>
                );
              })}</ul>
            </div>))}
          </div>
        )}
        {data.entryPages > 1 && (
          <div className="mt-3 flex items-center justify-end gap-2 border-t border-border pt-3">
            <button onClick={() => setEntryPage(data.entryPage - 1)} disabled={data.entryPage <= 1 || isPlaceholderData} className={`inline-flex ${pageButton}`}><ChevronLeft size={16} /> Prev</button>
            <span className="whitespace-nowrap text-xs font-semibold text-text-muted">{data.entryPage} / {data.entryPages}</span>
            <button onClick={() => setEntryPage(data.entryPage + 1)} disabled={data.entryPage >= data.entryPages || isPlaceholderData} className={`inline-flex ${pageButton}`}>Next <ChevronRight size={16} /></button>
          </div>
        )}
      </section>
    </div>
  );
}
