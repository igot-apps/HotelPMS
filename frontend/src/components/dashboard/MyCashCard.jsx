import { SkeletonLines } from '../ui/Skeleton';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Banknote, Loader2, PencilLine } from 'lucide-react';
import api from '../../lib/axios';
import { useAuthStore } from '../../store/authStore';
import CashPaidOut from './CashPaidOut';
import { countStatusLabel, isOldCount } from '../../lib/cashCountStatus';

const cash = (value) => `GHS ${Number(value || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const signed = (value) => `${Number(value) > 0 ? '+' : Number(value) < 0 ? '−' : ''}${cash(Math.abs(Number(value || 0)))}`;
const time = (value) => new Date(value).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

// End of day: each staff member counts the cash they took. There is one current count per day;
// "Correct this count" saves a new amount that replaces it. Older counts stay in the history.
export default function MyCashCard() {
  const user = useAuthStore((state) => state.user);
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [correcting, setCorrecting] = useState(false);
  const [showPending, setShowPending] = useState(false);
  const [pendingReason, setPendingReason] = useState('');
  const { data, isLoading, isError } = useQuery({
    queryKey: ['cashRecon', 'today'],
    queryFn: async () => (await api.get('/dashboard/cash', { skipErrorToast: true })).data.data,
    refetchInterval: 60000,
  });
  const save = useMutation({
    mutationFn: async () => (await api.post('/dashboard/cash-counts', { countedAmount: Number(amount), note }, { skipErrorToast: true })).data.data,
    onSuccess: (result) => {
      const what = result.corrected ? 'Count corrected' : 'Cash count saved';
      toast.success(Number(result.difference) === 0 ? `${what}. It matches.` : `${what}. Difference: ${signed(result.difference)}.`);
      setAmount(''); setNote(''); setCorrecting(false);
      queryClient.invalidateQueries({ queryKey: ['cashRecon'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Could not save the cash count.'),
  });
  const reportPending = useMutation({
    mutationFn: async () => (await api.post('/dashboard/cash-count-issues', { reason: pendingReason.trim() }, { skipErrorToast: true })).data.data,
    onSuccess: () => {
      toast.success('Pending cash count reported to the manager.');
      setPendingReason(''); setShowPending(false);
      queryClient.invalidateQueries({ queryKey: ['cashRecon'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Could not report the pending cash count.'),
  });
  if (isError) return null;
  const mine = data?.staff?.find((row) => row.userId === user?.userId);
  const latest = mine?.latestCount;
  const olderCounts = (data?.history || []).filter((count) => count.staffUserId === user?.userId && isOldCount(count));
  const valid = amount !== '' && /^\d+(\.\d{1,2})?$/.test(amount);
  const showForm = !latest || correcting;
  const startCorrecting = () => { setAmount(Number(latest.countedAmount).toFixed(2)); setNote(''); setCorrecting(true); };
  const stopCorrecting = () => { setAmount(''); setNote(''); setCorrecting(false); };

  return (
    <section aria-labelledby="my-cash-title" className="rounded-xl border border-border bg-surface p-4 shadow-sm">
      <h2 id="my-cash-title" className="mb-3 flex items-center gap-2 text-sm font-bold text-text"><Banknote size={17} className="text-primary-600" /> Your cash today</h2>
      {isLoading ? <SkeletonLines lines={3} label="Loading your cash…" /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-1 text-sm">
            <p className="text-text-muted">Cash you should have</p>
            {mine?.expectedHidden ? <p className="text-sm text-text">Count your cash first. The expected amount is shown after you save the count.</p> : <p className="text-2xl font-bold text-text">{cash(mine?.expectedCash)}</p>}
            <p className="text-xs text-text-muted">{!mine?.expectedHidden && <>{cash(mine?.cashTaken)} cash taken − {cash(mine?.cashRefunded)} cash refunds − {cash(mine?.cashPaidOut)} paid out. </>}Mobile Money, card and online payments are not counted here.</p>
            {!latest && (mine?.pendingIssue ? <p className="mt-2 rounded-lg bg-warning-50 p-2 text-sm text-warning-800">Count pending · {mine.pendingIssue.reason}</p> : <p className="mt-2 text-xs text-text-muted">Not counted yet today.</p>)}
            {olderCounts.length > 0 && (
              <div className="mt-3">
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-text-muted">Earlier counts today · not used</p>
                <ul className="divide-y divide-border rounded-lg border border-border text-text-muted">
                  {olderCounts.map((count) => (
                    <li key={count.cashCountId} className="px-3 py-2">
                      <span className="line-through">{time(count.recordedAt)} · <strong>{cash(count.countedAmount)}</strong>{count.note ? ` · ${count.note}` : ''}</span>
                      <span className="block text-xs">{countStatusLabel(count, time)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="space-y-3">
            {latest && (
              <div className={`rounded-lg border p-3 ${Number(mine.differenceNow) === 0 ? 'border-success-200 bg-success-50' : 'border-warning-200 bg-warning-50'}`}>
                <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Your count · {time(latest.recordedAt)}</p>
                <p className="text-2xl font-bold text-text">{cash(latest.countedAmount)}</p>
                <p className={`text-sm font-semibold ${Number(mine.differenceNow) === 0 ? 'text-success-700' : 'text-warning-700'}`}>{Number(mine.differenceNow) === 0 ? 'Matches the cash you should have' : `Difference ${signed(mine.differenceNow)}`}</p>
                {latest.note && <p className="mt-1 text-xs text-text-muted">Note: {latest.note}</p>}
                {mine.changedSinceCount && <p className="mt-1 text-xs text-warning-800">Payments or refunds changed after this count (expected was {cash(latest.expectedAmount)} then). Correct the count if needed.</p>}
                {!correcting && <button type="button" onClick={startCorrecting} className="btn-secondary mt-3"><PencilLine size={16} /> Correct this count</button>}
              </div>
            )}

            {showForm && (
              <form onSubmit={(event) => { event.preventDefault(); if (valid && !save.isPending) save.mutate(); }} className="space-y-2">
                <label className="block text-sm font-semibold text-text">{correcting ? 'Correct amount (GHS)' : 'Cash you counted (GHS)'}
                  <input value={amount} onChange={(event) => setAmount(event.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" autoFocus={correcting} placeholder="0.00"
                    className="mt-1 min-h-11 w-full rounded-lg border border-border bg-background px-3 text-base text-text" />
                </label>
                <label className="block text-sm font-semibold text-text">Note <span className="font-normal text-text-muted">(optional)</span>
                  <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={300} placeholder={correcting ? 'e.g. typed 450 instead of 500' : 'e.g. GHS 50 given to manager'} className="mt-1 min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-text" />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button disabled={!valid || save.isPending} className="btn-primary min-h-11">
                    {save.isPending && <Loader2 size={16} className="animate-spin" />} {correcting ? 'Save corrected count' : 'Save cash count'}
                  </button>
                  {correcting && <button type="button" disabled={save.isPending} onClick={stopCorrecting} className="btn-secondary min-h-11">Keep {cash(latest.countedAmount)}</button>}
                </div>
                <p className="text-xs text-text-muted">{correcting ? `The new amount replaces ${cash(latest.countedAmount)}. The old count stays in the history for your manager.` : 'You can correct the amount later if you make a mistake.'}</p>
              </form>
            )}

            {!latest && <div className="border-t border-border pt-3">
              <button type="button" onClick={() => setShowPending((current) => !current)} className="min-h-10 text-sm font-semibold text-primary-700 underline">Cannot count cash now</button>
              {showPending && <div className="mt-2 space-y-2">
                <label className="block text-sm font-semibold text-text">Why is the count pending?
                  <textarea value={pendingReason} onChange={(event) => setPendingReason(event.target.value)} maxLength={300} rows={2} className="mt-1 w-full rounded-lg border border-border bg-background p-3 text-sm text-text" />
                </label>
                <button type="button" disabled={!pendingReason.trim() || reportPending.isPending} onClick={() => reportPending.mutate()} className="min-h-10 rounded-lg border border-warning-300 bg-warning-50 px-3 text-sm font-semibold text-warning-800 disabled:opacity-50">{reportPending.isPending ? 'Saving…' : 'Report pending count'}</button>
              </div>}
            </div>}
          </div>
        </div>
      )}
      {!isLoading && <CashPaidOut movements={data?.movements} userId={user?.userId} />}
    </section>
  );
}
