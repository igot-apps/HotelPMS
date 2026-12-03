import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../lib/axios';
import ReasonSelect from './ReasonSelect';
import { invalidateCorrections } from '../../lib/correction-actions';
import { addDays, daysBetween, defaultToday } from '../../lib/period';

const field = 'mt-1 min-h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-base font-normal text-text sm:text-sm';
const CONFIRM = { ROOM_NOT_CLEAN: () => ({ uncleanRoomConfirmed: true }), BALANCE_OWING: () => ({ owingConfirmed: true }), OCCUPANT_ALREADY_CHECKED_IN: (details) => ({ duplicateOccupantConfirmation: details?.confirmation }) };

// A guest who arrived after midnight or yesterday and was not typed in. Saved in one step on the server.
export default function LateEntryDialog({ timeZone, onClose, onSaved }) {
  const client = useQueryClient();
  const today = defaultToday(timeZone);
  const yesterday = addDays(today, -1);
  const [form, setForm] = useState({ guestName: '', guestPhone: '', roomId: '', arrivedAt: `${yesterday}T20:00`, left: false, departedAt: '', checkOutDate: addDays(today, 1), price: '', priceReason: '', amount: '', method: 'Cash', reason: '' });
  const set = (name) => (event) => setForm((current) => ({ ...current, [name]: event.target.type === 'checkbox' ? event.target.checked : event.target.value }));
  const { data: rooms = [] } = useQuery({ queryKey: ['rooms', 'late-entry'], queryFn: async () => (await api.get('/rooms', { params: { limit: 500 } })).data.data });
  const room = rooms.find((item) => String(item.roomId) === form.roomId);
  const list = Number(room?.roomType?.basePrice || 0);
  const price = form.price === '' ? list : Number(form.price);
  const nights = Math.max(1, daysBetween(yesterday, form.left ? today : form.checkOutDate || today) - 1);
  const mutation = useMutation({
    mutationFn: async (extra) => (await api.post('/reservations/late-entry', {
      guestName: form.guestName, guestPhone: form.guestPhone, roomId: Number(form.roomId), arrivedAt: form.arrivedAt, reason: form.reason,
      ...(form.left ? { departedAt: form.departedAt } : { checkOutDate: form.checkOutDate }),
      agreedPricePerNight: price, ...(price !== list ? { priceReason: form.priceReason } : {}),
      ...(Number(form.amount) > 0 ? { payment: { amount: Number(form.amount), method: form.method } } : {}), ...extra,
    }, { skipErrorToast: true })).data.data,
    onSuccess: (saved) => { invalidateCorrections(client); client.invalidateQueries({ queryKey: ['dashboardGlance'] }); toast.success('Stay saved.'); onSaved?.(saved); onClose(); },
    onError: (error, extra) => {
      const reply = error.response?.data;
      const flag = CONFIRM[reply?.code]?.(reply.details);
      if (flag && !(extra && Object.keys(flag)[0] in extra) && window.confirm(reply.message)) return mutation.mutate({ ...extra, ...flag });
      toast.error(reply?.message || 'Could not save the stay. Try again.');
    },
  });
  const busy = mutation.isPending;
  return (
    <div className="mobile-dialog-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="late-title">
      <form onSubmit={(event) => { event.preventDefault(); mutation.mutate(undefined); }} className="max-h-[calc(100dvh-1.5rem)] w-full max-w-lg space-y-4 overflow-y-auto rounded-xl border border-border bg-surface p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <h2 id="late-title" className="flex items-center gap-2 text-lg font-bold text-text"><Clock size={20} className="text-primary-600" /> Late entry</h2>
          <button type="button" aria-label="Close" disabled={busy} onClick={onClose} className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border text-text"><X size={18} /></button>
        </div>
        <p className="text-sm text-text-muted">For a guest who arrived after midnight, or yesterday, and is not in the system yet. The first night is {yesterday}. One day back at most.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-semibold text-text">Guest name<input required maxLength={200} value={form.guestName} onChange={set('guestName')} className={field} /></label>
          <label className="block text-sm font-semibold text-text">Phone (optional)<input type="tel" inputMode="tel" value={form.guestPhone} onChange={set('guestPhone')} className={field} /></label>
          <label className="block text-sm font-semibold text-text">Room<select required value={form.roomId} onChange={set('roomId')} className={field}><option value="">Select room</option>{rooms.filter((item) => item.operationalStatus !== 'Maintenance').map((item) => <option key={item.roomId} value={item.roomId}>{item.roomNumber} — {item.roomType?.typeName}</option>)}</select></label>
          <label className="block text-sm font-semibold text-text">Arrived at<input required type="datetime-local" min={`${yesterday}T06:00`} max={`${today}T05:59`} value={form.arrivedAt} onChange={set('arrivedAt')} className={field} /></label>
        </div>
        <label className="flex min-h-11 items-center gap-3 text-sm font-semibold text-text"><input type="checkbox" checked={form.left} onChange={set('left')} className="h-5 w-5" /> The guest has already left</label>
        {form.left
          ? <label className="block text-sm font-semibold text-text">Left at<input required type="datetime-local" min={form.arrivedAt} value={form.departedAt} onChange={set('departedAt')} className={field} /></label>
          : <label className="block text-sm font-semibold text-text">Departure date<input required type="date" min={today} value={form.checkOutDate} onChange={set('checkOutDate')} className={field} /></label>}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-semibold text-text">Price per night (GHS)<input type="number" min="0.01" step="0.01" inputMode="decimal" value={form.price} placeholder={list ? list.toFixed(2) : ''} onChange={set('price')} className={field} /></label>
          {price !== list && <label className="block text-sm font-semibold text-text">Why was this price agreed?<input required minLength={5} maxLength={300} value={form.priceReason} onChange={set('priceReason')} className={field} /></label>}
          <label className="block text-sm font-semibold text-text">Paid now (GHS)<input type="number" min="0" step="0.01" inputMode="decimal" value={form.amount} onChange={set('amount')} className={field} /></label>
          <label className="block text-sm font-semibold text-text">Payment method<select value={form.method} onChange={set('method')} className={field}><option value="Cash">Cash</option><option value="Card">Card</option><option value="MobileMoney">Mobile money</option></select></label>
        </div>
        {room && <p className="rounded-lg bg-secondary-50 p-3 text-sm text-text">{nights} night{nights === 1 ? '' : 's'} × GHS {price.toFixed(2)} = <strong>GHS {(nights * price).toFixed(2)}</strong></p>}
        <ReasonSelect action="late-entry" value={form.reason} onChange={(reason) => setForm((current) => ({ ...current, reason }))} className={field} disabled={busy} />
        <div className="flex justify-end gap-2">
          <button type="button" disabled={busy} onClick={onClose} className="min-h-11 rounded-lg border border-border px-4 text-sm text-text">Cancel</button>
          <button disabled={busy || form.reason.trim().length < 5} className="min-h-11 rounded-lg bg-primary-600 px-4 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Saving…' : 'Save stay'}</button>
        </div>
      </form>
    </div>
  );
}
