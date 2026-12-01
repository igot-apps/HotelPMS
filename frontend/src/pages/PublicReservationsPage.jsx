import { useState, useEffect, useRef } from 'react';
import { serverNow } from '../lib/serverClock';
import { useNavigate, Link, useLocation, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../lib/axios';
import toast from 'react-hot-toast';
import PublicNavbar from '../components/public/PublicNavbar';
import ReasonSelect from '../components/reservations/ReasonSelect';
import BackButton from '../components/ui/BackButton';
import { currentHotelHostname, useHotelWebsite } from '../lib/hotelWebsite';
import MomoPaymentPanel from '../components/public/MomoPaymentPanel';
import './landing.css';
import {
  Calendar, MapPin, Search, Clock,
  CheckCircle2, XCircle, CreditCard, ChevronLeft, ChevronRight,
  BedDouble
} from 'lucide-react';

//  REUSABLE PAGINATION COMPONENT
const Pagination = ({ currentPage, totalPages, onPageChange }) => {
  if (totalPages <= 1) return null;
  const getPageNumbers = () => {
    const pages = [];
    const maxVisible = 5;
    if (totalPages <= maxVisible) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (currentPage > 3) pages.push('...');
      const start = Math.max(2, currentPage - 1);
      const end = Math.min(totalPages - 1, currentPage + 1);
      for (let i = start; i <= end; i++) pages.push(i);
      if (currentPage < totalPages - 2) pages.push('...');
      pages.push(totalPages);
    }
    return pages;
  };
  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mt-12 pt-8 border-t border-[#0c2a21]/15">
      <p className="text-sm text-text-muted">
        Page <span className="font-bold text-text">{currentPage}</span> of{' '}
        <span className="font-bold text-text">{totalPages}</span>
      </p>
      <div className="flex flex-wrap justify-center items-center gap-1.5">
        <button
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage === 1}
          className="flex min-h-10 items-center gap-1 rounded-full border border-[#0c2a21]/15 bg-white px-4 py-2 text-sm font-semibold transition hover:bg-[var(--paper)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft size={16} />
          <span className="hidden sm:inline">Previous</span>
        </button>
        <div className="flex flex-wrap justify-center items-center gap-1">
          {getPageNumbers().map((page, idx) => {
            if (page === '...') {
              return <span key={`ellipsis-${idx}`} className="px-2 py-2 text-text-muted text-sm">...</span>;
            }
            const isActive = page === currentPage;
            return (
              <button
                key={page}
                onClick={() => onPageChange(page)}
                className={`min-w-[40px] h-10 px-3 text-sm font-semibold rounded-full transition ${isActive ? 'bg-[var(--ink)] text-white' : 'border border-[#0c2a21]/15 bg-white text-[var(--ink)] hover:bg-[var(--paper)]'}`}
              >
                {page}
              </button>
            );
          })}
        </div>
        <button
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage === totalPages}
          className="flex min-h-10 items-center gap-1 rounded-full border border-[#0c2a21]/15 bg-white px-4 py-2 text-sm font-semibold transition hover:bg-[var(--paper)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <span className="hidden sm:inline">Next</span>
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
};

export default function PublicReservationsPage() {
  const hotelWebsite = useHotelWebsite();
  const client = useQueryClient();
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [paymentFeedback, setPaymentFeedback] = useState({});
  const statusMutation = useMutation({
    mutationFn: async reservation => (await api.get(`/public/${reservation.property.propertyCode}/reservations/${reservation.reservationId}/payment-status`, { skipErrorToast: true })).data.data,
    onSuccess: (result, reservation) => {
      client.invalidateQueries({ queryKey: ['guestReservations'] });
      // Every check gets a visible answer, even when the status has not changed since the last one.
      const nextStep = result.status === 'otp_required' ? ' No payment has been received yet. Tap Pay Balance to enter the SMS code or start the payment again.' : '';
      setPaymentFeedback(current => ({ ...current, [reservation.reservationId]: { status: result.status, message: `${result.message || 'No successful payment confirmed yet.'}${nextStep}`, checkedAt: new Date() } }));
      const id = `guest-payment-${reservation.reservationId}`;
      if (result.status === 'paid') toast.success('Payment received.', { id });
      else toast(result.status === 'otp_required' || result.status === 'unpaid' ? 'Checked: no payment received yet.' : 'Checked: payment not confirmed yet.', { id, icon: 'ℹ️' });
    },
    onError: (_, reservation) => setPaymentFeedback(current => ({ ...current, [reservation.reservationId]: { status: 'unknown', message: 'Could not confirm payment status. If you were charged, do not pay again; check again or contact the hotel.' } })),
  });
  const cancelMutation = useMutation({
    mutationFn: async () => (await api.post(`/public/reservations/${cancelTarget.reservationId}/cancel`, { reason: cancelReason })).data.data,
    onSuccess: result => {
      setCancelTarget(null); setCancelReason('');
      client.invalidateQueries({ queryKey: ['guestReservations'] });
      toast.success(result.refundDue > 0 ? 'Reservation cancelled. Your payment is awaiting hotel refund review.' : 'Reservation cancelled. Your room hold has been released.');
    },
    onError: error => { toast.error(error.response?.data?.message || 'Could not cancel the reservation. Please try again.'); client.invalidateQueries({ queryKey: ['guestReservations'] }); },
  });
  const clockNow = () => serverNow()?.getTime() ?? Date.now(); // countdown only; the server enforces the hold
  const [holdNow, setHoldNow] = useState(clockNow);
  useEffect(() => { const timer = setInterval(() => setHoldNow(clockNow()), 15000); return () => clearInterval(timer); }, []);
  const navigate = useNavigate();
  const location = useLocation();
  const [token, setToken] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 5;
  // ?booking=<id> opens one booking (e.g. from the hotel assistant); &pay=1 also opens its payment.
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedBooking = searchParams.get('booking') || '';
  const focusId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestedBooking) ? requestedBooking : null;
  const showAllBookings = () => { setSearchParams({}, { replace: true }); setCurrentPage(1); };

  useEffect(() => {
    const guestToken = localStorage.getItem('guestToken');
    if (!guestToken) {
      navigate('/');
    } else {
      setToken(guestToken);
    }
  }, [navigate]);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['guestReservations', currentPage, hotelWebsite?.propertyCode, focusId],
    queryFn: async () => {
      const res = await api.get('/public/reservations', {
        headers: { Authorization: `Bearer ${token}` },
        params: focusId ? { reservationId: focusId, siteHostname: currentHotelHostname() } : { page: currentPage, limit: ITEMS_PER_PAGE, siteHostname: currentHotelHostname() }
      });
      return {
        reservations: res.data.data,
        pagination: res.data.pagination
      };
    },
    enabled: !!token,
    refetchInterval: 30000,
    retry: false,
  });

  useEffect(() => {
    if (error?.response?.status !== 401) return;

    // The API interceptor clears an expired guest session. Return the guest to sign-in
    // instead of leaving them on a broken reservations screen.
    toast.error('Your guest session expired. Please sign in again.', { id: 'guest-session-expired' });
    navigate('/public/auth', {
      replace: true,
      state: { from: `${location.pathname}${location.search}` },
    });
  }, [error, location.pathname, location.search, navigate]);

  // 🌟 FIX: Sort reservations so the newest (unpaid) ones appear at the top
  const reservations = (data?.reservations || []).sort((a, b) => {
    // Sort by creation date descending (newest first).
    // Fallback to checkInDate just in case createdAt is missing.
    const dateA = new Date(a.createdAt || a.checkInDate);
    const dateB = new Date(b.createdAt || b.checkInDate);
    return dateB - dateA;
  });
  const pagination = data?.pagination || { total: 0, totalPages: 1, page: 1 };
  const totalPages = pagination.totalPages;

  const handlePageChange = (page) => {
    if (page >= 1 && page <= totalPages && page !== currentPage) {
      setCurrentPage(page);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Mobile money payment (Moolre) for one reservation at a time.
  const [payingId, setPayingId] = useState(null);
  const startPayment = (reservation) => {
    if (['Cancelled', 'Expired'].includes(reservation.status)) {
      toast.error('This reservation has been cancelled. Payment is not allowed.');
      return;
    }
    setPaymentFeedback(current => ({ ...current, [reservation.reservationId]: undefined }));
    setPayingId(reservation.reservationId);
  };
  const paymentDone = (reservation, reference) => {
    setPayingId(null);
    client.invalidateQueries({ queryKey: ['guestReservations'] });
    navigate(`/public/${reservation.property.propertyCode}/booking-success${reference ? `?reference=${encodeURIComponent(reference)}` : ''}`);
  };
  const paymentReleased = (reservation, message) => {
    setPayingId(null);
    client.invalidateQueries({ queryKey: ['guestReservations'] });
    setPaymentFeedback(current => ({ ...current, [reservation.reservationId]: { status: 'released', message: message || 'This booking has been released.' } }));
  };

  // Opened with &pay=1: start this booking's payment once, if it can still be paid.
  const autoPayDone = useRef(false);
  useEffect(() => {
    if (autoPayDone.current || !focusId || searchParams.get('pay') !== '1' || !data) return;
    autoPayDone.current = true;
    const target = data.reservations?.find(item => item.reservationId === focusId);
    if (!target || !['Pending', 'Confirmed'].includes(target.status) || Number(target.amountPaid) >= Number(target.totalAmount)) return;
    if (target.source === 'Website' && !target.staffId && Number(target.amountPaid) === 0 && new Date(target.createdAt).getTime() + 10 * 60000 <= clockNow()) return;
    startPayment(target);
  }, [data, focusId]); // eslint-disable-line react-hooks/exhaustive-deps

  // 🌟 FIXED LOGIC: Check actual DB status FIRST, then check payment status
  const getStatusBadge = (status, isFullyPaid) => {
    if (status === 'Expired') return <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary-50 px-2.5 py-1 text-xs font-semibold text-text-muted"><Clock size={12} /> Payment hold expired</span>;
    // 1. If the receptionist actually cancelled it, show Cancelled (Red)
    if (status === 'Cancelled') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-danger-50 text-danger-700 border border-danger-100">
          <XCircle size={12} /> Cancelled
        </span>
      );
    }
    // 2. If it's NOT cancelled, but they haven't paid, show Awaiting Payment (Yellow)
    if (!isFullyPaid) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-warning-50 text-warning-700 border border-warning-100">
          <Clock size={12} /> Awaiting Payment
        </span>
      );
    }

    // 3. If fully paid, show normal statuses
    switch (status) {
      case 'Confirmed':
        return <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-primary-50 text-primary-700 border border-primary-100"><CheckCircle2 size={12} /> Confirmed</span>;
      case 'CheckedIn':
      case 'InHouse':
        return <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-success-50 text-success-700 border border-success-100"><Clock size={12} /> Checked In</span>;
      case 'CheckedOut':
      case 'Completed':
        return <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-secondary-50 text-secondary-700 border border-secondary-100"><CheckCircle2 size={12} /> Completed</span>;
      default:
        return <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-secondary-50 text-secondary-700 border border-secondary-100">{status}</span>;
    }
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  if (isLoading) {
    return (
      <div className="lp min-h-screen">
        <PublicNavbar />
        <div className="w-full max-w-[900px] mx-auto px-4 py-12 space-y-6 animate-pulse">
          <div className="h-8 w-48 bg-secondary-100 rounded-lg" />
          <div className="h-4 w-64 bg-secondary-100 rounded-lg" />
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-48 rounded-3xl bg-white/70" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="lp min-h-screen">
      <PublicNavbar />
      <div className="w-full max-w-[900px] mx-auto px-4 py-10 sm:py-14">
        {!hotelWebsite && <BackButton fallback="/" label="Back" className="mb-6" />}
        <div className="lp-fade mb-10">
          <p className="lp-mono text-xs font-semibold uppercase text-[var(--leaf)]">Your stays</p>
          <h1 className="lp-serif mt-2 text-4xl font-semibold sm:text-5xl">My Bookings</h1>
          <p className="mt-2 text-[var(--ink-soft)]">View and manage your upcoming and past stays.</p>
        </div>

        {isError && (
          <div className="rounded-3xl border border-[#0c2a21]/10 bg-white py-16 text-center">
            <XCircle size={44} className="mx-auto mb-4 text-danger-500" />
            <h3 className="lp-serif mb-4 text-2xl font-semibold">Failed to load bookings</h3>
            <button onClick={() => window.location.reload()} className="min-h-11 rounded-full bg-[var(--ink)] px-6 font-semibold text-white transition hover:bg-[var(--leaf)]">Retry</button>
          </div>
        )}

        {focusId && !isError && <div className="mb-5 flex flex-col gap-3 rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900 sm:flex-row sm:items-center sm:justify-between">
          <p>{reservations.length ? 'Showing the booking you selected.' : 'We could not find this booking in your account.'}</p>
          <button type="button" onClick={showAllBookings} className="min-h-11 rounded-full border border-emerald-200 bg-white px-5 font-semibold text-emerald-900">Show all bookings</button>
        </div>}

        {!isError && !focusId && reservations.length === 0 && (
          <div className="lp-fade rounded-3xl border border-dashed border-[#0c2a21]/25 bg-white/60 px-6 py-16 text-center">
            <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-[var(--ink)] text-[var(--mint)]">
              <Search size={28} />
            </div>
            <h3 className="lp-serif mb-2 text-3xl font-semibold">No bookings yet</h3>
            <p className="mb-6 text-[var(--ink-soft)]">When you book a stay, it will appear here.</p>
            <Link to="/" className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[var(--ink)] px-6 py-3 font-semibold text-white transition hover:bg-[var(--leaf)]">
              <Calendar size={18} /> Return to HideOut24
            </Link>
          </div>
        )}

        {!isError && reservations.length > 0 && (
          <>
            <div className="space-y-4">
              {reservations.map((res, index) => {
                const feedback = paymentFeedback[res.reservationId];
                const roomCount = res.reservationRooms?.length || 1;
                const roomTypeName = res.reservationRooms?.[0]?.roomType?.typeName || res.reservationRooms?.[0]?.roomTypeNameSnapshot || 'Standard Room';
                const displayRoomText = roomCount > 1 ? `${roomCount}x ${roomTypeName}` : roomTypeName;

                //  CALCULATE BALANCE LOCALLY
                const totalAmount = Number(res.totalAmount || 0);
                const amountPaid = Number(res.amountPaid || 0);
                const balanceDue = Math.max(0, totalAmount - amountPaid);
                const isFullyPaid = balanceDue < 0.01;
                const holdEnds = res.source === 'Website' && !res.staffId && amountPaid === 0 && ['Pending', 'Confirmed'].includes(res.status) ? new Date(res.createdAt).getTime() + 10 * 60000 : null;
                const expired = res.status === 'Expired' || (holdEnds !== null && holdEnds <= holdNow);
                const released = expired || res.status === 'Cancelled';
                const returnedTotal = (res.refunds || []).reduce((sum, refund) => sum + Number(refund.amount), 0);
                const simulatedReturned = (res.refunds || []).filter(refund => refund.isSimulated).reduce((sum, refund) => sum + Number(refund.amount), 0);
                const actualReturned = returnedTotal - simulatedReturned;
                const refundApproved = res.correctionRequests?.some(request => request.status === 'Approved');

                return (
                  <div key={res.reservationId} style={{ animationDelay: `${index * 90}ms` }} className={`group lp-fade rounded-3xl border bg-white p-5 transition-all duration-300 hover:shadow-[0_24px_50px_-30px_rgba(12,42,33,.45)] sm:p-7 ${res.reservationId === focusId ? 'border-emerald-600 ring-2 ring-emerald-200' : 'border-[#0c2a21]/10'}`}>
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 mb-4">
                      <div className="flex-1">
                        <div className="flex items-center gap-3 mb-2 flex-wrap">
                          <h3 className="lp-serif text-2xl font-semibold transition-colors group-hover:text-[var(--leaf)]">
                            {res.property?.propertyCode ? (
                              <Link
                                to={`/public/${res.property.propertyCode}`}
                                className="rounded-sm hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary-600"
                              >
                                {res.property.propertyName}
                              </Link>
                            ) : res.property?.propertyName}
                          </h3>
                          {/* 🌟 Pass isFullyPaid to badge */}
                          {expired && amountPaid > 0 ? <span className="rounded-full border border-warning-200 bg-warning-50 px-2.5 py-1 text-xs font-semibold text-warning-700">Payment received · Booking not confirmed</span> : getStatusBadge(expired ? 'Expired' : res.status, isFullyPaid)}
                        </div>
                        <p className="text-sm text-text-muted flex items-center gap-1.5 mb-3">
                          <MapPin size={14} className="flex-shrink-0" /> {res.property?.city}, {res.property?.country || 'Ghana'}
                        </p>
                        <div className="flex flex-wrap gap-4 text-sm">
                          <div className="flex items-center gap-2 text-text-muted">
                            <Calendar size={14} className="text-primary-600" />
                            <span className="font-medium text-text">{formatDate(res.checkInDate)} – {formatDate(res.checkOutDate)}</span>
                          </div>
                          <div className="flex items-center gap-2 text-text-muted">
                            <BedDouble size={14} className="text-primary-600" />
                            <span className="font-medium text-text">{displayRoomText}</span>
                          </div>
                        </div>
                      </div>
                      <div className="text-right md:text-right flex-shrink-0">
                        <p className="lp-mono mb-1 text-[10px] font-semibold uppercase text-[var(--ink-soft)]">Confirmation Code</p>
                        <p className="lp-mono inline-block rounded-lg border border-dashed border-[#0c2a21]/30 bg-[var(--paper)]/60 px-3 py-1.5 text-sm font-bold text-[var(--ink)]">
                          {res.confirmationCode}
                        </p>
                      </div>
                    </div>

                    {holdEnds !== null && !expired && (
                      <div role="status" className="mb-4 flex items-start gap-3 rounded-xl border border-warning-200 bg-warning-50 p-3 text-sm text-warning-800">
                        <Clock size={18} className="mt-0.5 shrink-0" />
                        <div>
                          <p className="font-semibold">Room held for {Math.max(1, Math.ceil((holdEnds - holdNow) / 60000))} more minute{Math.ceil((holdEnds - holdNow) / 60000) === 1 ? '' : 's'}</p>
                          <p className="mt-0.5">Payment not finished? Tap <strong>Pay</strong> below to complete it before the hold ends. If you were already charged, tap <strong>Check payment status</strong> instead of paying again.</p>
                        </div>
                      </div>
                    )}
                    {feedback && !released && !isFullyPaid && <p role="status" className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{feedback.checkedAt && <strong className="block">Checked at {feedback.checkedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</strong>}{feedback.message}</p>}
                    {expired && <p className="mb-3 text-sm text-text-muted">The room hold has been released. {returnedTotal > 0 ? 'Refund details are shown below.' : amountPaid > 0 ? 'Your late payment was recorded; contact the hotel for refund review.' : 'No payment was recorded for this booking.'}</p>}
                    {!released && Number(res.refundDue) > 0 && <p className="mb-3 text-sm text-warning-700">Credit awaiting hotel refund review: GH₵ {Number(res.refundDue).toFixed(2)}. No further payment is needed if your balance is zero.</p>}
                    {refundApproved && <p className="mb-3 text-sm text-warning-700">Refund approved — awaiting money return from the hotel.</p>}
                    {actualReturned > 0 && <p className="mb-3 text-sm text-success-700">Refund returned: GH₵ {actualReturned.toFixed(2)}.</p>}{simulatedReturned > 0 && <p className="mb-3 rounded-lg bg-primary-50 p-3 text-sm text-primary-800">Sent (simulation): GH₵ {simulatedReturned.toFixed(2)}. No real money was transferred.{Number(res.refundDue) > 0 ? ` Test refund remaining: GH₵ ${Number(res.refundDue).toFixed(2)}.` : ' Test refund completed.'}</p>}
                    <div className="flex flex-col gap-4 border-t border-dashed border-[#0c2a21]/20 pt-5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-2">
                        <CreditCard size={16} className="text-text-muted" />
                        <div className="text-sm">
                          <span className="font-bold text-text">GH₵ {amountPaid.toFixed(2)}</span>
                          <span className="text-text-muted">{returnedTotal > 0 ? simulatedReturned > 0 ? ' net paid (test balance)' : ' net paid after refunds' : ' paid'}</span>
                          {!isFullyPaid && !released && (
                            <span className="text-xs font-bold text-danger-600 bg-danger-50 px-2 py-0.5 rounded ml-2 border border-danger-100">
                              Balance: GH₵ {balanceDue.toFixed(2)}
                            </span>
                          )}
                          {(isFullyPaid || released) && amountPaid > 0 && (
                            <span className={`text-xs font-bold px-2 py-0.5 rounded ml-2 border inline-flex items-center gap-1 ${
                              released
                                ? 'text-warning-700 bg-warning-50 border-warning-200'
                                : 'text-success-600 bg-success-50 border-success-100'
                            }`}>
                              {released ? 'Refund review required' : 'Fully Paid'}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* 🌟 FIXED ACTION BUTTONS: Blocks payment if receptionist cancelled it */}
                      <div className="w-full sm:w-auto flex flex-col gap-2 sm:items-end">
                        {expired ? (
                          <Link to={`/public/${res.property.propertyCode}`} className="block w-full rounded-full border border-[#0c2a21]/20 px-5 py-2.5 text-center text-sm font-semibold text-[var(--leaf)]">Hold expired · Choose a room again</Link>
                        ) : res.status === 'Cancelled' ? (
                          <span className="block w-full text-center text-sm font-semibold text-danger-600 bg-danger-50 px-4 py-2.5 rounded-lg border border-danger-200">
                            <XCircle size={14} className="inline mr-1" /> Reservation Cancelled
                          </span>
                        ) : !isFullyPaid ? (
                          payingId === res.reservationId ? null : <button
                            onClick={() => startPayment(res)}
                            disabled={statusMutation.isPending || feedback?.status === 'unknown'}
                            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--ink)] px-6 py-2.5 text-sm font-bold text-white transition hover:bg-[var(--leaf)] disabled:opacity-50 sm:w-auto"
                          >
                            <CreditCard size={18} />
                            {feedback?.status === 'unknown' ? 'Check payment status before retrying' : `Pay Balance (GH₵ ${balanceDue.toFixed(2)})`}
                          </button>
                        ) : (
                          <span className="block w-full text-center text-sm font-semibold text-success-600 bg-success-50 px-4 py-2.5 rounded-lg border border-success-100">
                            <CheckCircle2 size={14} className="inline mr-1" /> Payment Complete
                          </span>
                        )}
                        {!released && ['Pending', 'Confirmed'].includes(res.status) && !res.reservationRooms?.some(stay => stay.status !== 'Reserved' || stay.actualCheckIn) && <button type="button" onClick={() => { setCancelReason(''); cancelMutation.reset(); setCancelTarget(res); }} className="min-h-11 w-full rounded-full border border-danger-200 px-5 py-2 text-sm font-semibold text-danger-700 hover:bg-danger-50 sm:w-auto">Cancel booking</button>}
                        {['Pending', 'Confirmed', 'Cancelled', 'Expired'].includes(res.status) && <button type="button" disabled={statusMutation.isPending} onClick={() => statusMutation.mutate(res)} className="min-h-11 w-full rounded-full border border-[#0c2a21]/20 px-5 py-2 text-sm font-semibold text-[var(--leaf)] hover:bg-[var(--paper)] disabled:opacity-50 sm:w-auto">{statusMutation.isPending && statusMutation.variables?.reservationId === res.reservationId ? 'Checking…' : 'Check payment status'}</button>}
                      </div>
                    </div>
                    {payingId === res.reservationId && !isFullyPaid && !released && (
                      <div className="mt-4">
                        <MomoPaymentPanel
                          propertyCode={res.property.propertyCode}
                          reservationId={res.reservationId}
                          amount={balanceDue}
                          defaultPhone={res.platformGuest?.phone}
                          onPaid={reference => paymentDone(res, reference)}
                          onReleased={message => paymentReleased(res, message)}
                          onCancel={() => setPayingId(null)}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={handlePageChange}
            />
          </>
        )}
      </div>
      {cancelTarget && <div className="mobile-dialog-overlay fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
        <form role="dialog" aria-modal="true" aria-labelledby="guest-cancel-title" onSubmit={event => { event.preventDefault(); cancelMutation.mutate(); }} className="w-full max-w-lg space-y-5 rounded-3xl bg-[#fffdf8] p-6 shadow-2xl sm:p-8">
          <div><h2 id="guest-cancel-title" className="lp-serif text-3xl font-semibold text-[var(--ink)]">Cancel this booking?</h2><p className="mt-2 break-words text-sm text-text-muted">{cancelTarget.property?.propertyName} · {cancelTarget.confirmationCode}</p></div>
          <p className="text-sm text-text">Your room allocation will be released. {Number(cancelTarget.amountPaid) > 0 ? '' : 'No payment has been recorded.'}</p>
          {Number(cancelTarget.amountPaid) > 0 && <p role="alert" className="rounded-lg border border-warning-100 bg-warning-50 p-3 text-sm font-semibold text-warning-700">Online payments are non-refundable. If you cancel, the GHS {Number(cancelTarget.amountPaid).toFixed(2)} you paid will not be returned.</p>}
          {cancelTarget.property?.cancellationPolicy && <div className="rounded-lg border border-border bg-background p-3 text-sm text-text"><p className="mb-1 font-semibold">Hotel cancellation policy</p><p className="whitespace-pre-wrap">{cancelTarget.property.cancellationPolicy}</p></div>}
          <ReasonSelect action="guest-cancel" value={cancelReason} onChange={setCancelReason} disabled={cancelMutation.isPending} className="mt-1 w-full rounded-lg border border-border bg-background p-3 text-text" />
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end"><button type="button" disabled={cancelMutation.isPending} onClick={() => setCancelTarget(null)} className="min-h-11 rounded-full border border-[#0c2a21]/20 px-5 py-2 font-semibold text-[var(--ink)] disabled:opacity-50">Keep booking</button><button disabled={cancelMutation.isPending} className="min-h-11 rounded-full bg-danger-600 px-5 py-2 font-semibold text-white disabled:opacity-50">{cancelMutation.isPending ? 'Cancelling…' : 'Confirm cancellation'}</button></div>
        </form>
      </div>}
    </div>
  );
}
