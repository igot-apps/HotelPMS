import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { LogIn, Loader2, Undo2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../lib/axios';
import { invalidateCorrections } from '../../lib/correction-actions';
import ReasonSelect from './ReasonSelect';
import RoomOccupantDialog from './RoomOccupantDialog';

const cash = (value) => `GHS ${Number(value || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const label = (date) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const plural = (n) => `${n} night${n === 1 ? '' : 's'}`;
const inputClass = 'mt-1 min-h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2 text-sm text-text';
const TITLES = { keepDeparture: 'Keep the departure date', keepNights: 'Keep the same number of nights' };
const message = (err) => err.response?.data?.message || 'Something went wrong. Nothing was changed. Try again.';

function Line({ name, children, strong }) {
  return <span className="flex justify-between gap-3"><span className="text-text-muted">{name}</span><span className={`text-right ${strong ? 'font-bold text-text' : 'text-text'}`}>{children}</span></span>;
}
function Shell({ icon: Icon, title, subtitle, busy, onClose, children }) {
  return (
    <div className="mobile-dialog-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="early-arrival-title">
      <section className="max-h-[90dvh] w-full min-w-0 max-w-2xl space-y-4 overflow-y-auto rounded-xl border border-border bg-surface p-4 shadow-xl sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="early-arrival-title" className="flex items-center gap-2 text-lg font-bold text-text"><Icon size={20} className="shrink-0 text-primary-600" /> {title}</h2>
            <p className="mt-1 text-sm text-text-muted">{subtitle}</p>
          </div>
          <button type="button" aria-label="Close" disabled={busy} onClick={onClose} className="flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-border text-text disabled:opacity-50"><X size={18} /></button>
        </div>
        {children}
      </section>
    </div>
  );
}

// Early arrival (mode "arrive") and its same-day undo (mode "undo"). The server works out every figure and
// saves the dates and the check-in together; closing at any point before confirming changes nothing.
export default function EarlyArrivalDialog({ room, reservation, mode, onClose }) {
  const client = useQueryClient();
  const url = `/reservations/rooms/${room.reservationRoomId}/early-arrival${mode === 'undo' ? '/undo' : ''}`;
  const [preview, setPreview] = useState(null);
  const [option, setOption] = useState('');
  const [reason, setReason] = useState('');
  const [step, setStep] = useState('choose');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const loadPreview = async () => setPreview((await api.get(url, { skipErrorToast: true })).data.data);
  useEffect(() => {
    let live = true;
    api.get(url, { skipErrorToast: true }).then((res) => { if (live) setPreview(res.data.data); }).catch((err) => { if (live) setError(message(err)); });
    return () => { live = false; };
  }, [url]);

  const finish = (text) => {
    invalidateCorrections(client);
    ['dashboardGlance', 'dashboardActive', 'checkoutAlerts', 'myDay'].forEach((key) => client.invalidateQueries({ queryKey: [key] }));
    toast.success(text);
    onClose();
  };
  const restart = async (err) => {
    setStep('choose');
    setError(message(err));
    try { await loadPreview(); } catch (again) { setPreview(null); setError(message(again)); }
  };
  const chosen = preview?.options?.find((item) => item.option === option);
  const number = room.room?.roomNumber || room.roomNumberSnapshot;
  const validReason = reason.trim().length >= 5;

  const confirmArrival = async (details) => {
    setBusy(true);
    try {
      await api.post(url, { option, reason: reason.trim(), expectedVersion: preview.version, ...details }, { skipErrorToast: true });
      finish(`Room ${number} checked in. Arrival is now ${label(chosen.checkInDate)}.`);
    } catch (err) {
      if (['PREVIEW_STALE', 'ROOM_CONFLICT', 'EARLY_ARRIVAL_BLOCKED'].includes(err.response?.data?.code)) return await restart(err);
      throw err; // the occupant form shows it (unclean room, duplicate occupant, invalid details)
    } finally { setBusy(false); }
  };
  const confirmUndo = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      await api.post(url, { reason: reason.trim(), expectedVersion: preview.version }, { skipErrorToast: true });
      finish(`Early arrival undone. Room ${number} is reserved from ${label(preview.checkInDate)} again.`);
    } catch (err) { await restart(err); } finally { setBusy(false); }
  };

  if (mode === 'arrive' && step === 'checkin' && chosen) {
    return <RoomOccupantDialog room={room} reservation={reservation} mode="checkin" busy={busy} onClose={() => setStep('choose')} onSubmit={confirmArrival}
      submitLabel="Change dates and check in" cancelLabel="Back"
      summary={<div className="space-y-1 rounded-lg border border-border bg-background p-3 text-sm">
        <Line name="New stay" strong>{label(chosen.checkInDate)} → {label(chosen.checkOutDate)} · {plural(chosen.nights)}</Line>
        <Line name="Booking total">{cash(preview.current.totalAmount)} → <strong>{cash(chosen.totalAmount)}</strong></Line>
        <Line name="Already paid">{cash(preview.current.amountPaid)}</Line>
        <Line name="Balance due" strong>{cash(chosen.balanceDue)}</Line>
      </div>} />;
  }

  const footer = 'min-h-11 rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50';
  const problem = error && <p role="alert" className="rounded-lg bg-danger-50 p-3 text-sm text-danger-700">{error}</p>;
  const cancel = <button type="button" disabled={busy} onClick={onClose} className={`${footer} border border-border text-text`}>Cancel</button>;

  if (mode === 'undo') {
    return (
      <Shell icon={Undo2} title={`Undo early arrival · Room ${number}`} subtitle="Puts the original dates and total back. Payments stay as recorded." busy={busy} onClose={onClose}>
        {!preview && !error && <p className="flex items-center gap-2 text-sm text-text-muted"><Loader2 size={16} className="animate-spin" /> Checking…</p>}
        {preview && <>
          <div className="space-y-1 rounded-lg border border-border bg-background p-3 text-sm">
            <Line name="Dates now">{label(preview.currentCheckInDate)} → {label(preview.currentCheckOutDate)}</Line>
            <Line name="Dates after undo" strong>{label(preview.checkInDate)} → {label(preview.checkOutDate)} · {plural(preview.nights)}</Line>
            <Line name="Booking total">{cash(preview.currentTotal)} → <strong>{cash(preview.totalAmount)}</strong></Line>
            <Line name="Already paid">{cash(preview.amountPaid)}</Line>
            <Line name="Balance due" strong>{cash(preview.balanceDue)}</Line>
            {preview.credit > 0 && <Line name="Guest credit" strong>{cash(preview.credit)}</Line>}
          </div>
          {preview.refundableCredit > 0 && <p className="rounded-lg bg-warning-50 p-3 text-sm text-warning-800">{cash(preview.refundableCredit)} stays as guest credit. No money is returned automatically; record it in Refunds if you give it back.{preview.nonRefundableHotel ? ' This hotel is non-refundable, so that refund must be confirmed as an exception.' : ''}</p>}
          {preview.onlineCredit > 0 && <p className="rounded-lg bg-warning-50 p-3 text-sm text-warning-800">{cash(preview.onlineCredit)} was paid online and cannot be refunded here.</p>}
          <p className="text-sm text-text-muted">{preview.checkedIn ? 'The check-in is removed, the room returns to reserved and is marked as needing cleaning.' : 'The room stays reserved.'}</p>
          <ReasonSelect action="undo-early-arrival" value={reason} onChange={setReason} className={inputClass} disabled={busy} />
        </>}
        {problem}
        <div className="flex flex-wrap justify-end gap-2">{cancel}<button type="button" disabled={busy || !preview || !validReason} onClick={confirmUndo} className={`${footer} bg-primary-600 text-white`}>{busy ? 'Undoing…' : 'Undo early arrival'}</button></div>
      </Shell>
    );
  }

  return (
    <Shell icon={LogIn} title={`Guest arrived early · Room ${number}`} subtitle={preview ? `Booked ${label(preview.current.checkInDate)} → ${label(preview.current.checkOutDate)} (${plural(preview.current.nights)}). Today is ${label(preview.today)}.` : 'Working out the choices…'} busy={busy} onClose={onClose}>
      {!preview && !error && <p className="flex items-center gap-2 text-sm text-text-muted"><Loader2 size={16} className="animate-spin" /> Checking room and figures…</p>}
      {preview && <>
        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-text">Choose how to handle it</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {preview.options.map((item) => {
              const selected = option === item.option;
              return (
                <button key={item.option} type="button" disabled={Boolean(item.blocked)} aria-pressed={selected} onClick={() => setOption(item.option)}
                  className={`min-w-0 space-y-1 rounded-lg border p-3 text-left text-sm disabled:cursor-not-allowed disabled:bg-secondary-50 ${selected ? 'border-primary-500 bg-primary-50 ring-1 ring-primary-500' : 'border-border hover:bg-secondary-50'}`}>
                  <span className="block font-bold text-text">{TITLES[item.option]}</span>
                  <Line name="Stay">{label(item.checkInDate)} → {label(item.checkOutDate)}</Line>
                  <Line name="Nights">{plural(item.nights)}{item.addedNights > 0 ? ` (+${item.addedNights})` : ''}</Line>
                  <Line name="Added charge" strong>{cash(item.addedAmount)}</Line>
                  <Line name="Booking total">{cash(item.totalAmount)}</Line>
                  <Line name="Already paid">{cash(preview.current.amountPaid)}</Line>
                  <Line name="Balance due" strong>{cash(item.balanceDue)}</Line>
                  {item.credit > 0 && <Line name="Guest credit">{cash(item.credit)}</Line>}
                  {item.blocked && <span className="block rounded-lg bg-danger-50 p-2 text-danger-700">{item.blocked}</span>}
                </button>
              );
            })}
          </div>
        </fieldset>
        <p className="text-sm text-text-muted">Extra nights use the agreed rate of {cash(preview.current.agreedPricePerNight)} with this booking's tax. No payment is recorded; take any balance from Payments.{preview.roomCount > 1 ? ' Only this room changes; totals are for the whole booking.' : ''}</p>
        <ReasonSelect action="early-arrival" value={reason} onChange={setReason} className={inputClass} disabled={busy} />
      </>}
      {problem}
      <div className="flex flex-wrap justify-end gap-2">{cancel}<button type="button" disabled={busy || !chosen || Boolean(chosen.blocked) || !validReason} onClick={() => { setError(''); setStep('checkin'); }} className={`${footer} bg-primary-600 text-white`}>Continue to check-in</button></div>
    </Shell>
  );
}
