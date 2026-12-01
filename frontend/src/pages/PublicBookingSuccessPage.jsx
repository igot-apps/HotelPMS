import { useState, useEffect, useRef } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, XCircle, Loader2, AlertTriangle, CalendarCheck, Clock } from 'lucide-react';
import BookingSteps from '../components/public/BookingSteps';
import api from '../lib/axios';
import './landing.css';

export default function PublicBookingSuccessPage() {
  const { propertyCode } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const guestIdentity = (() => { try { const guest = JSON.parse(localStorage.getItem('guestInfo') || '{}'); return guest.guestId || guest.platformGuestId || guest.phone || 'guest'; } catch { return 'guest'; } })();
  const recoveryKey = `payment-return:${propertyCode}:${guestIdentity}`;
  const [reference] = useState(() => {
    const returnedReference = searchParams.get('reference') || searchParams.get('trxref');
    if (returnedReference) return returnedReference;
    try { return sessionStorage.getItem(recoveryKey) || ''; } catch { return ''; }
  });
  const checks = useRef(0);
  useEffect(() => {
    if (!reference) return;
    try {
      sessionStorage.setItem(recoveryKey, reference);
      window.history.replaceState(window.history.state, document.title, window.location.pathname);
    } catch { /* Keep the return URL usable when browser storage is disabled. */ }
  }, [reference, recoveryKey]);
  const { data: property } = useQuery({ queryKey: ['publicProperty', propertyCode], queryFn: async () => (await api.get(`/public/${propertyCode}`)).data.data });
  const verification = useQuery({
    queryKey: ['guestPaymentVerification', propertyCode, reference], enabled: Boolean(reference), retry: false,
    queryFn: async () => { checks.current++; return (await api.get(`/public/${propertyCode}/payments/verify/${encodeURIComponent(reference)}`)).data; },
    refetchInterval: query => checks.current < 6 && !['success', 'failed', 'reversed'].includes(query.state.data?.status) ? 5000 : false,
  });
  useEffect(() => {
    if (!reference || verification.error?.response?.status !== 401) return;
    const query = new URLSearchParams({ reference });
    navigate('/public/auth', { replace: true, state: { from: { pathname: `/public/${propertyCode}/booking-success`, search: `?${query}` } } });
  }, [navigate, propertyCode, reference, verification.error]);
  const transactionData = verification.data?.data;
  const verificationStatus = verification.data?.status === 'success' ? 'success' : reference && verification.isPending ? 'loading' : 'unconfirmed';
  const confirmedFailure = ['failed', 'reversed'].includes(verification.data?.status);
  const bookingReleased = ['Cancelled', 'Expired'].includes(transactionData?.bookingStatus);
  const shell = (children, step, failed = false) => (
    <div className="lp is-in min-h-screen px-4 py-8 sm:py-14">
      <div className="mx-auto max-w-lg space-y-5">
        {property?.propertyName && (
          <p className="lp-fade lp-mono text-center text-xs font-semibold uppercase tracking-[0.18em] text-[var(--leaf)]">
            {property.propertyName}{property.city ? ` · ${property.city}` : ''}
          </p>
        )}
        <div className="lp-fade rounded-3xl border border-[#0c2a21]/10 bg-white p-4" style={{ animationDelay: '80ms' }}><BookingSteps current={step} failed={failed} /></div>
        <div className="lp-fade lp-receipt rounded-t-3xl border border-b-0 border-[#0c2a21]/10 p-6 pb-10 text-center sm:p-9 sm:pb-12" style={{ animationDelay: '160ms' }}>{children}</div>
      </div>
    </div>
  );

  if (verificationStatus === 'loading') {
    return shell(
      <div className="py-6">
        <Loader2 className="mx-auto mb-4 animate-spin text-[var(--leaf)]" size={40} />
        <p className="lp-serif text-2xl font-semibold text-[var(--ink)]">Confirming your payment…</p>
        <p className="mt-2 text-sm text-[var(--ink-soft)]">This usually takes a few seconds. Please don't pay again.</p>
      </div>, 1);
  }

  if (verificationStatus === 'success') {
    const review = transactionData?.requiresRefundReview;
    return shell(
      <>
        <div className={`mx-auto mb-4 flex h-16 w-16 items-center justify-center lp-stamp rounded-full border-2 ${review ? 'border-[var(--clay)]/40 bg-[#fbeee6]' : 'border-[var(--leaf)]/30 bg-[#e6f4ee]'}`}>
          {review ? <AlertTriangle size={32} className="text-[var(--clay)]" /> : <CheckCircle2 size={34} className="text-[var(--leaf)]" />}
        </div>
        <h1 className="lp-serif mb-3 text-3xl font-semibold leading-tight text-[var(--ink)] sm:text-4xl">{review ? bookingReleased ? 'Payment received · Booking not confirmed' : 'Payment received · Review needed' : 'You\'re booked!'}</h1>
        <p className="mb-7 text-[var(--ink-soft)]">{review ? bookingReleased ? 'This booking was already released when your payment arrived, so your room is not confirmed. Online payments are non-refundable. Contact the hotel with your booking code.' : 'Your booking is confirmed. An extra payment was received; online payments are non-refundable, so do not pay again and contact the hotel about it.' : `Your stay at ${property?.propertyName || 'the hotel'} is confirmed. Keep your booking code below.`}</p>

        <div className="mb-6 rounded-2xl border-2 border-dashed border-[#0c2a21]/20 bg-[var(--paper)] p-5">
          <p className="lp-mono text-xs font-semibold uppercase tracking-[0.2em] text-[var(--leaf)]">Booking code</p>
          <p className="lp-mono mt-2 text-3xl font-bold uppercase tracking-[0.18em] text-[var(--ink)]">{transactionData?.confirmationCode || '—'}</p>
          <p className="mt-2 text-xs text-[var(--ink-soft)]">{review ? 'Keep this code when contacting the hotel about your payment.' : 'Show this code at check-in.'}</p>
        </div>

        <div className="mb-7 divide-y divide-dashed divide-[#0c2a21]/15 text-left text-sm">
          <div className="flex justify-between gap-3 py-3"><span className="text-[var(--ink-soft)]">Amount paid</span><span className="lp-mono font-bold text-[var(--ink)]">GH₵ {(transactionData?.amount / 100).toFixed(2)}</span></div>
          <div className="flex justify-between gap-3 py-3"><span className="text-[var(--ink-soft)]">Payment method</span><span className="font-semibold text-[var(--ink)]">{transactionData?.channel === 'mobile_money' ? 'Mobile Money' : transactionData?.channel === 'card' ? 'Card' : transactionData?.channel || 'Online payment'}</span></div>
        </div>

        <button onClick={() => navigate('/public/reservations')} className="flex w-full items-center justify-center gap-2 rounded-full bg-[var(--ink)] py-3.5 font-semibold text-white transition hover:bg-[var(--leaf)]">
          <CalendarCheck size={18} /> View my reservations
        </button>
      </>, 3);
  }

  // Not confirmed / failed state
  return shell(
    <>
      <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center lp-stamp rounded-full border-2 border-[var(--clay)]/40 bg-[#fbeee6]">
        <XCircle size={34} className="text-[var(--clay)]" />
      </div>
      <h1 className="lp-serif mb-3 text-3xl font-semibold leading-tight text-[var(--ink)] sm:text-4xl">{confirmedFailure ? 'Payment not completed' : 'Payment status not confirmed'}</h1>
      <p className="mb-6 text-[var(--ink-soft)]">
        We have not confirmed a successful payment yet. If your bank or Mobile Money account was charged, do not pay again. Check the status or contact the hotel.
      </p>

      <div className="mb-7 space-y-2 rounded-2xl bg-[var(--paper)] p-4 text-left text-sm text-[var(--ink)]">
        <p className="flex items-start gap-2 font-semibold"><Clock size={16} className="mt-0.5 shrink-0" /> Your room is held for 10 minutes from when you booked.</p>
        <p className="pl-6">To try again, open <strong>My Bookings</strong> and tap <strong>Pay</strong> on this booking. If the time has run out, choose a room again.</p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <button onClick={() => verification.refetch()} disabled={!reference || verification.isFetching} className="flex-1 rounded-full border border-[#0c2a21]/20 py-3.5 font-semibold text-[var(--ink)] transition hover:border-[var(--ink)] disabled:opacity-50">
          {verification.isFetching ? 'Checking…' : 'Check payment status'}
        </button>
        <button onClick={() => navigate('/public/reservations')} className="flex-1 rounded-full bg-[var(--ink)] py-3.5 font-semibold text-white transition hover:bg-[var(--leaf)]">
          My Reservations · Pay
        </button>
      </div>
    </>, 1, true);
}
