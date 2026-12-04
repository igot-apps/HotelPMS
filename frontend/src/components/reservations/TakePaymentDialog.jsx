import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Loader2, Printer, Wallet, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { recordPayment } from '../../api/payments';
import PaymentMethodPicker, { methodLabel, referenceHint, takesReference } from '../payments/PaymentMethodPicker';

const field = 'w-full rounded-lg border border-border bg-background px-4 py-2.5 text-text outline-none transition focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20';

// Record a desk payment straight from a booking row. Same request and fields as the
// reservation details page, prefilled with the balance due. After saving it offers the receipt.
export default function TakePaymentDialog({ reservation, onClose }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const balanceDue = Math.max(0, Number(reservation.totalAmount || 0) - Number(reservation.amountPaid || 0));
  const [form, setForm] = useState({ amount: '', paymentMethod: '', gatewayReference: '', notes: '' });
  const [saved, setSaved] = useState(null);
  const change = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  const amount = parseFloat(form.amount);
  const mutation = useMutation({
    mutationFn: () => recordPayment({ reservationId: reservation.reservationId, amount, paymentMethod: form.paymentMethod, gatewayReference: (takesReference(form.paymentMethod) && form.gatewayReference.trim()) || null, notes: form.notes || null }),
    onSuccess: (response) => {
      for (const key of ['reservations', 'reservation', 'reservationStats', 'payments', 'dashboardGlance', 'checkoutAlerts', 'owedAfterCheckout', 'myDay']) queryClient.invalidateQueries({ queryKey: [key] });
      toast.success(`Payment of GHS ${amount.toFixed(2)} recorded.`);
      setSaved({ amount, method: form.paymentMethod, paymentId: response?.data?.data?.paymentId });
    },
  });
  const guest = reservation.guestNameSnapshot || reservation.platformGuest?.fullName || reservation.propertyGuest?.fullName || 'Guest';
  const printReceipt = () => {
    onClose();
    navigate(`/bookings/${reservation.reservationId}?do=receipt${saved?.paymentId ? `&payment=${saved.paymentId}` : ''}`);
  };

  return (
    <div className="mobile-dialog-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="take-payment-title">
      {saved ? (
        <div className="w-full max-w-md overflow-hidden rounded-xl border border-border bg-surface p-6 text-center shadow-xl">
          <CheckCircle2 size={40} className="mx-auto text-success-600" />
          <h2 id="take-payment-title" className="mt-3 text-xl font-bold text-text">Payment recorded</h2>
          <p className="mt-1 text-sm text-text-muted">GHS {saved.amount.toFixed(2)} · {methodLabel(saved.method)} · {guest} · {reservation.confirmationCode}</p>
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-center">
            <button type="button" onClick={onClose} className="min-h-11 rounded-lg border border-border px-5 text-sm font-semibold text-text hover:bg-secondary-50">Done</button>
            <button type="button" onClick={printReceipt} className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary-600 px-5 text-sm font-semibold text-text-inverted hover:bg-primary-700"><Printer size={16} /> Print receipt</button>
          </div>
        </div>
      ) : (
      <form onSubmit={(event) => { event.preventDefault(); if (!mutation.isPending && form.paymentMethod) mutation.mutate(); }} className="w-full max-w-md overflow-hidden rounded-xl border border-border bg-surface shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-border p-5">
          <div>
            <h2 id="take-payment-title" className="flex items-center gap-2 text-xl font-bold text-text"><Wallet size={20} className="text-primary-600" /> Take payment</h2>
            <p className="mt-1 text-xs text-text-muted">{guest} · {reservation.confirmationCode} · Balance due: <strong className="text-danger-700">{balanceDue.toFixed(2)} GHS</strong></p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-lg p-2 text-text-muted hover:bg-secondary-100"><X size={20} /></button>
        </div>
        <div className="space-y-4 p-5">
          {mutation.isError && <p role="alert" className="flex items-start gap-2 rounded-lg border border-danger-100 bg-danger-50 p-3 text-sm text-danger-600"><AlertCircle size={16} className="mt-0.5 shrink-0" />{mutation.error?.response?.data?.message || 'Failed to record payment'}</p>}
          <label className="block text-sm font-semibold text-text">Amount (GHS)
            <input type="number" step="0.01" min="0.01" name="amount" required value={form.amount} onChange={change} placeholder={balanceDue.toFixed(2)} inputMode="decimal" className={`${field} mt-1.5`} />
          </label>
          <PaymentMethodPicker value={form.paymentMethod} onChange={(paymentMethod) => setForm((current) => ({ ...current, paymentMethod }))} />
          {takesReference(form.paymentMethod) && (
            <label className="block text-sm font-semibold text-text">Reference (optional)
              <input type="text" name="gatewayReference" maxLength={60} value={form.gatewayReference} onChange={change} placeholder={referenceHint(form.paymentMethod)} className={`${field} mt-1.5`} />
            </label>
          )}
          <label className="block text-sm font-semibold text-text">Note (optional)
            <input type="text" name="notes" value={form.notes} onChange={change} placeholder="e.g. Part payment" className={`${field} mt-1.5`} />
          </label>
        </div>
        <div className="flex justify-end gap-3 border-t border-border p-5">
          <button type="button" onClick={onClose} className="rounded-lg border border-border px-5 py-2.5 text-sm font-semibold text-text hover:bg-secondary-50">Cancel</button>
          <button disabled={mutation.isPending || !(amount > 0) || !form.paymentMethod} className="flex items-center gap-2 rounded-lg bg-primary-600 px-5 py-2.5 text-sm font-semibold text-text-inverted hover:bg-primary-700 disabled:opacity-50">
            {mutation.isPending && <Loader2 size={16} className="animate-spin" />}
            {!form.paymentMethod ? 'Choose how the guest paid' : `Record${amount > 0 ? ` GHS ${amount.toFixed(2)}` : ''} · ${methodLabel(form.paymentMethod)}`}
          </button>
        </div>
      </form>
      )}
    </div>
  );
}
