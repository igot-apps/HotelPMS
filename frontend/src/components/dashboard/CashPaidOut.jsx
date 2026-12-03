import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../../lib/axios';

const cash = (value) => `GHS ${Number(value || 0).toFixed(2)}`;
const time = (value) => new Date(value).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const field = 'mt-1 min-h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-base font-normal text-text sm:text-sm';

// Cash taken from the desk for something other than a guest refund. A mistake is reversed, never deleted.
export default function CashPaidOut({ movements = [], userId, manager = false, readOnly = false }) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [reversing, setReversing] = useState(null);
  const [reversalReason, setReversalReason] = useState('');
  const done = (message) => { toast.success(message); client.invalidateQueries({ queryKey: ['cashRecon'] }); };
  const failed = (error) => toast.error(error.response?.data?.message || 'Could not save. Try again.');
  const save = useMutation({
    mutationFn: async () => api.post('/dashboard/cash-paid-outs', { amount: Number(amount), reason }, { skipErrorToast: true }),
    onSuccess: () => { setAmount(''); setReason(''); setOpen(false); done('Cash paid out recorded.'); }, onError: failed,
  });
  const reverse = useMutation({
    mutationFn: async (id) => api.post(`/dashboard/cash-paid-outs/${id}/reverse`, { reason: reversalReason }, { skipErrorToast: true }),
    onSuccess: () => { setReversing(null); setReversalReason(''); done('Entry reversed. The original stays in the history.'); }, onError: failed,
  });
  const reversed = new Set(movements.map((item) => item.reversesMovementId).filter(Boolean));
  return (
    <div className="mt-4 border-t border-border pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-text">Cash paid out</h3>
        {!open && !readOnly && <button type="button" onClick={() => setOpen(true)} className="btn-secondary min-h-11">Record cash paid out</button>}
      </div>
      {open && (
        <form onSubmit={(event) => { event.preventDefault(); if (!save.isPending) save.mutate(); }} className="mt-2 space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-sm font-semibold text-text">Amount (GHS)<input required type="number" min="0.01" step="0.01" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} className={field} /></label>
            <label className="block text-sm font-semibold text-text">What was it for?<input required minLength={5} maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="e.g. fuel for the generator" className={field} /></label>
          </div>
          <p className="text-xs text-text-muted">For guest refunds use Refunds on the booking instead.</p>
          <div className="flex flex-wrap gap-2">
            <button disabled={save.isPending || !(Number(amount) > 0) || reason.trim().length < 5} className="btn-primary min-h-11">{save.isPending ? 'Saving…' : 'Save'}</button>
            <button type="button" disabled={save.isPending} onClick={() => setOpen(false)} className="btn-secondary min-h-11">Cancel</button>
          </div>
        </form>
      )}
      {movements.length > 0 && (
        <ul className="mt-2 divide-y divide-border rounded-lg border border-border text-sm">
          {movements.map((item) => (
            <li key={item.cashMovementId} className="px-3 py-2 text-text">
              <span className={reversed.has(item.cashMovementId) ? 'text-text-muted line-through' : ''}>{time(item.createdAt)} · <strong>{cash(item.amount)}</strong> · {item.reversesMovementId ? 'Reversal: ' : ''}{item.reason}</span>
              <span className="block text-xs text-text-muted">{item.staffName}{item.recordedByName !== item.staffName ? ` · recorded by ${item.recordedByName}` : ''}</span>
              {!item.reversesMovementId && !reversed.has(item.cashMovementId) && (manager || item.staffUserId === userId) && (reversing === item.cashMovementId ? (
                <span className="mt-2 block space-y-2">
                  <input aria-label="Why is this entry wrong?" placeholder="Why is this entry wrong?" maxLength={300} value={reversalReason} onChange={(event) => setReversalReason(event.target.value)} className={field} />
                  <span className="flex flex-wrap gap-2">
                    <button type="button" disabled={reverse.isPending || reversalReason.trim().length < 5} onClick={() => reverse.mutate(item.cashMovementId)} className="btn-primary min-h-11">{reverse.isPending ? 'Saving…' : 'Reverse entry'}</button>
                    <button type="button" disabled={reverse.isPending} onClick={() => setReversing(null)} className="btn-secondary min-h-11">Keep</button>
                  </span>
                </span>
              ) : <button type="button" onClick={() => { setReversing(item.cashMovementId); setReversalReason(''); }} className="min-h-11 text-sm font-semibold text-primary-700 underline">Entered by mistake? Reverse</button>)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
