import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../../lib/axios';
import ReasonSelect from './ReasonSelect';
import { invalidateCorrections } from '../../lib/correction-actions';

const field = 'mt-1 min-h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-base font-normal text-text sm:text-sm';
const cash = (value) => `GHS ${Number(value || 0).toFixed(2)}`;

// Extra charges (laundry, minibar, damage). They are added to the booking total; a mistake is reversed, never deleted.
export default function ChargesPanel({ reservation }) {
  const client = useQueryClient();
  const id = reservation.reservationId;
  const charges = reservation.charges || [];
  const reversed = new Set(charges.map((item) => item.reversesChargeId).filter(Boolean));
  const stays = (reservation.reservationRooms || []).filter((stay) => ['CheckedIn', 'CheckedOut'].includes(stay.status));
  const allowed = ['Confirmed', 'InHouse', 'Completed'].includes(reservation.status) && stays.length > 0;
  const [form, setForm] = useState({ description: '', amount: '', stayId: '' });
  const [reversing, setReversing] = useState(null);
  const [reason, setReason] = useState('');
  const set = (name) => (event) => setForm((current) => ({ ...current, [name]: event.target.value }));
  const done = (message) => { invalidateCorrections(client); toast.success(message); };
  const failed = (error) => toast.error(error.response?.data?.message || 'Could not save. Try again.');
  const add = useMutation({ mutationFn: async () => (await api.post(`/reservations/${id}/charges`, { ...form, amount: Number(form.amount) }, { skipErrorToast: true })).data.data,
    onSuccess: (saved) => { setForm({ description: '', amount: '', stayId: '' }); done(`Charge added. Balance due ${cash(saved.balanceDue)}.`); }, onError: failed });
  const reverse = useMutation({ mutationFn: async (chargeId) => (await api.post(`/reservations/${id}/charges/${chargeId}/reverse`, { reason }, { skipErrorToast: true })).data.data,
    onSuccess: () => { setReversing(null); setReason(''); done('Charge reversed. The original stays in the history.'); }, onError: failed });
  return (
    <div className="space-y-4">
      <p className="text-sm text-text-muted">Extra charges total <strong className="text-text">{cash(reservation.extrasTotal)}</strong>, included in the booking total of {cash(reservation.totalAmount)}.</p>
      {charges.length > 0 && (
        <ul className="divide-y divide-border rounded-lg border border-border text-sm">
          {charges.map((item) => (
            <li key={item.chargeId} className="px-3 py-2 text-text">
              <div className="flex items-start justify-between gap-3">
                <span className={`min-w-0 break-words ${reversed.has(item.chargeId) ? 'text-text-muted line-through' : ''}`}>{item.description}{item.roomNumber ? ` · Room ${item.roomNumber}` : ''}</span>
                <strong className="shrink-0">{cash(item.amount)}</strong>
              </div>
              <p className="text-xs text-text-muted">{item.recordedByName} · {new Date(item.createdAt).toLocaleString()}{item.reason ? ` · ${item.reason}` : ''}</p>
              {!item.reversesChargeId && !reversed.has(item.chargeId) && (reversing === item.chargeId ? (
                <div className="mt-2 space-y-2">
                  <ReasonSelect action="reverse-charge" value={reason} onChange={setReason} disabled={reverse.isPending} className={field} />
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={reverse.isPending || reason.trim().length < 5} onClick={() => reverse.mutate(item.chargeId)} className="min-h-11 rounded-lg bg-primary-600 px-4 text-sm font-semibold text-white disabled:opacity-50">{reverse.isPending ? 'Saving…' : 'Reverse charge'}</button>
                    <button type="button" disabled={reverse.isPending} onClick={() => setReversing(null)} className="min-h-11 rounded-lg border border-border px-4 text-sm text-text">Keep</button>
                  </div>
                </div>
              ) : <button type="button" onClick={() => { setReversing(item.chargeId); setReason(''); }} className="min-h-11 text-sm font-semibold text-primary-700 underline">Added by mistake? Reverse</button>)}
            </li>
          ))}
        </ul>
      )}
      {allowed ? (
        <form onSubmit={(event) => { event.preventDefault(); if (!add.isPending) add.mutate(); }} className="space-y-3">
          <label className="block text-sm font-semibold text-text">What is the charge for?<input required minLength={3} maxLength={200} value={form.description} onChange={set('description')} placeholder="e.g. Laundry, two shirts" className={field} /></label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-semibold text-text">Amount (GHS)<input required type="number" min="0.01" step="0.01" inputMode="decimal" value={form.amount} onChange={set('amount')} className={field} /></label>
            <label className="block text-sm font-semibold text-text">Room (optional)<select value={form.stayId} onChange={set('stayId')} className={field}><option value="">Whole booking</option>{stays.map((stay) => <option key={stay.reservationRoomId} value={stay.reservationRoomId}>Room {stay.room?.roomNumber || stay.roomNumberSnapshot}</option>)}</select></label>
          </div>
          {reservation.status === 'Completed' && <p className="rounded-lg bg-warning-50 p-3 text-sm text-warning-800">The guest has checked out. The charge will show as money owed.</p>}
          <button disabled={add.isPending || form.description.trim().length < 3 || !(Number(form.amount) > 0)} className="min-h-11 rounded-lg bg-primary-600 px-4 text-sm font-semibold text-white disabled:opacity-50">{add.isPending ? 'Saving…' : 'Add charge'}</button>
        </form>
      ) : <p className="text-sm text-text-muted">Extra charges can be added once a guest has checked in.</p>}
    </div>
  );
}
