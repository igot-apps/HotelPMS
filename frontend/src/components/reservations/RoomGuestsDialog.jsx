import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Loader2, UserPlus, Users, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../lib/axios';

const field = 'w-full rounded-lg border border-border bg-background px-4 py-2.5 text-text outline-none transition focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20';
const ghs = (value) => `GHS ${Number(value || 0).toFixed(2)}`;

// "Can my partner stay with me?": add a guest to a booked room. The room type's policy (set by the
// manager) decides the limit and any fee per night; the fee is added to the booking as an extra charge.
export default function RoomGuestsDialog({ reservationId, stay, onClose }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [removing, setRemoving] = useState(null);
  const quoteKey = ['roomGuests', reservationId, stay.reservationRoomId];
  const quote = useQuery({ queryKey: quoteKey, queryFn: async () => (await api.get(`/reservations/${reservationId}/rooms/${stay.reservationRoomId}/guests/quote`)).data.data });
  const refresh = () => ['reservation', 'reservations', 'reservationStats', 'payments', 'roomGuests', 'dashboardGlance', 'myDay'].forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));

  const add = useMutation({
    mutationFn: async () => (await api.post(`/reservations/${reservationId}/rooms/${stay.reservationRoomId}/guests`, { name, phone, expectedAmount: quote.data.amount }, { skipErrorToast: true })).data.data,
    onSuccess: (data) => {
      toast.success(data.amount > 0 ? `Guest added. ${ghs(data.amount)} added to the booking.` : 'Guest added. No charge.');
      refresh();
      onClose();
    },
    onError: () => quote.refetch(),
  });
  const remove = useMutation({
    mutationFn: async (guest) => (await api.post(`/reservations/${reservationId}/rooms/${stay.reservationRoomId}/guests/${guest.id}/remove`, {}, { skipErrorToast: true })).data.data,
    onSuccess: (data) => {
      toast.success(data.reversed > 0 ? `Guest removed. ${ghs(data.reversed)} taken off the booking.` : 'Guest removed.');
      setRemoving(null);
      refresh();
    },
  });

  const q = quote.data;
  const roomLabel = `Room ${stay.room?.roomNumber || stay.roomNumberSnapshot || ''}`.trim();
  const error = add.error || remove.error;

  return (
    <div className="mobile-dialog-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="room-guests-title">
      <form onSubmit={(event) => { event.preventDefault(); if (q && !q.full && !add.isPending) add.mutate(); }} className="w-full max-w-md space-y-4 rounded-xl border border-border bg-surface p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <h2 id="room-guests-title" className="flex items-center gap-2 text-lg font-bold text-text"><UserPlus size={20} className="text-primary-600" /> Add a guest to {roomLabel}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-border text-text"><X size={18} /></button>
        </div>

        {quote.isLoading && <p className="flex items-center gap-2 text-sm text-text-muted"><Loader2 size={16} className="animate-spin" /> Checking the room's guest policy…</p>}
        {quote.isError && <p role="alert" className="rounded-lg border border-danger-100 bg-danger-50 p-3 text-sm text-danger-600">{quote.error?.response?.data?.message || 'Could not load this room.'}</p>}

        {q && (
          <>
            <div className="rounded-lg border border-border bg-secondary-50 p-3 text-sm text-text">
              <p className="flex items-center gap-1.5 font-semibold"><Users size={16} className="text-primary-600" /> {q.roomType}: up to {q.maxGuests} {q.maxGuests === 1 ? 'guest' : 'guests'} · now {q.guestCount}</p>
              <p className="mt-1 text-text-muted">{q.maxGuests > q.includedGuests ? `Price covers ${q.includedGuests}. ${q.policyFee > 0 ? `Each extra guest: ${ghs(q.policyFee)} per night.` : 'Extra guests stay free.'}` : 'All guests are included in the price.'}</p>
            </div>

            {q.guests.length > 0 && (
              <ul className="space-y-1.5">
                {q.guests.map((guest) => (
                  <li key={guest.id} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-text">{guest.name || 'Guest (no name)'}{guest.phone ? ` · ${guest.phone}` : ''}</span>
                      <span className="block truncate text-xs text-text-muted">Added by {guest.addedByName} · {guest.amount > 0 ? ghs(guest.amount) : 'no charge'}</span>
                    </span>
                    {removing === guest.id ? (
                      <span className="flex shrink-0 gap-1">
                        <button type="button" disabled={remove.isPending} onClick={() => remove.mutate(guest)} className="min-h-10 rounded-lg bg-danger-600 px-3 text-xs font-semibold text-white hover:bg-danger-700 disabled:opacity-50">{guest.amount > 0 ? 'Remove and refund fee' : 'Remove'}</button>
                        <button type="button" onClick={() => setRemoving(null)} className="min-h-10 rounded-lg border border-border px-3 text-xs font-semibold text-text">Keep</button>
                      </span>
                    ) : (
                      <button type="button" onClick={() => setRemoving(guest.id)} className="min-h-10 shrink-0 rounded-lg border border-border px-3 text-xs font-semibold text-danger-700 hover:bg-danger-50">Remove</button>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {q.full ? (
              <p role="alert" className="flex items-start gap-2 rounded-lg border border-warning-200 bg-warning-50 p-3 text-sm text-warning-800"><AlertCircle size={16} className="mt-0.5 shrink-0" />{roomLabel} allows {q.maxGuests} {q.maxGuests === 1 ? 'guest' : 'guests'} and already has {q.guestCount}. Move the booking to a bigger room or add a second room.</p>
            ) : (
              <>
                <label className="block text-sm font-semibold text-text">Guest name (optional)
                  <input type="text" maxLength={100} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Ama Mensah" className={`${field} mt-1.5`} />
                </label>
                <label className="block text-sm font-semibold text-text">Phone (optional)
                  <input type="tel" maxLength={30} value={phone} onChange={(event) => setPhone(event.target.value)} className={`${field} mt-1.5`} />
                </label>
                <p className={`rounded-lg p-3 text-sm font-semibold ${q.amount > 0 ? 'bg-primary-50 text-primary-900' : 'bg-success-50 text-success-800'}`}>
                  {q.amount > 0 ? `Extra guest fee: ${ghs(q.feePerNight)} × ${q.nights} ${q.nights === 1 ? 'night' : 'nights'} = ${ghs(q.amount)}` : 'No extra charge for this guest.'}
                </p>
              </>
            )}
          </>
        )}

        {error && <p role="alert" className="flex items-start gap-2 rounded-lg border border-danger-100 bg-danger-50 p-3 text-sm text-danger-600"><AlertCircle size={16} className="mt-0.5 shrink-0" />{error.response?.data?.message || 'Something went wrong.'}</p>}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className="min-h-11 rounded-lg border border-border px-5 text-sm font-semibold text-text hover:bg-secondary-50">{q?.full ? 'Close' : 'Cancel'}</button>
          {q && !q.full && (
            <button disabled={add.isPending} className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary-600 px-5 text-sm font-semibold text-text-inverted hover:bg-primary-700 disabled:opacity-50">
              {add.isPending && <Loader2 size={16} className="animate-spin" />}
              {q.amount > 0 ? `Add guest and charge ${ghs(q.amount)}` : 'Add guest'}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
