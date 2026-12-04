import { useState } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import api from '../../lib/axios';
import toast from 'react-hot-toast';
import { useAuthStore } from '../../store/authStore';
import ReasonSelect from './ReasonSelect';
import CorrectionRequests, { CorrectionImpact } from './CorrectionRequests';
import { invalidateCorrections } from '../../lib/correction-actions';
import { addDays, defaultToday } from '../../lib/period';

export default function ReservationRecoveryPanel({ reservation, embedded = false, initialAction, initialStayId }) {
  const userId = useAuthStore(state => state.user?.userId);
  const client = useQueryClient();
  const id = reservation.reservationId;
  const [form, setForm] = useState({ action: initialAction ? initialAction : reservation.status === 'NoShow' ? 'correct-payment' : reservation.status === 'Cancelled' ? 'restore' : reservation.reservationRooms?.some(stay => stay.status === 'CheckedIn') ? 'undo-checkin' : reservation.reservationRooms?.some(stay => stay.status === 'CheckedOut') ? 'undo-checkout' : 'correct-date', stayId: initialStayId ? String(initialStayId) : '', targetRoomId: '', paymentId: '', newAmount: '', newMethod: '', newPaymentDate: '', targetConfirmationCode: '', newCheckOutDate: '', newCheckInDate: '', option: 'keepNights', newPrice: '', reason: '' });
  const [preview, setPreview] = useState(null);
  const [stayIds, setStayIds] = useState(initialStayId && ['change-arrival', 'correct-date'].includes(initialAction) ? [Number(initialStayId)] : []);
  const multiRoom = ['undo-checkin', 'undo-checkout', 'correct-date', 'credit-checkout', 'change-arrival'].includes(form.action);
  const [pendingRequest, setPendingRequest] = useState(false);
  const access = useQuery({ queryKey: ['correctionAccess', userId], queryFn: async () => (await api.get('/reservations/correction-access')).data.data, refetchInterval: 15000 });
  const actionAccess = access.data?.find(item => item.action === form.action);
  const canApply = preview?.canApply ?? actionAccess?.canApply === true;
  const { data: history = [] } = useQuery({ queryKey: ['reservationCorrections', id], queryFn: async () => (await api.get(`/reservations/${id}/corrections`)).data.data });
  const { data: rooms = [] } = useQuery({ queryKey: ['transferRooms', id], enabled: ['transfer', 'add-room'].includes(form.action), queryFn: async () => (await api.get('/rooms', { params: { limit: 500 } })).data.data });
  // Leave out rooms booked for the rest of the stay (the server still checks; this only hides rooms it would refuse).
  const moveStay = reservation.reservationRooms?.find(stay => String(stay.reservationRoomId) === String(form.stayId));
  const moveFrom = defaultToday(reservation.property?.timezone);
  const moveTo = moveStay?.checkOutDate ? String(moveStay.checkOutDate).slice(0, 10) : '';
  const { data: freeRoomIds = null } = useQuery({
    queryKey: ['transferFreeRooms', id, form.stayId, moveFrom, moveTo], enabled: form.action === 'transfer' && Boolean(moveStay), // the server uses the staff member's own hotel
    queryFn: async () => new Set(((await api.get('/rooms/available', { params: { checkInDate: moveFrom, checkOutDate: moveTo > moveFrom ? moveTo : addDays(moveFrom, 1), propertyId: reservation.propertyId } })).data.data || []).map(room => room.roomId)),
    retry: false,
  });
  const addFrom = form.newCheckInDate || [moveFrom, String(reservation.checkInDate).slice(0, 10)].sort().at(-1);
  const addTo = form.newCheckOutDate || String(reservation.checkOutDate).slice(0, 10);
  const { data: addRooms = [] } = useQuery({
    queryKey: ['transferRooms', id, 'add', addFrom, addTo], enabled: form.action === 'add-room' && Boolean(addFrom) && addTo > addFrom,
    queryFn: async () => (await api.get('/rooms/available', { params: { checkInDate: addFrom, checkOutDate: addTo, propertyId: reservation.propertyId } })).data.data || [],
    retry: false,
  });
  const mutation = useMutation({
    mutationFn: async (apply) => {
      if (apply && !canApply) throw Object.assign(new Error(), { response: { data: { message: 'Only a manager can apply this correction. Ask a manager to do it.' } } });
      const request = false;
      return { ...(await api.post(`/reservations/${id}/${request ? 'correction-requests' : 'corrections'}`, { ...form, ...(form.action === 'add-room' ? { stayId: undefined } : {}), ...(multiRoom ? { stayIds } : {}), preview: !apply, expectedVersion: apply ? preview?.version : undefined })).data.data, requested: request };
    },
    onSuccess: (result, apply) => {
      if (!apply) { setPreview(result); return; }
      setPreview(null); setStayIds([]); setForm(current => ({ ...current, reason: '' }));
      invalidateCorrections(client);
      toast.success(result.requested ? 'Request sent. The reservation stays unchanged until a manager approves.' : 'Correction applied and recorded in history.');
    },
    onError: error => {
      const reply = error.response?.data;
      if (reply?.code === 'OVERPAYMENT' && !form.overpaymentConfirmed && window.confirm(reply.message)) { setPreview(null); setForm(current => ({ ...current, overpaymentConfirmed: true })); toast('Confirmed. Preview the correction again.'); return; }
      setPreview(null); toast.error(error.response?.data?.message || 'Could not apply correction.'); },
  });
  const change = event => { setPreview(null); setForm(current => ({ ...current, overpaymentConfirmed: undefined })); if (event.target.name === 'action') setStayIds([]); setForm(current => ({ ...current, ...(event.target.name === 'paymentId' ? { newAmount: String(Number((reservation.payments || []).find(payment => String(payment.paymentId) === event.target.value)?.amount || 0)) } : {}), ...(event.target.name === 'action' ? { reason: '', stayId: '', newPrice: '', newCheckInDate: '', newCheckOutDate: '', targetRoomId: '', priceOption: '' } : {}), [event.target.name]: event.target.value })); };
  const inputClass = 'mt-1 min-h-11 min-w-0 max-w-full w-full rounded-lg border border-border bg-background p-2 text-sm text-text';
  const stays = reservation.reservationRooms || [];
  const expired = reservation.status === 'Expired';
  const closed = reservation.status === 'NoShow'; // an expired booking: only its payments can still be put right
  const eligibleStays = stays.filter(stay => ['undo-checkout', 'actual-departure'].includes(form.action) ? stay.status === 'CheckedOut' : form.action === 'correct-date' ? ['Reserved', 'CheckedIn'].includes(stay.status) : form.action === 'correct-price' ? ['Reserved', 'CheckedIn'].includes(stay.status) : ['change-arrival', 'cancel-room'].includes(form.action) ? stay.status === 'Reserved' : stay.status === 'CheckedIn');
  return <section className={embedded ? "min-w-0 space-y-4" : "min-w-0 space-y-4 rounded-xl border border-border bg-surface p-4 sm:p-6"}>
    {!embedded && <h3 className="text-lg font-bold text-text">Correct or undo actions</h3>}
    {access.isError && <p role="alert" className="text-sm text-danger-700">Could not load correction access. <button onClick={() => access.refetch()} className="min-h-11 underline">Try again</button></p>}
    {expired ? <p className="rounded-lg border border-warning-200 bg-warning-50 p-3 text-sm text-warning-800">This reservation has expired and cannot be changed. Create a new booking if the guest arrives.</p> : <form onSubmit={event => { event.preventDefault(); if (multiRoom && (!stayIds.length || stayIds.some(id => !eligibleStays.some(stay => stay.reservationRoomId === id)))) { setPreview(null); toast.error('Select at least one eligible room.'); return; } mutation.mutate(Boolean(preview)); }} className="space-y-4">
      {pendingRequest && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">You already have a request awaiting manager approval. To change it, withdraw the request below, then submit a new one.</p>}
      <fieldset disabled={mutation.isPending || !access.data || pendingRequest} className="min-w-0 space-y-4">
      <label className="block text-sm text-text">Action<select name="action" value={form.action} onChange={change} className={inputClass} disabled={mutation.isPending}>
        {!closed && <><option value="undo-checkout">Undo mistaken checkout</option>
        <option value="undo-checkin">Undo mistaken check-in</option>
        <option value="restore">Restore cancelled reservation</option>
        <option value="correct-date">Correct departure date and charges</option>
        <option value="change-arrival">Change arrival date</option>
        <option value="correct-price">Correct the price of a room</option>
        <option value="cancel-room">Cancel one room</option>
        <option value="add-room">Add a room to the booking</option>
        <option value="actual-departure">Correct the time a guest left</option>
        <option value="transfer">Transfer guest to another room</option>
        <option value="correct-payment">Correct or void a manual payment</option>
        <option value="credit-checkout">Checkout with outstanding balance</option></>}
        {closed && <option value="correct-payment">Correct or void a manual payment</option>}
      </select></label>
      {access.data && !canApply && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Only a manager can apply this correction. You can preview it, then ask a manager to do it.</p>}
      {form.action === 'correct-date' && !preview && <p className="text-sm text-text-muted">Extend or shorten directly. Shortening only removes nights the guest has not used yet; any overpayment becomes a refund to review.</p>}
      {form.action === 'correct-payment' && <p className="text-sm text-text-muted">Correct the amount, method or day, or move the payment to the right booking. Every change is recorded. Online payments cannot be edited.</p>}
      {preview?.delegationReason && <p role="status" className="text-sm text-text-muted">{preview.delegationReason}</p>}
      {multiRoom && <fieldset className="min-w-0 space-y-2"><legend className="text-sm font-semibold text-text">Rooms to correct</legend><p className="text-sm text-text-muted">Select one or more rooms. The same action and reason apply to all selected rooms.</p>{eligibleStays.length > 0 ? <><label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold text-text"><input type="checkbox" checked={eligibleStays.every(stay => stayIds.includes(stay.reservationRoomId))} onChange={e => { setPreview(null); setStayIds(e.target.checked ? eligibleStays.map(stay => stay.reservationRoomId) : []); }} />Select all eligible rooms ({eligibleStays.length})</label><div className="grid gap-2 sm:grid-cols-2">{eligibleStays.map(stay => <label key={stay.reservationRoomId} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm text-text ${stayIds.includes(stay.reservationRoomId) ? 'border-primary-400 bg-primary-50' : 'border-border bg-background'}`}><input type="checkbox" checked={stayIds.includes(stay.reservationRoomId)} onChange={e => { setPreview(null); setStayIds(current => e.target.checked ? [...current, stay.reservationRoomId] : current.filter(id => id !== stay.reservationRoomId)); }} /><span>Room {stay.room?.roomNumber || stay.roomNumberSnapshot || 'removed'}<span className="ml-2 text-text-muted">{stay.status === 'CheckedIn' ? 'Checked in' : stay.status === 'CheckedOut' ? 'Checked out' : stay.status}</span></span></label>)}</div><p aria-live="polite" className="text-sm text-text-muted">{stayIds.length} room(s) selected</p></> : <p className="text-sm text-text-muted">No rooms eligible for this action.</p>}</fieldset>}
      {form.action === 'transfer' && <label className="block text-sm text-text">Room to transfer<select required name="stayId" value={form.stayId} onChange={change} className={inputClass}><option value="">Select room stay</option>{eligibleStays.map(stay => <option key={stay.reservationRoomId} value={stay.reservationRoomId}>Room {stay.room?.roomNumber || stay.roomNumberSnapshot || 'removed'}</option>)}</select><span className="mt-1 block text-xs text-text-muted">Transfer one room at a time so each guest has a separate destination.</span></label>}
      {['correct-price', 'cancel-room', 'actual-departure'].includes(form.action) && <label className="block text-sm text-text">Room<select required name="stayId" value={form.stayId} onChange={change} className={inputClass}><option value="">Select room</option>{eligibleStays.map(stay => <option key={stay.reservationRoomId} value={stay.reservationRoomId}>Room {stay.room?.roomNumber || stay.roomNumberSnapshot || 'removed'}{form.action === 'correct-price' ? ` · now GHS ${Number(stay.agreedPricePerNight).toFixed(2)} a night` : ''}</option>)}</select></label>}
      {form.action === 'correct-price' && <label className="block text-sm text-text">New price per night (GHS, whole stay)<input required type="number" min="0.01" step="0.01" inputMode="decimal" name="newPrice" value={form.newPrice} onChange={change} className={inputClass} /></label>}
      {form.action === 'actual-departure' && <label className="block text-sm text-text">When the guest really left (hotel time)<input required type="datetime-local" name="departedAt" value={form.departedAt || ''} onChange={change} className={inputClass} /></label>}
      {form.action === 'change-arrival' && <><label className="block text-sm text-text">New arrival date<input required type="date" min={moveFrom || undefined} name="newCheckInDate" value={form.newCheckInDate} onChange={change} className={inputClass} /></label><label className="block text-sm text-text">Departure<select name="option" value={form.option} onChange={change} className={inputClass}><option value="keepNights">Keep the number of nights (departure moves too)</option><option value="keepDeparture">Keep the departure date (nights change)</option></select></label></>}
      {form.action === 'add-room' && <><div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm text-text">Arrival<input type="date" min={moveFrom || undefined} name="newCheckInDate" value={addFrom || ''} onChange={change} className={inputClass} /></label><label className="block text-sm text-text">Departure<input type="date" name="newCheckOutDate" value={addTo} onChange={change} className={inputClass} /></label></div><label className="block text-sm text-text">Room to add<select required name="targetRoomId" value={form.targetRoomId} onChange={change} className={inputClass}><option value="">Select an available room</option>{addRooms.map(room => <option key={room.roomId} value={room.roomId}>{room.roomNumber} — {room.roomType?.typeName} · GHS {Number(room.roomType?.basePrice || 0).toFixed(2)} a night</option>)}</select></label><label className="block text-sm text-text">Agreed price per night (leave empty for the hotel price)<input type="number" min="0.01" step="0.01" inputMode="decimal" name="newPrice" value={form.newPrice} onChange={change} className={inputClass} /></label></>}
      {form.action === 'correct-date' && <label className="block text-sm text-text">Correct departure date<input required type="date" name="newCheckOutDate" value={form.newCheckOutDate} onChange={change} className={inputClass} /></label>}
      {form.action === 'transfer' && <label className="block text-sm text-text">New room<select required name="targetRoomId" value={form.targetRoomId} onChange={change} className={inputClass}><option value="">Select an available clean room</option>{rooms.filter(room => room.operationalStatus === 'Available' && ['Clean', 'Inspected'].includes(room.housekeepingStatus) && (!freeRoomIds || freeRoomIds.has(room.roomId))).map(room => <option key={room.roomId} value={room.roomId}>{room.roomNumber} — {room.roomType?.typeName} · GHS {Number(room.roomType?.basePrice || 0).toFixed(2)} a night</option>)}</select></label>}
      {form.action === 'transfer' && <label className="block text-sm text-text">Price per night<select name="priceOption" value={form.priceOption || 'keep'} onChange={change} className={inputClass}><option value="keep">Keep the agreed price{moveStay ? ` (GHS ${Number(moveStay.agreedPricePerNight).toFixed(2)})` : ''}</option><option value="new">Use the new room's price from tonight (nights already used keep the old price)</option></select></label>}
      {form.action === 'correct-payment' && <><label className="block text-sm text-text">Original payment<select required name="paymentId" value={form.paymentId} onChange={change} className={inputClass}><option value="">Select completed manual payment</option>{(reservation.payments || []).filter(payment => payment.status === 'Completed' && !payment.verifiedProvider && !payment.gatewayReference?.startsWith('RES-')).map(payment => <option key={payment.paymentId} value={payment.paymentId}>#{payment.paymentId} — {payment.amount} GHS ({payment.paymentMethod})</option>)}</select></label><label className="block text-sm text-text">Correct amount (zero to void)<input required type="number" min="0" step="0.01" name="newAmount" value={form.newAmount} onChange={change} className={inputClass} /></label><label className="block text-sm text-text">Correct method<select name="newMethod" value={form.newMethod} onChange={change} className={inputClass}><option value="">No change</option><option value="Cash">Cash</option><option value="Card">Card</option><option value="MobileMoney">Mobile money</option></select></label><label className="block text-sm text-text">Correct payment date (leave empty for no change)<input type="date" max={defaultToday(reservation.property?.timezone) || undefined} name="newPaymentDate" value={form.newPaymentDate} onChange={change} className={inputClass} /></label><label className="block text-sm text-text">Move to another booking (booking code, optional)<input name="targetConfirmationCode" value={form.targetConfirmationCode} onChange={change} placeholder="RES-…" autoCapitalize="characters" className={inputClass} /></label></>}
      <ReasonSelect key={form.action} action={form.action} context={{ status: reservation.status, arrived: form.action === 'transfer' ? true : moveStay ? moveStay.status !== 'Reserved' : undefined }} value={form.reason} onChange={reason => { setPreview(null); setForm(current => ({ ...current, reason })); }} className={inputClass} disabled={mutation.isPending} />
      {preview && <CorrectionImpact preview={preview} />}
      <div className="flex flex-wrap gap-2"><button disabled={Boolean(preview && !canApply)} className="min-h-11 rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{mutation.isPending ? 'Checking…' : preview ? canApply ? 'Confirm correction' : 'Manager only' : 'Preview correction'}</button>{preview && <button type="button" onClick={() => setPreview(null)} className="min-h-11 rounded-lg border border-border px-4 py-2 text-sm">Back to edit</button>}</div>
      </fieldset>
    </form>}
    {!expired && <CorrectionRequests reservationId={id} onPendingChange={setPendingRequest} />}
    {Number(reservation.refundDue) > 0 && reservation.status !== 'Cancelled' && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">GHS {Number(reservation.refundDue).toFixed(2)} credit requires refund review. No refund has been sent automatically.</p>}
    <details><summary className="cursor-pointer font-semibold text-text">Correction history ({history.length})</summary><div className="mt-3 space-y-3">{history.length === 0 && <p className="text-sm text-text-muted">No recorded corrections yet.</p>}{history.map(item => <details key={item.auditLogId} className="rounded-lg border border-border p-3 text-sm text-text"><summary>{item.action} · {item.user?.fullName || (item.newData?.guestId ? 'Guest' : item.action === 'OnlinePaymentHoldExpired' ? 'System' : 'Former staff')} · {new Date(item.createdAt).toLocaleString()}</summary><p className="mt-2">{item.newData?.reason}</p><p className="mt-2 text-xs">Previous rooms: {(item.oldData?.value?.reservationRooms || []).map(room => room.roomNumberSnapshot || room.roomId).join(', ') || 'See original stay record'}</p><p className="mt-1 text-xs">Updated rooms: {(item.newData?.value?.reservation?.reservationRooms || []).map(room => room.roomNumberSnapshot || room.roomId).join(', ') || 'No room assignment change'}</p>{item.newData?.value?.result?.replacementPaymentId && <p className="mt-1 text-xs">Replacement payment #{item.newData.value.result.replacementPaymentId}</p>}</details>)}</div></details>
  </section>;
}
