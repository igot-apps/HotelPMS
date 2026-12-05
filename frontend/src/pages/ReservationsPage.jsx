import RefundSummary from '../components/reservations/RefundSummary';
import { useState, useEffect, useRef } from 'react';
import { useSearchParams, Link, useNavigate, useLocation } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getBookingViewCounts,
  getReservationById,
  createReservation,
  cancelReservation,
  updateReservationRoomStatus,
  extendReservationRoom,
  updateOccupantName,
} from '../api/reservations';
import { recordPayment } from '../api/payments';
import { useAuthStore } from '../store/authStore';
import JustCreated, { forgetJustCreated, loadJustCreated, rememberJustCreated } from '../components/reservations/JustCreated';
import LateEntryDialog from '../components/reservations/LateEntryDialog';
import ReservationModal from '../components/reservations/ReservationModal';
import BookingPaymentNotice from '../components/reservations/BookingPaymentNotice';
import { createWalkInBooking } from '../lib/createWalkInBooking';
import { sendBookingConfirmationSms } from '../api/notifications';
import RoomOccupantDialog from '../components/reservations/RoomOccupantDialog';
import EarlyCheckoutDialog from '../components/reservations/EarlyCheckoutDialog';
import CancelBookingDialog from '../components/reservations/CancelBookingDialog';
import ExtendStayDialog from '../components/reservations/ExtendStayDialog';
import ShortenStayDialog from '../components/reservations/ShortenStayDialog';
import TakePaymentDialog from '../components/reservations/TakePaymentDialog';
import CheckoutOwingDialog from '../components/reservations/CheckoutOwingDialog';
import BulkRoomsDialog from '../components/reservations/BulkRoomsDialog';
import BookingTabs, { TodayCounters } from '../components/reservations/BookingTabs';
import BookingFilters from '../components/reservations/BookingFilters';
import BookingList from '../components/reservations/BookingList';
import { codeOf } from '../components/reservations/BookingBits';
import { LIVE_TABS, TODAY_GROUPS, tabFromParams } from '../lib/bookingViews';
import { expectedCheckoutAt, formatDuration, formatTime } from '../lib/stayTiming';

// The hotel's calendar day as YYYY-MM-DD, using the browser's local time.
import useHotelDate from '../lib/useHotelDate';
import { hotelToday } from '../lib/period';
import { serverNow } from '../lib/serverClock';
import useServerClock from '../lib/useServerClock';
// Today on the hotel's calendar (hotel time zone), not the computer's clock; falls back to the computer's date.
// Today on the hotel's calendar from the server's clock (never the computer's); null until server time is known.
const localToday = (timeZone) => hotelToday(timeZone);
import { Plus, ChevronLeft, Loader2, Search } from 'lucide-react';
import toast from 'react-hot-toast';

// ─────────────────────────────────────────────────────────────
// Lightweight confirmation modal with optional input field
// ─────────────────────────────────────────────────────────────
function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', danger = false, isLoading = false, onConfirm, onCancel, inputLabel, inputValue, onInputChange, secondaryInputLabel, secondaryInputValue, onSecondaryInputChange }) {
  if (!open) return null;
  return (
    <div
      className="mobile-dialog-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={(e) => { if (e.target === e.currentTarget && !isLoading) onCancel(); }}
    >
      <div className="bg-surface border border-border rounded-xl shadow-lg w-full max-w-sm p-5">
        <h3 id="confirm-dialog-title" className="text-base font-bold text-text mb-1.5">{title}</h3>
        <p className="text-sm text-text-muted mb-4 whitespace-pre-line">{message}</p>
        
        {inputLabel && (
          <div className="mb-4">
            <label className="block text-xs font-semibold text-text-muted mb-1.5">{inputLabel}</label>
            <input
              type="text"
              value={inputValue || ''}
              onChange={(e) => onInputChange && onInputChange(e.target.value)}
              className="w-full px-3 py-2 bg-background border border-border rounded-lg text-sm text-text outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition"
              autoFocus
            />
          </div>
        )}

        {secondaryInputLabel && (
          <div className="mb-4">
            <label className="block text-xs font-semibold text-text-muted mb-1.5">{secondaryInputLabel}</label>
            <input
              type="tel"
              inputMode="numeric"
              maxLength={10}
              value={secondaryInputValue || ''}
              onChange={(e) => onSecondaryInputChange && onSecondaryInputChange(e.target.value.replace(/\D/g, '').slice(0, 10))}
              className="w-full px-3 py-2 bg-background border border-border rounded-lg text-sm text-text outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition"
            />
            {secondaryInputValue && !/^\d{10}$/.test(secondaryInputValue) && (
              <p className="mt-1 text-xs text-danger-600">Enter exactly 10 digits.</p>
            )}
          </div>
        )}
        
        <div className="flex justify-end gap-2">
          <button
            onClick={onCancel}
            disabled={isLoading}
            className="px-3 py-1.5 text-sm font-semibold rounded-lg border border-border text-text hover:bg-secondary-50 transition disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={isLoading}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-semibold rounded-lg text-text-inverted transition disabled:opacity-60 ${
              danger ? 'bg-danger-600 hover:bg-danger-700' : 'bg-primary-600 hover:bg-primary-700'
            }`}
          >
            {isLoading && <Loader2 size={14} className="animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}


const BACK_LABELS = { overdue: 'Overstays', arrivals: 'Arrivals to check in', departures: 'Departures to check out', inHouse: 'Guests in house', free: 'Rooms free tonight', collected: 'Collected today', unpaid: 'Owed by guests in house', owedAfter: 'Owed after checkout', attention: 'Needs attention', dashboard: 'the dashboard', booking: 'the booking details', rooms: 'Rooms & Inventory' };

export default function ReservationsPage() {
  useServerClock(); // re-render when server time arrives or is lost
  const user = useAuthStore((state) => state.user);
  const permissions = useAuthStore((state) => state.permissions);
  const propertyId = user?.propertyId;
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();

  const [lateEntry, setLateEntry] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [localSearch, setLocalSearch] = useState(searchParams.get('search') || '');
  const [createdReservation, setCreatedReservation] = useState(null);
  const [smsConfirmation, setSmsConfirmation] = useState(null);
  const [justCreated, setJustCreated] = useState(() => loadJustCreated(user));
  const [paymentRecoveryReservation, setPaymentRecoveryReservation] = useState(() => location.state?.paymentRecoveryReservation || null);
  const [expandedId, setExpandedId] = useState(null);
  const [pendingConfirm, setPendingConfirm] = useState(null);
  const [earlyCheckout, setEarlyCheckout] = useState(null);
  const [extendRoom, setExtendRoom] = useState(null);
  const [shortenStay, setShortenStay] = useState(null);
  const [paymentFor, setPaymentFor] = useState(null);
  const [owingCheckout, setOwingCheckout] = useState(null);
  const [bulkRooms, setBulkRooms] = useState(null);
  const [newBookingInitial, setNewBookingInitial] = useState(null);
  const checkoutTargetRef = useRef(null);
  // Open the "guest still owes" checkout for the room being checked out.
  const openOwingCheckout = (balanceDue) => {
    const target = checkoutTargetRef.current;
    if (!target) return;
    setPendingConfirm(null);
    setEarlyCheckout(null);
    setOwingCheckout({ ...target, balanceDue });
  };
  const [occupantDialog, setOccupantDialog] = useState(null);
  const [groupPages, setGroupPages] = useState({});
  const [total, setTotal] = useState(null);

  const page = Math.max(1, parseInt(searchParams.get('page') || '1') || 1);
  const limit = [10, 25, 50, 100].find((size) => size === Number(searchParams.get('limit'))) || 10;
  const search = searchParams.get('search') || '';
  const status = searchParams.get('status') || 'all';
  const fromDate = searchParams.get('fromDate') || '';
  const toDate = searchParams.get('toDate') || '';
  const dateType = searchParams.get('dateType') || 'arriving';
  const bookedBy = searchParams.get('bookedBy') || '';
  const owing = searchParams.get('owing') === '1';
  const sort = searchParams.get('sort') || '';
  const tab = tabFromParams(searchParams);
  const shownTab = search ? 'all' : tab; // a search looks through every booking
  const backPanel = searchParams.get('back');
  // Delayed updates (the search box) must start from the address as it is then, not as it was.
  const paramsRef = useRef(searchParams);
  useEffect(() => { paramsRef.current = searchParams; }, [searchParams]);

  const updateParams = (updates) => {
    const newParams = new URLSearchParams(paramsRef.current);
    Object.entries(updates).forEach(([key, value]) => {
      if (value === '' || value === null || value === undefined || (value === 'all' && key !== 'view')) newParams.delete(key);
      else newParams.set(key, String(value));
    });
    paramsRef.current = newParams;
    setSearchParams(newParams, { replace: true });
  };

  const [isSearchPending, setIsSearchPending] = useState(false);
  useEffect(() => {
    if (localSearch.trim() === search) { setIsSearchPending(false); return; }
    setIsSearchPending(true);
    const timer = setTimeout(() => {
      updateParams({ search: localSearch.trim(), page: '' });
      setIsSearchPending(false);
    }, 500);
    return () => clearTimeout(timer);
  }, [localSearch]);

  // A link or the Back button changed the search: show it in the box too.
  useEffect(() => { setLocalSearch((text) => (text.trim() === search ? text : search)); }, [search]);

  useEffect(() => {
    setExpandedId(null);
    setGroupPages({});
  }, [propertyId, page, tab, search, status, dateType, fromDate, toDate, bookedBy, owing, sort]);

  const countsQuery = useQuery({
    queryKey: ['reservations', propertyId, 'view-counts'],
    queryFn: () => getBookingViewCounts().then((res) => res.data.data),
    enabled: !!propertyId,
    refetchInterval: LIVE_TABS.includes(shownTab) ? 15000 : false,
  });
  const counts = countsQuery.data;
  const hotelDate = useHotelDate(propertyId);
  const today = counts?.date || localToday();

  // Links from the dashboard: ?open=<reservationId>&do=checkin|checkout|extend|pay&stay=<roomStayId>,
  // or ?new=1 to start a booking. The booking opens and the action starts, then the link params are cleared.
  const handledLink = useRef('');
  useEffect(() => {
    if (searchParams.get('new') === '1') {
      // A free room tapped on the dashboard is pre-selected (only if it is still free for the dates).
      const room = Number(searchParams.get('room'));
      const guestPhone = (searchParams.get('guest') || '').replace(/[^\d+]/g, '').slice(0, 15);
      const initial = { ...(Number.isSafeInteger(room) && room > 0 ? { roomIds: [room] } : {}), ...(guestPhone ? { guestPhone } : {}) };
      setNewBookingInitial(Object.keys(initial).length ? initial : null);
      setIsModalOpen(true); updateParams({ new: null, room: null, guest: null }); return;
    }
    const open = searchParams.get('open');
    const action = searchParams.get('do');
    const stayId = Number(searchParams.get('stay'));
    const link = `${open}|${action || ''}`;
    if (!open || handledLink.current === link || (!action && handledLink.current.startsWith(`${open}|`))) return;
    handledLink.current = link;
    // The booking may be on any page or tab, so it is loaded on its own.
    getReservationById(open).then(({ data: { data: res } }) => {
      if (!res || handledLink.current !== link) return;
      const stay = res.reservationRooms?.find((item) => item.reservationRoomId === stayId);
      if (action === 'checkin' && stay?.status === 'Reserved') setOccupantDialog({ room: stay, reservation: res, mode: 'checkin' });
      if (action === 'checkout' && stay?.status === 'CheckedIn') startCheckOut(stay, res);
      if (action === 'extend' && stay?.status === 'CheckedIn') setExtendRoom(stay);
      if (action === 'shorten' && stay?.status === 'CheckedIn') setShortenStay({ room: stay, reservationId: res.reservationId, reservation: res });
      if (action === 'pay') setPaymentFor(res);
      if (action) updateParams({ do: null, stay: null });
      setExpandedId(open);
      setTimeout(() => [...document.querySelectorAll(`[data-booking="${open}"]`)].find((el) => el.offsetParent !== null)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);
  const hasActiveFilters = status !== 'all' || !!fromDate || !!toDate || !!search || !!bookedBy || owing;
  const datesReversed = !!fromDate && !!toDate && fromDate > toDate;

  // 🌟 Room action mutation
  const roomActionMutation = useMutation({
    mutationFn: ({ id, status, occupantName, occupantPhone, duplicateOccupantConfirmation, uncleanRoomConfirmed, departureNote, overrideReason, sameOccupantReason }) => {
      const data = { status };
      if (departureNote) data.departureNote = departureNote;
      if (overrideReason) data.overrideReason = overrideReason;
      if (occupantName !== undefined) data.occupantName = occupantName;
      if (occupantPhone !== undefined) data.occupantPhone = occupantPhone;
      if (duplicateOccupantConfirmation !== undefined) data.duplicateOccupantConfirmation = duplicateOccupantConfirmation;
      if (uncleanRoomConfirmed) data.uncleanRoomConfirmed = true;
      if (sameOccupantReason) data.sameOccupantReason = sameOccupantReason;
      // The occupant dialog shows its own errors and warnings inline.
      // Checkout refused because money is owed opens the owing dialog instead of an error toast.
      return updateReservationRoomStatus(id, data, occupantDialog || earlyCheckout || owingCheckout || status === 'CheckedOut' ? { skipErrorToast: true } : undefined);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reservations'] });
      queryClient.invalidateQueries({ queryKey: ['rooms'] });
      queryClient.invalidateQueries({ queryKey: ['dashboardActive'] });
      toast.success('Room status updated');
      setPendingConfirm(null);
      setOccupantDialog(null);
      for (const key of ['reservation', 'reservationCorrections', 'operationalOverview', 'dashboardGlance', 'owedAfterCheckout', 'checkoutAlerts', 'myDay']) queryClient.invalidateQueries({ queryKey: [key] });
    },
    onError: (err, variables) => {
      if (variables?.status === 'CheckedOut' && err.response?.data?.code === 'BALANCE_OWING' && !owingCheckout) {
        openOwingCheckout(err.response.data.details?.balanceDue);
        return;
      }
      if (occupantDialog || earlyCheckout || owingCheckout) return; // these dialogs show the error inline
      toast.dismiss();
      toast.error(err.response?.data?.message || 'Failed to update room status');
      setPendingConfirm(null);
    },
  });

  // 🌟 Extend stay mutation
  const extendStayMutation = useMutation({
    mutationFn: ({ id, newCheckOutDate, reason }) => extendReservationRoom(id, newCheckOutDate, reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reservations'] });
      queryClient.invalidateQueries({ queryKey: ['rooms'] });
      queryClient.invalidateQueries({ queryKey: ['availability'] });
      queryClient.invalidateQueries({ queryKey: ['calendarReservations'] });
      queryClient.invalidateQueries({ queryKey: ['operationalOverview'] });
      toast.success('Stay extended successfully!');
      setPendingConfirm(null);
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || 'Failed to extend stay');
      setPendingConfirm(null);
    },
  });

  // 🌟 Update occupant name mutation
  const updateOccupantMutation = useMutation({
    mutationFn: ({ id, occupantName, occupantPhone, duplicateOccupantConfirmation, sameOccupantReason }) => updateOccupantName(id, occupantName, occupantPhone, duplicateOccupantConfirmation, sameOccupantReason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reservations'] });
      toast.success('Occupant details updated');
      setOccupantDialog(null);
      for (const key of ['reservation', 'reservationCorrections', 'operationalOverview']) queryClient.invalidateQueries({ queryKey: [key] });
    },
    onError: (err) => {
      if (!occupantDialog) toast.error(err.response?.data?.message || 'Failed to update occupant name');
    },
  });

  const createMutation = useMutation({
    mutationFn: async (payload) => {
      return createWalkInBooking(payload, { createReservation, recordPayment, sendConfirmationSms: sendBookingConfirmationSms });
    },
    onSuccess: async ({ response, reservation, paymentError, smsResult }) => {
      setSmsConfirmation(smsResult);
      setPaymentRecoveryReservation(paymentError ? reservation : null);
      if (paymentError) toast.error('Reservation saved. Review its initial payment below.');
      queryClient.invalidateQueries({ queryKey: ['reservations'] });
      queryClient.invalidateQueries({ queryKey: ['rooms'] });
      queryClient.invalidateQueries({ queryKey: ['payments'] });
      queryClient.invalidateQueries({ queryKey: ['dashboardActive'] });
      queryClient.invalidateQueries({ queryKey: ['dashboardUpcoming'] });
      const created = response.data.data;
      setCreatedReservation(created);
      setJustCreated((list) => rememberJustCreated(user, list, created));
      // The create response has no payments, guest or staff details; load the saved booking for its receipt.
      try { const full = (await getReservationById(created.reservationId)).data.data; if (full) { setCreatedReservation(full); setJustCreated((list) => rememberJustCreated(user, list, full)); } } catch { /* keep the create response */ }
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || 'Failed to create reservation');
    },
  });

  const [cancelTarget, setCancelTarget] = useState(null);
  const actionMutation = useMutation({
    mutationFn: ({ id, action, reason }) => {
      if (action === 'cancel') return cancelReservation(id, reason);

    },
    onSuccess: (_response, variables) => {
      queryClient.invalidateQueries({ queryKey: ['reservations'] });
      queryClient.invalidateQueries({ queryKey: ['rooms'] });
      queryClient.invalidateQueries({ queryKey: ['payments'] });
      queryClient.invalidateQueries({ queryKey: ['dashboardActive'] });
      toast.success(variables.action === 'refund' ? 'Reservation refund recorded' : 'Reservation cancelled');
      setPendingConfirm(null);
      setCancelTarget(null);
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || 'Action failed — please try again');
      setPendingConfirm(null);
    },
  });

  const askRoomAction = (reservationRoomId, roomStatus, title, message, opts = {}) => {
    setPendingConfirm({ kind: 'room', id: reservationRoomId, status: roomStatus, title, message, ...opts });
  };

  // 🌟 Handle confirm - handles check-ins and extends
  const handleConfirm = () => {
    if (!pendingConfirm) return;
    if (pendingConfirm.kind === 'reservation') {
      actionMutation.mutate({ id: pendingConfirm.id, action: pendingConfirm.action });
    } else {
      const payload = { 
        id: pendingConfirm.id, 
        status: pendingConfirm.status 
      };
      
      if (pendingConfirm.status === 'CheckedIn') {
        payload.occupantName = pendingConfirm.inputValue?.trim() || '';
        payload.occupantPhone = pendingConfirm.secondaryInputValue?.trim() || '';
        if (!payload.occupantName) {
          toast.error('Enter the occupant name before checking in.');
          return;
        }
        if (payload.occupantPhone && !/^\d{10}$/.test(payload.occupantPhone)) {
          toast.error('Occupant phone number must be exactly 10 digits.');
          return;
        }
      }
      
      if (pendingConfirm.status === 'CheckedOut' && pendingConfirm.inputValue?.trim()) {
        payload.departureNote = pendingConfirm.inputValue.trim().slice(0, 300);
      }

      if (pendingConfirm.status === 'extend' && pendingConfirm.newCheckOutDate) {
        extendStayMutation.mutate({ 
          id: pendingConfirm.id, 
          newCheckOutDate: pendingConfirm.newCheckOutDate,
          reason: pendingConfirm.reason,
        });
        return;
      }
      
      roomActionMutation.mutate(payload);
    }
  };

  const isConfirmLoading =
    (pendingConfirm?.kind === 'reservation' && actionMutation.isPending) ||
    (pendingConfirm?.kind === 'room' && (roomActionMutation.isPending || extendStayMutation.isPending));

  const changeFilters = (updates) => updateParams({ ...updates, page: '' });
  const clearFilters = () => { updateParams({ search: '', status: '', dateType: '', fromDate: '', toDate: '', bookedBy: '', owing: '', page: '', open: '', view: tab }); setLocalSearch(''); };
  // A tab starts fresh: its own list, without a search or the status and dates of another view.
  const openTab = (view) => { updateParams({ view: view === 'today' ? '' : view, search: '', status: '', dateType: '', fromDate: '', toDate: '', sort: '', page: '', open: '' }); setLocalSearch(''); };
  const askCancel = (res) => setCancelTarget(res);

  // Starts checkout for one room (early-checkout choice, late note) — shared by row, room card and dashboard links.
  const startCheckOut = (room, res) => {
    // Before the scheduled departure date, ask how to handle the remaining nights.
    const today = localToday(res.property?.timezone);
    if (!today) { toast.error('Still getting the time from the server. Try again in a moment.'); return; }
    if (today < String(room.checkOutDate).slice(0, 10)) {
      checkoutTargetRef.current = { room, reservation: res, lateText: '' };
      setEarlyCheckout({ room, reservation: res, today });
      return;
    }
    const occupant = room.occupantName || 'Not assigned';
    // Past the hotel's checkout time: show how late and allow a note (no extra charge).
    const due = expectedCheckoutAt(room.checkOutDate, res.property?.checkOutTime, res.property?.timezone);
    const late = (serverNow()?.getTime() ?? due.getTime()) - due.getTime();
    checkoutTargetRef.current = { room, reservation: res, lateText: late >= 60000 ? `Late departure: ${formatDuration(late)} after the ${formatTime(due, res.property?.timezone)} checkout time. No extra night is charged.` : '' };
    // Money still owed: when this is the last room still checked in, offer to take payment first or check
    // out with a reason. While other rooms of the booking stay checked in, the balance simply stays on the booking.
    const owing = Math.round((Number(res.totalAmount || 0) - Number(res.amountPaid || 0)) * 100) / 100;
    const othersInRoom = (res.reservationRooms || []).filter((stay) => stay.reservationRoomId !== room.reservationRoomId && stay.status === 'CheckedIn');
    if (owing > 0.01 && !othersInRoom.length) { openOwingCheckout(owing); return; }
    const code = res.confirmationCode || `#${res.reservationId.slice(0, 8)}`;
    const balanceNote = owing > 0.01 ? `\n\nBooking balance: GHS ${owing.toFixed(2)}. This belongs to the whole booking ${code}, not to this room. It stays on the booking while Room ${othersInRoom.map((stay) => stay.room?.roomNumber || stay.roomNumberSnapshot).join(', ')} ${othersInRoom.length === 1 ? 'is' : 'are'} still checked in.` : owing < -0.01 && !othersInRoom.length ? `\n\nThe guest has paid GHS ${(-owing).toFixed(2)} more than the booking total. Refund or settle this credit separately.` : '';
    askRoomAction(
      room.reservationRoomId,
      'CheckedOut',
      `Check out Room ${room.room?.roomNumber || room.roomNumberSnapshot} · ${code}`,
      `Only Room ${room.room?.roomNumber || room.roomNumberSnapshot} is checked out.\n\nOccupant: ${occupant}${late >= 60000 ? `\n\nLate departure: ${formatDuration(late)} after the ${formatTime(due)} checkout time. No extra night is charged.` : ''}${balanceNote}\n\nPlease verify this is the correct guest before proceeding.`,
    );
  };

  const filters = {
    ...(search && { search }), ...(status !== 'all' && { status }), ...((fromDate || toDate) && { dateType }), ...(fromDate && { fromDate }), ...(toDate && { toDate }),
    ...(bookedBy && { bookedBy }), ...(owing && { owing: '1' }), ...(sort && { sort }),
  };
  const listProps = { propertyId, today, highlightedId: expandedId, canRefund: permissions?.includes('CanCancelReservation'), onCancel: askCancel };
  return (
    <div className="space-y-6">
      {backPanel && (
        <Link to={backPanel === 'booking' ? `/reservations/${searchParams.get('open')}` : backPanel === 'rooms' ? '/rooms' : backPanel === 'dashboard' ? '/dashboard' : `/dashboard?panel=${backPanel}`}
          className="flex min-h-11 w-fit max-w-full items-center gap-2 rounded-lg border border-primary-200 bg-primary-50 px-3 text-sm font-semibold text-primary-700 hover:bg-primary-100">
          <ChevronLeft size={18} /> Back to {BACK_LABELS[backPanel] || 'the dashboard'} {backPanel !== 'booking' && <span className="hidden font-normal text-primary-600 sm:inline">— the list is already updated, continue with the next guest</span>}
        </Link>
      )}
      <RefundSummary />
      <BookingPaymentNotice reservation={paymentRecoveryReservation} onDismiss={() => setPaymentRecoveryReservation(null)} />
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="page-title">Bookings</h1>
          {shownTab === 'today' ? <p className="mt-1 text-sm text-text-muted">Today's departures, arrivals and guests in house</p>
            : <p className="mt-1 text-sm text-text-muted">Total matching: <span className="font-bold text-text">{total ?? '–'}</span></p>}
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
        <Link to="/availability" className="inline-flex min-h-11 items-center justify-center gap-2 w-full sm:w-auto px-4 py-2.5 border border-border bg-surface text-text text-sm font-semibold rounded-lg hover:bg-secondary-50 transition">
          <Search size={16} /> Check availability
        </Link>
        <button onClick={() => setLateEntry(true)} className="inline-flex min-h-11 items-center justify-center gap-2 w-full sm:w-auto px-4 py-2.5 border border-border bg-surface text-text text-sm font-semibold rounded-lg hover:bg-secondary-50 transition">
          Late entry
        </button>
        <button onClick={() => setIsModalOpen(true)} className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-4 py-2.5 bg-primary-600 text-text-inverted text-sm font-semibold rounded-lg hover:bg-primary-700 transition shadow-sm">
          <Plus size={16} /> New Booking
        </button>
        </div>
      </div>

      <JustCreated items={justCreated} today={today} onDismiss={(id) => setJustCreated((list) => forgetJustCreated(user, list, id))} />
      <BookingTabs tab={shownTab} counts={counts} onChange={openTab} />
      <BookingFilters tab={tab} shownTab={shownTab} values={{ status, dateType, fromDate, toDate, bookedBy, owing, sort }} searchText={localSearch} onSearchText={setLocalSearch}
        searchPending={isSearchPending} today={today} onChange={changeFilters} onClear={clearFilters} hasActiveFilters={hasActiveFilters} />
      {search && <p role="status" className="flex items-center gap-2 text-sm font-medium text-text-muted"><Search size={14} /> Searching all bookings</p>}

      {datesReversed ? <p role="alert" className="card p-4 text-sm text-danger-700">The From date is after the To date.</p> : shownTab === 'today' ? (
        <>
          <TodayCounters counts={counts} />
          {counts && counts.departing + counts.arriving + counts.staying === 0 && (
            <p className="text-sm text-text-muted">Nothing on today. <button type="button" onClick={() => openTab('upcoming')} className="font-semibold text-primary-700 hover:underline">See upcoming bookings</button></p>
          )}
          {TODAY_GROUPS.map(([key, title, empty]) => (
            <section key={key} id={`bookings-${key}`} className="scroll-mt-24 space-y-3" aria-label={title}>
              <h2 className="text-base font-bold text-text">{title}</h2>
              <BookingList {...listProps} compact live filters={{ ...filters, view: key }} page={groupPages[key] || 1} limit={25}
                onPage={(next) => setGroupPages((pages) => ({ ...pages, [key]: next }))} emptyText={hasActiveFilters ? 'No bookings match these filters.' : empty} />
            </section>
          ))}
        </>
      ) : (
        <BookingList {...listProps} key={shownTab} live={LIVE_TABS.includes(shownTab)} filters={{ ...filters, view: shownTab }} page={page} limit={limit} onTotal={setTotal}
          onPage={(next) => updateParams({ page: next === 1 ? '' : next })} onLimit={(size) => updateParams({ limit: size, page: '' })}
          emptyText={!hasActiveFilters && 'New bookings will show up here.'} emptyAction={hasActiveFilters ? <button onClick={clearFilters} className="btn-secondary">Clear filters and try again</button> : null} />
      )}

      {lateEntry && <LateEntryDialog onClose={() => setLateEntry(false)} />}
      <ReservationModal
        isOpen={isModalOpen}
        initialData={newBookingInitial}
        onClose={() => { setIsModalOpen(false); setNewBookingInitial(null); setCreatedReservation(null); setSmsConfirmation(null); createMutation.reset(); if (createdReservation) navigate('/bookings', { replace: true }); }}
        onSubmit={(data) => createMutation.mutate(data)}
        isLoading={createMutation.isPending}
        createdReservation={createdReservation}
        smsConfirmation={smsConfirmation}
      />

      {occupantDialog && <RoomOccupantDialog key={`${occupantDialog.room.reservationRoomId}-${occupantDialog.mode}`} {...occupantDialog} busy={roomActionMutation.isPending || updateOccupantMutation.isPending} onClose={() => setOccupantDialog(null)} onSubmit={details => occupantDialog.mode === 'checkin' ? roomActionMutation.mutateAsync({ id: occupantDialog.room.reservationRoomId, status: 'CheckedIn', ...details }) : updateOccupantMutation.mutateAsync({ id: occupantDialog.room.reservationRoomId, ...details })} />}
      {paymentFor && <TakePaymentDialog key={paymentFor.reservationId} reservation={paymentFor} onClose={() => setPaymentFor(null)} />}
      {bulkRooms && (
        <BulkRoomsDialog
          key={`${bulkRooms.mode}-${bulkRooms.reservation.reservationId}`}
          mode={bulkRooms.mode}
          reservation={bulkRooms.reservation}
          onClose={() => setBulkRooms(null)}
          onTakePayment={() => { setPaymentFor(bulkRooms.reservation); setBulkRooms(null); }}
          onDone={() => {
            for (const key of ['reservations', 'rooms', 'dashboardActive', 'reservation', 'operationalOverview', 'dashboardGlance', 'owedAfterCheckout', 'checkoutAlerts', 'myDay']) queryClient.invalidateQueries({ queryKey: [key] });
          }}
        />
      )}
      {owingCheckout && (
        <CheckoutOwingDialog
          key={owingCheckout.room.reservationRoomId}
          roomNumber={owingCheckout.room.room?.roomNumber || owingCheckout.room.roomNumberSnapshot}
          guestName={owingCheckout.room.occupantName || owingCheckout.reservation.guestNameSnapshot || owingCheckout.reservation.propertyGuest?.fullName || 'Guest'}
          code={owingCheckout.reservation.confirmationCode}
          balanceDue={owingCheckout.balanceDue}
          lateText={owingCheckout.lateText}
          onClose={() => setOwingCheckout(null)}
          onTakePayment={() => {
            // Payment first; the receptionist then taps Check out again (normal checkout once settled).
            setPaymentFor({ ...owingCheckout.reservation, amountPaid: Number(owingCheckout.reservation.totalAmount || 0) - Number(owingCheckout.balanceDue || 0) });
            setOwingCheckout(null);
          }}
          onCheckOut={async (overrideReason, departureNote) => {
            await roomActionMutation.mutateAsync({ id: owingCheckout.room.reservationRoomId, status: 'CheckedOut', overrideReason, departureNote });
            toast.success(`Checked out. GHS ${Number(owingCheckout.balanceDue || 0).toFixed(2)} is still owed and listed under "Owed after checkout".`);
            setOwingCheckout(null);
          }}
        />
      )}
      {shortenStay && <ShortenStayDialog key={shortenStay.room.reservationRoomId} {...shortenStay} policyAllowsShortening={shortenStay.reservation?.property?.allowEarlyDepartureChargeReduction} onClose={() => setShortenStay(null)} />}
      {extendRoom && (
        <ExtendStayDialog
          room={extendRoom}
          today={hotelDate}
          onClose={() => setExtendRoom(null)}
          onConfirm={(newDate, reason) => {
            const currentCheckOut = String(extendRoom.checkOutDate).slice(0, 10);
            askRoomAction(extendRoom.reservationRoomId, 'extend', 'Extend Stay?', `Extend Room ${extendRoom.room?.roomNumber} from ${currentCheckOut} to ${newDate}?`, { newCheckOutDate: newDate, reason });
            setExtendRoom(null);
          }}
        />
      )}
      {earlyCheckout && (
        <EarlyCheckoutDialog
          key={earlyCheckout.room.reservationRoomId}
          {...earlyCheckout}
          onClose={() => setEarlyCheckout(null)}
          onCheckOut={async () => {
            await roomActionMutation.mutateAsync({ id: earlyCheckout.room.reservationRoomId, status: 'CheckedOut' });
            setEarlyCheckout(null);
          }}
        />
      )}
      {cancelTarget && <CancelBookingDialog code={codeOf(cancelTarget)} paid={Number(cancelTarget.amountPaid) > 0} busy={actionMutation.isPending} onClose={() => setCancelTarget(null)} onConfirm={(reason) => actionMutation.mutate({ id: cancelTarget.reservationId, action: 'cancel', reason })} />}
      <ConfirmDialog
        open={!!pendingConfirm}
        title={pendingConfirm?.title}
        message={pendingConfirm?.message}
        confirmLabel={pendingConfirm?.confirmLabel || 'Confirm'}
        danger={!!pendingConfirm?.danger}
        isLoading={isConfirmLoading}
        onConfirm={handleConfirm}
        onCancel={() => setPendingConfirm(null)}
        inputLabel={pendingConfirm?.inputLabel}
        inputValue={pendingConfirm?.inputValue}
        onInputChange={(value) => setPendingConfirm(prev => prev ? { ...prev, inputValue: value } : null)}
        secondaryInputLabel={pendingConfirm?.secondaryInputLabel}
        secondaryInputValue={pendingConfirm?.secondaryInputValue}
        onSecondaryInputChange={(value) => setPendingConfirm(prev => prev ? { ...prev, secondaryInputValue: value } : null)}
      />
    </div>
  );
}
