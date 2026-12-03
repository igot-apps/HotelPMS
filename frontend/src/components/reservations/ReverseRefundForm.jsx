import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../../lib/axios';
import ReasonSelect from './ReasonSelect';
import { invalidateCorrections } from '../../lib/correction-actions';

const field = 'mt-1 min-h-11 w-full min-w-0 rounded-lg border border-border bg-background p-2 text-base text-text sm:text-sm';

// Take back a refund recorded by mistake, or replace it with the right amount or method. The original stays in the history.
export default function ReverseRefundForm({ refund, onClose }) {
  const client = useQueryClient();
  const [kind, setKind] = useState('remove');
  const [newAmount, setNewAmount] = useState(Number(refund.amount).toFixed(2));
  const [newMethod, setNewMethod] = useState(refund.method);
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState(null);
  const edit = (setter) => (value) => { setPreview(null); setter(value); };
  const mutation = useMutation({
    mutationFn: async (apply) => (await api.post(`/reservations/refunds/${refund.refundId}/reverse`, {
      reason, ...(kind === 'replace' ? { newAmount: Number(newAmount), newMethod } : {}),
      ...(apply ? { expectedVersion: preview.version } : { preview: true }),
    }, { skipErrorToast: true })).data.data,
    onSuccess: (result, apply) => {
      if (!apply) return setPreview(result);
      invalidateCorrections(client);
      toast.success('Refund entry corrected. The original stays in the history.');
      onClose();
    },
    onError: (error) => { setPreview(null); toast.error(error.response?.data?.message || 'Could not correct the refund.'); },
  });
  return (
    <form onSubmit={(event) => { event.preventDefault(); mutation.mutate(Boolean(preview)); }} className="mt-2 space-y-3 rounded-lg border border-border bg-secondary-50 p-3">
      <label className="block text-sm text-text">What went wrong?
        <select value={kind} disabled={mutation.isPending} onChange={(event) => edit(setKind)(event.target.value)} className={field}>
          <option value="remove">The money was not returned to the guest</option>
          <option value="replace">The amount or method was typed wrongly</option>
        </select>
      </label>
      {kind === 'replace' && <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm text-text">Amount really returned (GHS)<input required type="number" min="0.01" step="0.01" inputMode="decimal" value={newAmount} onChange={(event) => edit(setNewAmount)(event.target.value)} className={field} /></label>
        <label className="block text-sm text-text">Return method<select value={newMethod} onChange={(event) => edit(setNewMethod)(event.target.value)} className={field}><option value="Cash">Cash</option><option value="MobileMoney">Mobile money</option><option value="BankTransfer">Bank transfer</option></select></label>
      </div>}
      <ReasonSelect action="reverse-refund" value={reason} onChange={edit(setReason)} disabled={mutation.isPending} className={field} />
      {preview && <p role="status" className="rounded-lg border border-warning-200 bg-warning-50 p-3 text-sm text-warning-800">{preview.message} Paid total becomes GHS {preview.newPaid.toFixed(2)}.</p>}
      <div className="flex flex-wrap gap-2">
        <button disabled={mutation.isPending || reason.trim().length < 5} className="min-h-11 rounded-lg bg-primary-600 px-4 text-sm font-semibold text-white disabled:opacity-50">{mutation.isPending ? 'Checking…' : preview ? 'Confirm' : 'Review'}</button>
        <button type="button" disabled={mutation.isPending} onClick={onClose} className="min-h-11 rounded-lg border border-border px-4 text-sm text-text disabled:opacity-50">Close</button>
      </div>
    </form>
  );
}
