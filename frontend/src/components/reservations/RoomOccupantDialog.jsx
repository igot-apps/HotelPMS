import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

const localPhone = value => {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.startsWith('233') && digits.length === 12 ? `0${digits.slice(3)}` : digits;
};
const sameName = (a, b) => String(a || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en') === String(b || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');
const SAME_REASONS = ["Children's room", 'Extra room (luggage or staff)', 'Other'];
const inputClass = 'mt-1 min-h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2 text-sm text-text';
export default function RoomOccupantDialog({ room, reservation, mode, onSubmit, onClose, busy, summary = null, submitLabel = 'Check in room', cancelLabel = 'Cancel' }) {
  const [name, setName] = useState(room.occupantName || '');
  const [phone, setPhone] = useState(localPhone(room.occupantPhone));
  const [useBookingGuest, setUseBookingGuest] = useState(false);
  const [warning, setWarning] = useState(null);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [serverUnclean, setServerUnclean] = useState(null);
  const [uncleanConfirmed, setUncleanConfirmed] = useState(false);
  const [sameChoice, setSameChoice] = useState('');
  const [sameOther, setSameOther] = useState('');
  const [serverSame, setServerSame] = useState(null);
  const panel = useRef(null);
  const nameInput = useRef(null);
  const warningPanel = useRef(null);
  const flight = useRef(false);
  const dismiss = useRef(null);
  dismiss.current = () => { if (!busy && !flight.current) onClose(); };
  useEffect(() => { if (warning) warningPanel.current?.focus(); }, [warning]);
  useEffect(() => {
    const previous = document.activeElement;
    nameInput.current?.focus();
    const onKey = event => {
      if (event.key === 'Escape') { event.preventDefault(); dismiss.current?.(); }
      if (event.key !== 'Tab') return;
      const items = [...(panel.current?.querySelectorAll('input:not(:disabled), button:not(:disabled)') || [])];
      if (!items.length) return;
      if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items.at(-1)?.focus(); }
      else if (!event.shiftKey && document.activeElement === items.at(-1)) { event.preventDefault(); items[0]?.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); previous?.focus?.(); };
  }, []);
  const guestName = reservation.guestNameSnapshot || reservation.platformGuest?.fullName || reservation.propertyGuest?.fullName || '';
  const guestPhone = reservation.guestPhoneSnapshot || reservation.platformGuest?.phone || reservation.propertyGuest?.phone || '';
  // Other rooms of this booking and who is in them: one person normally occupies one room.
  const otherRooms = (reservation.reservationRooms || []).filter(other => other.reservationRoomId !== room.reservationRoomId && !other.removedAt && ['Reserved', 'CheckedIn'].includes(other.status) && other.occupantName);
  const roomLabel = other => other.room?.roomNumber || other.roomNumberSnapshot || 'Removed';
  const guestRoom = guestName ? otherRooms.find(other => sameName(other.occupantName, guestName)) : null;
  const sameRooms = name.trim() ? otherRooms.filter(other => sameName(other.occupantName, name)).map(roomLabel) : [];
  const sameAs = sameRooms.length ? sameRooms : (serverSame && sameName(serverSame.name, name) ? serverSame.rooms : []);
  const sameReason = sameChoice === 'Other' ? sameOther.trim() : sameChoice;
  const sameOk = !sameAs.length || sameReason.length >= 3;
  const housekeeping = room.room?.housekeepingStatus;
  const uncleanStatus = mode !== 'checkin' ? null : serverUnclean || (housekeeping && !['Clean', 'Inspected'].includes(housekeeping) ? housekeeping : null);
  const resetWarning = () => { setWarning(null); setConfirmed(false); setError(''); };
  const submit = async event => {
    event.preventDefault();
    if (busy || flight.current || (warning && !confirmed) || (uncleanStatus && !uncleanConfirmed) || !sameOk) return;
    flight.current = true; setError('');
    try { await onSubmit({ occupantName: name.trim(), occupantPhone: phone.trim(), ...(warning && confirmed ? { duplicateOccupantConfirmation: warning.confirmation } : {}), ...(uncleanStatus && uncleanConfirmed ? { uncleanRoomConfirmed: true } : {}), ...(sameAs.length ? { sameOccupantReason: sameReason } : {}) }); }
    catch (err) {
      const response = err.response?.data;
      if (response?.code === 'OCCUPANT_IN_OTHER_ROOM') { setServerSame(response.details); }
      else if (response?.code === 'OCCUPANT_ALREADY_CHECKED_IN') { setWarning(response.details); setConfirmed(false); }
      else if (response?.code === 'ROOM_NOT_CLEAN') { setServerUnclean(response.details?.housekeepingStatus || 'Dirty'); setUncleanConfirmed(false); }
      else setError(response?.message || 'Could not save occupant details. Your entries are still here; try again.');
    } finally { flight.current = false; }
  };
  const number = room.room?.roomNumber || room.roomNumberSnapshot || 'Removed';
  return <div className="mobile-dialog-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="room-occupant-title" aria-describedby="room-occupant-description">
    <section ref={panel} className="max-h-[90dvh] w-full min-w-0 max-w-lg space-y-4 overflow-y-auto rounded-xl border border-border bg-surface p-4 shadow-xl sm:p-6">
      <div className="flex items-start justify-between gap-3"><h2 id="room-occupant-title" className="text-lg font-bold text-text">{mode === 'checkin' ? 'Check in' : 'Edit occupant'} · Room {number}</h2><button type="button" aria-label="Close occupant form" disabled={busy} onClick={() => dismiss.current()} className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border text-text"><X size={18} /></button></div>
      <p id="room-occupant-description" className="text-sm text-text-muted">Booking <strong className="text-text">{reservation.confirmationCode || `#${String(reservation.reservationId || '').slice(0, 8)}`}</strong> · enter the main guest staying in this room. Only this room is changed.</p>
      <div className="rounded-lg border border-border bg-background p-3 text-sm"><p className="text-text-muted">Booking contact</p><p className="break-words font-semibold text-text">{guestName || 'Not provided'}</p></div>
      {summary}
      <form onSubmit={submit} className="space-y-4">
        {guestName && !guestRoom && <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-border p-3 text-sm text-text"><input type="checkbox" checked={useBookingGuest} disabled={busy} onChange={e => { resetWarning(); setUseBookingGuest(e.target.checked); setName(e.target.checked ? guestName : ''); setPhone(e.target.checked ? localPhone(guestPhone) : ''); }} />Booking guest is staying in this room</label>}
        {guestRoom && <div className="space-y-2 rounded-lg border border-border bg-secondary-50 p-3 text-sm text-text">
          <p><strong>{guestName}</strong> is already staying in Room {roomLabel(guestRoom)}. Enter the guest staying in this room.</p>
          {!sameName(name, guestName) && <button type="button" disabled={busy} onClick={() => { resetWarning(); setName(guestName); setPhone(localPhone(guestPhone)); }} className="min-h-10 text-left text-sm font-semibold text-primary-700 underline-offset-2 hover:underline">Same person also uses this room (e.g. children's room)</button>}
        </div>}
        <label className="block text-sm font-semibold text-text" htmlFor="room-occupant-name">Occupant full name<input ref={nameInput} id="room-occupant-name" required maxLength={200} autoComplete="off" value={name} disabled={busy} onChange={e => { setName(e.target.value); setUseBookingGuest(false); resetWarning(); }} className={inputClass} /></label>
        <label className="block text-sm font-semibold text-text" htmlFor="room-occupant-phone">Occupant phone (optional)<input id="room-occupant-phone" type="tel" inputMode="numeric" pattern="[0-9]{10}" maxLength={10} autoComplete="off" value={phone} disabled={busy} onChange={e => { setPhone(e.target.value.replace(/\D/g, '').slice(0, 10)); setUseBookingGuest(false); resetWarning(); }} className={inputClass} /></label>
        {phone && !/^\d{10}$/.test(phone) && <p className="text-sm text-danger-700">Enter exactly 10 digits.</p>}
        {sameAs.length > 0 && <fieldset role="alert" className="space-y-2 rounded-lg border border-warning-200 bg-warning-50 p-3 text-sm text-warning-800">
          <legend className="sr-only">Same occupant reason</legend>
          <p className="font-semibold">{name.trim()} is already the occupant of Room {sameAs.join(', Room ')} in this booking.</p>
          <p>Enter the guest staying in this room, or say why the same person has this room too:</p>
          <div className="flex flex-wrap gap-2">
            {SAME_REASONS.map(option => <button key={option} type="button" role="radio" aria-checked={sameChoice === option} disabled={busy} onClick={() => setSameChoice(option)} className={`min-h-10 rounded-lg border px-3 text-sm font-semibold ${sameChoice === option ? 'border-primary-600 bg-primary-50 text-primary-900' : 'border-border bg-surface text-text hover:bg-secondary-50'}`}>{option}</button>)}
          </div>
          {sameChoice === 'Other' && <input aria-label="Reason" maxLength={200} value={sameOther} disabled={busy} onChange={e => setSameOther(e.target.value)} placeholder="Why is the same person in this room?" className={inputClass} />}
        </fieldset>}
        {warning && <div ref={warningPanel} tabIndex={-1} role="alert" className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><p className="font-semibold">This occupant is already checked in elsewhere.</p><ul className="list-inside list-disc break-words">{warning.conflicts.map((conflict, index) => <li key={index}>Room {conflict.roomNumber} · {conflict.confirmationCode}</li>)}</ul><p>Check the name and phone. If this is intentional, confirm below.</p><label className="flex min-h-11 cursor-pointer items-center gap-3"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)} />I confirm these occupant details are correct for this room.</label></div>}
        {uncleanStatus && <div role="alert" className="flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><AlertTriangle size={18} className="mt-0.5 shrink-0" /><div><p className="font-semibold">Room {number} {uncleanStatus === 'Dirty' ? 'needs cleaning' : 'is not ready yet'}</p><p className="mt-1">Only continue after checking that the room is actually ready. Your name will be recorded as the person who marked it clean.</p><label className="mt-2 flex min-h-11 cursor-pointer items-center gap-3 font-medium"><input type="checkbox" checked={uncleanConfirmed} disabled={busy} onChange={e => setUncleanConfirmed(e.target.checked)} />I checked the room; mark it clean and check in</label></div></div>}
        {error && <p role="alert" className="rounded-lg bg-danger-50 p-3 text-sm text-danger-700">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2"><button type="button" disabled={busy} onClick={() => dismiss.current()} className="min-h-11 rounded-lg border border-border px-4 py-2 text-sm text-text">{cancelLabel}</button><button disabled={busy || !name.trim() || (phone && !/^\d{10}$/.test(phone)) || (warning && !confirmed) || (uncleanStatus && !uncleanConfirmed) || !sameOk} className="min-h-11 rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Saving…' : mode === 'checkin' ? warning ? 'Confirm occupant and check in' : submitLabel : warning ? 'Confirm and save occupant' : 'Save occupant'}</button></div>
      </form>
    </section>
  </div>;
}
