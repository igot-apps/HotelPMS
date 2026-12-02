import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { MessageCircle, Send, X } from 'lucide-react';
import api from '../../lib/axios';
import { useHotelWebsite } from '../../lib/hotelWebsite';
import { checkoutBookingKey } from '../../lib/checkout-booking.mjs';
import { loadChatDraft, matchRequestedRoom, paymentGuidance, saveChatDraft, signedInGuestId } from '../../lib/ai-booking.mjs';

const ReactMarkdown = lazy(() => import('react-markdown'));
const ghs = value => `GHS ${Number(value).toFixed(2)}`;
const toneClass = { success: 'border-success-200 bg-success-50', danger: 'border-danger-200 bg-danger-50', warning: 'border-warning-100 bg-warning-50', info: 'border-primary-200 bg-primary-50' };
const buttonPrimary = 'min-h-11 rounded-lg bg-primary-700 px-4 font-semibold text-white disabled:opacity-50';
const buttonSecondary = 'min-h-11 rounded-lg border border-primary-200 bg-white px-4 font-semibold text-primary-800 disabled:opacity-50';

function readGuest() {
  let guest = null;
  try { guest = JSON.parse(localStorage.getItem('guestInfo') || 'null'); } catch { guest = null; }
  let token = null;
  try { token = localStorage.getItem('guestToken'); } catch { token = null; }
  return signedInGuestId(guest, token);
}

export default function AiChat({ kind, propertyCode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const website = useHotelWebsite();
  const [hotelName, setHotelName] = useState(website?.propertyName || '');
  const [lastIntent, setLastIntent] = useState('');
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [dates, setDates] = useState({ checkIn: '', checkOut: '' });
  const [history, setHistory] = useState([]);
  const [options, setOptions] = useState([]);
  const [links, setLinks] = useState([]);
  const [pricing, setPricing] = useState(null);
  const [selected, setSelected] = useState(null);
  const [bookings, setBookings] = useState(null);
  const [bookingStatuses, setBookingStatuses] = useState({});
  const [prepared, setPrepared] = useState(null);
  const [payment, setPayment] = useState(null);
  const [guestId, setGuestId] = useState(readGuest);
  // The server's own check of the guest token; false means the token is not valid for this hotel.
  const [serverSignedIn, setServerSignedIn] = useState(null);
  const [busy, setBusy] = useState(false);
  const restored = useRef(false);
  const resumeAfterSignIn = useRef(false);
  const end = useRef(null);
  const hotel = kind === 'hotel';
  // Phones: the chat covers the page, so it is a modal dialog and the page behind is locked (ScrollLockProvider).
  // Wider screens: a small floating panel; the page keeps scrolling and in-page links work while it is open.
  const [wide, setWide] = useState(() => Boolean(window.matchMedia?.('(min-width: 640px)').matches));
  useEffect(() => {
    const query = window.matchMedia?.('(min-width: 640px)');
    if (!query) return undefined;
    const update = () => setWide(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  const draftCode = hotel ? propertyCode : 'hideout24-sales';
  const signedIn = Boolean(guestId) && serverSignedIn !== false;
  const paymentFinal = Boolean(payment && paymentGuidance(payment).final);

  useEffect(() => {
    let active = true;
    api.get('/ai/status', { params: { propertyCode }, skipErrorToast: true }).then(response => {
      if (active) { setEnabled(Boolean(response.data.data[kind])); if (response.data.data.hotelName) setHotelName(response.data.data.hotelName); }
    }).catch(() => {});
    return () => { active = false; };
  }, [kind, propertyCode]);

  // Follow sign-in and sign-out in this and other tabs.
  useEffect(() => {
    const sync = () => {
      const next = readGuest();
      setGuestId(next);
      setServerSignedIn(null);
      if (!next) { setBookings(null); setBookingStatuses({}); setPrepared(null); setPayment(null); }
    };
    window.addEventListener('guest-session-changed', sync);
    window.addEventListener('storage', sync);
    return () => { window.removeEventListener('guest-session-changed', sync); window.removeEventListener('storage', sync); };
  }, []);

  // Bring back the conversation after sign-in, a visit to checkout or another page, so nothing is asked twice.
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const draft = loadChatDraft(sessionStorage, draftCode);
    if (!draft) return;
    if (!hotel) { setHistory(draft.history); return; }
    setHistory(draft.history);
    setDates(draft.dates);
    if (draft.selected) setSelected(draft.selected);
    if (draft.prepared) setPrepared(draft.prepared);
    if (draft.resume) {
      setOpen(true);
      if (draft.selected) setHistory(items => [...items, { role: 'assistant', content: readGuest()
        ? `Welcome back! Your room choice (${draft.selected.name}, ${draft.dates.checkIn} to ${draft.dates.checkOut}) is ready to review below.`
        : 'Your room and dates are saved. Sign in to prepare the booking.' }]);
    }
  }, [hotel, draftCode]);

  // On a hotel's own domain the chat stays mounted during sign-in: reopen it once the guest is back.
  useEffect(() => {
    if (!resumeAfterSignIn.current || !guestId || location.pathname === '/public/auth') return;
    resumeAfterSignIn.current = false;
    setOpen(true);
  }, [guestId, location.pathname]);

  useEffect(() => {
    if (!restored.current) return;
    saveChatDraft(sessionStorage, draftCode, hotel ? { history, dates, selected, prepared } : { history });
  }, [hotel, draftCode, history, dates, selected, prepared]);

  // A link in the chat: on a wide screen an in-page section link (#pricing) scrolls the page behind the
  // open chat; elsewhere the chat closes so the guest sees where they went. The conversation is kept.
  const followLink = href => {
    const samePageSection = href.includes('#') && (href.startsWith('#') || href.split('#')[0] === location.pathname);
    if (href.startsWith('/') || href.startsWith('#')) {
      if (!(samePageSection && wide)) setOpen(false);
    }
  };

  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [history, open, bookings, prepared, payment, selected]);

  const checkPayment = async reservationId => {
    const response = await api.get(`/public/${propertyCode}/reservations/${reservationId}/payment-status`, { skipErrorToast: true });
    return response.data.data;
  };

  // When the chat opens with a prepared booking, show its real payment status from the server.
  useEffect(() => {
    if (!open || !prepared || !guestId || paymentFinal) return;
    let active = true;
    checkPayment(prepared.reservationId).then(result => { if (active) setPayment(result); }).catch(() => {});
    return () => { active = false; };
  }, [open, prepared?.reservationId, guestId]); // eslint-disable-line react-hooks/exhaustive-deps

  const say = content => setHistory(items => [...items, { role: 'assistant', content }]);

  const send = async (event, starter) => {
    event?.preventDefault();
    const question = (starter || message).trim();
    if (!question || busy) return;
    setMessage(''); setBusy(true); setOptions([]); setLinks([]); setPricing(null); setSelected(null);
    const previous = history.slice(-8);
    setHistory(items => [...items, { role: 'user', content: question }]);
    try {
      const response = await api.post(`/ai/${kind}`, {
        message: question, history: previous, propertyCode, ...dates,
        // Lets the server look up this booking's verified payment status for the reply.
        ...(hotel && prepared && !paymentFinal ? { reservationId: prepared.reservationId } : {}),
      }, { skipErrorToast: true, timeout: 30000 });
      const data = response.data.data;
      setHistory(items => [...items, { role: 'assistant', content: data.answer }]);
      setOptions(data.options || []);
      setLinks(data.links || []);
      setPricing(data.pricing || null);
      if (hotel) {
        setDates(data.stay || { checkIn: '', checkOut: '' });
        setHotelName(data.hotelName || hotelName);
        if (typeof data.signedIn === 'boolean') setServerSignedIn(data.signedIn);
        if (data.booking) setPayment(data.booking);
        // "I want the Standard room": open that room's review card; the guest still confirms with a button.
        const named = data.stay?.checkIn && data.stay?.checkOut ? matchRequestedRoom(question, data.options) : null;
        if (named) setSelected(named);
        setLastIntent(/\b(?:existing|my|previous)\s+(?:booking|reservation)|\b(?:payment|pay|paid)\b/i.test(question) ? 'payment' : /\b(?:book\w*|reserv\w*|rooms?|availab\w*|stay|nights?)\b/i.test(question) || data.options?.length ? 'booking' : '');
      }
    } catch (error) {
      say(error.response?.data?.message || 'I cannot answer right now. Please use the regular website.');
    } finally { setBusy(false); }
  };

  // Keeps the room and dates, then returns here after the existing guest sign-in.
  const signInToBook = () => {
    saveChatDraft(sessionStorage, propertyCode, { history, dates, selected, prepared, resume: true });
    resumeAfterSignIn.current = true;
    setOpen(false);
    navigate('/public/auth', { state: { from: { pathname: location.pathname, search: location.search } } });
  };

  const reserve = async () => {
    if (!selected || busy) return;
    if (!signedIn) { signInToBook(); return; }
    setBusy(true);
    try {
      // The server checks the guest token, availability and the price again; its total is the one that counts.
      const response = await api.post(`/public/${propertyCode}/reservations`, { roomTypeId: selected.id, checkInDate: dates.checkIn, checkOutDate: dates.checkOut }, { skipErrorToast: true });
      const booking = response.data.data;
      const checkout = `/public/${propertyCode}/book/${selected.id}?checkIn=${dates.checkIn}&checkOut=${dates.checkOut}`;
      // The checkout page reuses this booking instead of creating a second one.
      const bookingKey = checkoutBookingKey({ propertyCode, roomTypeId: selected.id, checkIn: dates.checkIn, checkOut: dates.checkOut, guestId });
      try { sessionStorage.setItem(`checkout-booking:${bookingKey}`, JSON.stringify({ key: bookingKey, reservationId: booking.reservationId, totalAmount: Number(booking.totalAmount) })); } catch { /* Storage is optional. */ }
      setPrepared({ ...booking, roomName: selected.name, roomTypeId: selected.id, estimatedTotalGhs: selected.estimatedTotalGhs, checkIn: dates.checkIn, checkOut: dates.checkOut, checkout });
      setPayment({ status: 'unpaid' });
      setSelected(null);
      setOptions([]); // the counts shown before are out of date once a room is held
      say(`Your booking is prepared and the room is held for 10 minutes. Please check the total from the hotel's booking system below, then tap Pay now.`);
    } catch (error) {
      if (error.response?.status === 401) { setServerSignedIn(false); say('Your sign-in has ended. Please sign in again to prepare the booking; your room and dates are kept.'); }
      else { say(error.response?.data?.message || 'Could not reserve this room. Please try the normal booking page.'); setSelected(null); }
    } finally { setBusy(false); }
  };

  const refreshPayment = async () => {
    if (!prepared || busy) return;
    setBusy(true);
    try { setPayment(await checkPayment(prepared.reservationId)); }
    catch (error) {
      if (error.response?.status === 404) { setPrepared(null); setPayment(null); say('I could not find that booking for your account. Open My Reservations to see your bookings.'); }
      else say('Could not check payment status right now. Please try again in a moment.');
    } finally { setBusy(false); }
  };

  const startOver = () => { setPrepared(null); setPayment(null); say('No problem. Tell me your dates and I will check which rooms are available now.'); };

  const showBookings = async () => {
    if (!guestId) { say('Please sign in as a guest to see your bookings here.'); return; }
    setBusy(true);
    try {
      const response = await api.get('/ai/hotel/reservations', { params: { propertyCode }, skipErrorToast: true });
      setBookings(response.data.data);
      setBookingStatuses({});
      say(response.data.data.length ? 'Here are your recent reservations with this hotel.' : 'You have no online reservations with this hotel yet. Tell me your dates and I can check available rooms.');
    } catch (error) {
      if (error.response?.status === 401) setServerSignedIn(false);
      say('Please sign in as a guest to see your bookings here.');
    } finally { setBusy(false); }
  };

  const checkBooking = async reservationId => {
    setBookingStatuses(items => ({ ...items, [reservationId]: { loading: true } }));
    try { const result = await checkPayment(reservationId); setBookingStatuses(items => ({ ...items, [reservationId]: { result } })); }
    catch { setBookingStatuses(items => ({ ...items, [reservationId]: { error: true } })); }
  };

  const goTo = path => { setOpen(false); navigate(path); };

  if (!enabled) return null;
  const guidance = payment ? paymentGuidance(payment) : null;
  return <>
    {!open && <button type="button" onClick={() => setOpen(true)} className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-40 flex min-h-11 items-center gap-2 rounded-full bg-primary-700 px-5 text-sm font-bold text-white shadow-xl hover:bg-primary-800" aria-label={kind === 'sales' ? 'Ask HideOut24' : 'Ask this hotel'}><MessageCircle size={18} /> {history.length ? 'Continue chat' : 'Need help?'}</button>}
    {open && createPortal(<div role={wide ? 'region' : 'dialog'} aria-modal={wide ? undefined : 'true'} aria-label={kind === 'sales' ? 'HideOut24 assistant' : 'Hotel assistant'} className="fixed bottom-[max(.75rem,env(safe-area-inset-bottom))] right-3 z-[80] w-[calc(100%-1.5rem)] max-w-sm sm:bottom-5 sm:right-5" onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false); }}>
      <section className="flex h-[min(34rem,75dvh)] max-h-[calc(100dvh-2rem)] w-full flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-2xl">
        <header className="flex min-h-14 shrink-0 items-center justify-between border-b border-border px-4"><div><h2 className="font-bold text-text">{kind === 'sales' ? 'Ask HideOut24' : hotelName || 'Hotel receptionist'}</h2><p className="text-xs text-text-muted">AI assistant · {hotel ? (signedIn ? 'Signed in · ready to book' : 'Browsing as a visitor') : 'Here to help'}</p></div><button type="button" onClick={() => setOpen(false)} className="flex min-h-11 min-w-11 items-center justify-center rounded-lg" aria-label="Close chat"><X size={20} /></button></header>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
          <p className="max-w-[90%] rounded-2xl bg-primary-50 p-3 text-sm text-text">{kind === 'sales' ? 'Hi! Welcome to HideOut24. I can help you explore easier hotel management and direct online bookings. What would you like to know?' : `Welcome to ${hotelName || 'our hotel'}! I can help with rooms, facilities, policies and bookings. What can I help you with?`}</p>
          {kind === 'sales' && history.length === 0 && <div className="flex flex-wrap gap-2">{['How would HideOut24 work in my hotel?', 'How do guests book and pay online?', 'Which plan fits my hotel?', 'How do I get started?'].map(starter => <button key={starter} type="button" onClick={() => send(null, starter)} disabled={busy} className="min-h-11 rounded-xl border border-primary-200 px-3 py-2 text-left text-xs font-medium text-primary-800 hover:bg-primary-50 disabled:opacity-50">{starter}</button>)}</div>}
          {hotel && history.length === 0 && <div className="flex flex-wrap gap-2">{['What facilities do you have?', 'Which room would suit me?', 'Do you have rooms this weekend?', 'What is your cancellation policy?'].map(starter => <button key={starter} type="button" onClick={() => send(null, starter)} disabled={busy} className="min-h-11 rounded-xl border border-primary-200 px-3 py-2 text-left text-xs font-medium text-primary-800 hover:bg-primary-50 disabled:opacity-50">{starter}</button>)}</div>}
          {history.map((item, index) => <div key={index} className={`max-w-[90%] break-words rounded-2xl p-3 text-sm ${item.role === 'user' ? 'ml-auto whitespace-pre-wrap bg-primary-700 text-white' : 'bg-secondary-50 text-text'}`}>{item.role === 'assistant' ? <Suspense fallback={<p className="text-text-muted">Loading reply…</p>}><ReactMarkdown components={{ a: ({ children }) => <span>{children}</span>, p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>, ul: ({ children }) => <ul className="ml-4 list-disc space-y-1">{children}</ul>, ol: ({ children }) => <ol className="ml-4 list-decimal space-y-1">{children}</ol> }}>{item.content}</ReactMarkdown></Suspense> : item.content}</div>)}
          {options.length > 0 && (!prepared || paymentFinal) && <div className="space-y-2"><p className="text-xs font-semibold text-text-muted">{dates.checkIn && dates.checkOut ? `Available ${dates.checkIn} to ${dates.checkOut} · live check` : 'Room types and nightly rates · tell me your dates to check availability'}</p>{options.map(room => <div key={room.id} className="rounded-xl border border-border p-3 text-sm"><strong>{room.name}</strong>{room.maxOccupancy && <p className="text-text-muted">Up to {room.maxOccupancy} guests</p>}<p className="text-text-muted">{room.amenities?.join(' · ')}</p><p className="font-semibold text-primary-800">{ghs(room.nightlyGhs)} per night{room.available != null ? ` · ${room.available} available now` : ' · availability needs dates'}</p>{room.estimatedTotalGhs != null && <p className="text-text-muted">Estimated total incl. tax: {ghs(room.estimatedTotalGhs)}</p>}{room.available > 0 && <button type="button" onClick={() => setSelected(room)} className={`mt-2 ${buttonPrimary}`}>Choose room</button>}</div>)}</div>}
          {selected && !prepared && <div className="rounded-xl border border-primary-200 bg-primary-50 p-3 text-sm">
            <strong>Review your booking</strong>
            <dl className="mt-1 space-y-0.5"><div><dt className="inline text-text-muted">Room: </dt><dd className="inline font-semibold">{selected.name}</dd></div><div><dt className="inline text-text-muted">Dates: </dt><dd className="inline">{dates.checkIn} to {dates.checkOut}</dd></div>{selected.maxOccupancy && <div><dt className="inline text-text-muted">Sleeps: </dt><dd className="inline">up to {selected.maxOccupancy} guests</dd></div>}{selected.estimatedTotalGhs != null && <div><dt className="inline text-text-muted">Estimated total: </dt><dd className="inline">{ghs(selected.estimatedTotalGhs)} <span className="text-xs text-text-muted">(estimate)</span></dd></div>}</dl>
            <p className="mt-2 text-xs text-text-muted">This is an estimate. The hotel's booking system checks availability again and calculates the exact total when the booking is prepared; you will see that total before paying. The room is then held for 10 minutes while you pay.</p>
            {signedIn
              ? <div className="mt-2 flex gap-2"><button type="button" disabled={busy || !dates.checkIn || !dates.checkOut} onClick={reserve} className={buttonPrimary}>Prepare booking</button><button type="button" onClick={() => setSelected(null)} className="min-h-11 px-3">Cancel</button></div>
              : <><p className="mt-2 font-semibold">Please sign in to prepare this booking. Your room and dates are kept.</p><div className="mt-2 flex gap-2"><button type="button" onClick={signInToBook} className={buttonPrimary}>Sign in to book</button><button type="button" onClick={() => setSelected(null)} className="min-h-11 px-3">Cancel</button></div></>}
          </div>}
          {prepared && <div className={`rounded-xl border p-3 text-sm ${guidance ? toneClass[guidance.tone] : toneClass.success}`}>
            <strong>Booking prepared — {prepared.roomName}</strong>
            <p>{prepared.checkIn} to {prepared.checkOut}</p>
            <p>Confirmation code: <strong className="tracking-wider">{prepared.confirmationCode}</strong></p>
            <p>Total confirmed by the hotel's booking system: <strong>{ghs(prepared.totalAmount)}</strong></p>
            {prepared.estimatedTotalGhs != null && Math.abs(Number(prepared.estimatedTotalGhs) - Number(prepared.totalAmount)) >= 0.01 && <p className="text-xs text-text-muted">This replaces the earlier estimate of {ghs(prepared.estimatedTotalGhs)}.</p>}
            {guidance && <p className="mt-2"><strong>{guidance.title}.</strong> {guidance.text}</p>}
            {!guidance && <p className="text-text-muted">Your room is held for 10 minutes. Pay now, or retry from My Reservations if payment does not go through.</p>}
            <div className="mt-2 flex flex-wrap gap-2">
              {(!guidance || guidance.canPay) && <button type="button" onClick={() => goTo(`${prepared.checkout}&pay=1`)} className={buttonPrimary}>Pay now</button>}
              {guidance?.canCheck && <button type="button" disabled={busy} onClick={refreshPayment} className={buttonSecondary}>Check payment status</button>}
              {guidance?.final && payment?.status === 'released' && <button type="button" onClick={startOver} className={buttonSecondary}>Find another room</button>}
              <button type="button" onClick={() => goTo(`/public/reservations?booking=${prepared.reservationId}`)} className={buttonSecondary}>View in My Reservations</button>
            </div>
          </div>}
          {pricing && <div className="rounded-xl border border-border bg-primary-50 p-3 text-sm"><strong>Current plans</strong>{pricing.plans.map(plan => <p key={plan.name}>{plan.name}: GHS {Number(plan.monthlyPriceGhs).toFixed(2)}/month · up to {plan.rooms} rooms, {plan.staff} staff</p>)}{pricing.custom && <p>Custom: GHS {Number(pricing.custom.baseFee).toFixed(2)} base + GHS {Number(pricing.custom.perRoom).toFixed(2)}/room + GHS {Number(pricing.custom.perStaff).toFixed(2)}/staff monthly</p>}{pricing.trial && <p>Free trial: {pricing.trial.days} days · up to {pricing.trial.rooms} rooms and {pricing.trial.staff} staff</p>}</div>}
          {links.length > 0 && <div className="flex flex-wrap gap-2">{links.filter(link => /^(\/|https:\/\/www\.google\.com\/maps\/|https:\/\/wa\.me\/|tel:|mailto:)/.test(link.href)).map(link => <a key={link.href} href={link.href} target={link.href.startsWith('https:') ? '_blank' : undefined} rel={link.href.startsWith('https:') ? 'noopener noreferrer' : undefined} onClick={() => followLink(link.href)} className="inline-flex min-h-11 items-center rounded-xl border border-primary-200 px-3 text-sm font-semibold text-primary-800">{link.label}</a>)}</div>}
          {hotel && !signedIn && lastIntent === 'booking' && !selected && <div className="rounded-xl border border-border p-3 text-sm"><p>You can explore rooms and prices now. Signing in is needed before a booking can be prepared.</p><button type="button" onClick={signInToBook} className={`mt-2 ${buttonSecondary}`}>Sign in to book</button></div>}
          {hotel && lastIntent === 'booking' && options.length === 0 && <a href={`/public/${propertyCode}`} onClick={() => setOpen(false)} className="inline-flex min-h-11 items-center rounded-xl border border-primary-200 px-3 text-sm font-semibold text-primary-800">Browse rooms & booking</a>}
          {hotel && lastIntent === 'payment' && <div className="flex flex-wrap gap-2">{signedIn ? <button type="button" disabled={busy} onClick={showBookings} className="min-h-11 rounded-xl border border-primary-200 px-3 text-sm font-semibold text-primary-800 disabled:opacity-50">Check my bookings</button> : <button type="button" onClick={signInToBook} className="min-h-11 rounded-xl border border-primary-200 px-3 text-sm font-semibold text-primary-800">Sign in to see bookings</button>}<button type="button" onClick={() => goTo('/public/reservations')} className="min-h-11 rounded-xl border border-primary-200 px-3 text-sm font-semibold text-primary-800">Reservations & payment</button></div>}
          {bookings?.map(booking => {
            const state = bookingStatuses[booking.reservationId];
            const check = state?.result ? paymentGuidance(state.result) : null;
            const payable = ['Pending', 'Confirmed'].includes(booking.status) && booking.balanceDue > 0 && (!check || check.canPay);
            return <div key={booking.reservationId} className="rounded-xl border border-border p-3 text-sm">
              <strong className="tracking-wider">{booking.confirmationCode}</strong>
              {booking.reservationRooms?.[0]?.roomTypeNameSnapshot && <p>{booking.reservationRooms.map(room => room.roomTypeNameSnapshot).join(', ')}</p>}
              <p>{booking.status} · {new Date(booking.checkInDate).toLocaleDateString()} to {new Date(booking.checkOutDate).toLocaleDateString()}</p>
              <p>{ghs(booking.amountPaid)} paid of {ghs(booking.totalAmount)}{booking.balanceDue > 0 ? ` · balance ${ghs(booking.balanceDue)}` : ''}</p>
              {check && <p className="mt-1"><strong>{check.title}.</strong> {check.text}</p>}
              {state?.error && <p className="mt-1 text-danger-700">Could not check the status right now. Try again shortly.</p>}
              <div className="mt-2 flex flex-wrap gap-2">
                {['Pending', 'Confirmed'].includes(booking.status) && <button type="button" disabled={state?.loading} onClick={() => checkBooking(booking.reservationId)} className={buttonSecondary}>{state?.loading ? 'Checking…' : 'Check payment status'}</button>}
                {payable && <button type="button" onClick={() => goTo(`/public/reservations?booking=${booking.reservationId}&pay=1`)} className={buttonPrimary}>Pay balance</button>}
                <button type="button" onClick={() => goTo(`/public/reservations?booking=${booking.reservationId}`)} className={buttonSecondary}>View booking</button>
              </div>
            </div>;
          })}
          {bookings?.length === 0 && <a href={`/public/${propertyCode}`} onClick={() => setOpen(false)} className="inline-flex min-h-11 items-center rounded-xl border border-primary-200 px-3 text-sm font-semibold text-primary-800">Browse rooms</a>}
          {busy && <p className="text-sm text-text-muted">Checking…</p>}
          <div ref={end} />
        </div>
        <form onSubmit={send} className="flex shrink-0 gap-2 border-t border-border p-3 pb-[max(.75rem,env(safe-area-inset-bottom))]"><input aria-label="Your question" value={message} maxLength={600} onChange={e => setMessage(e.target.value)} placeholder="Ask a question…" className="min-h-11 min-w-0 flex-1 rounded-xl border border-border px-3 text-sm text-text" /><button type="submit" disabled={busy || !message.trim()} className="flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-primary-700 text-white disabled:opacity-50" aria-label="Send question"><Send size={18} /></button></form>
        {kind === 'sales' && <p className="shrink-0 px-4 pb-2 text-center text-xs text-text-muted"><a href="/#pricing" onClick={() => followLink('/#pricing')} className="inline-flex min-h-11 items-center underline">Plans</a> · <a href="/register-your-hotel" onClick={() => followLink('/register-your-hotel')} className="inline-flex min-h-11 items-center underline">Start free trial</a> · <a href="https://wa.me/233540883880?text=Hello%20HideOut24%2C%20I%20want%20to%20set%20up%20online%20booking%20for%20my%20hotel%20or%20guest%20house." target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center underline">Talk to us</a></p>}
      </section>
    </div>, document.body)}
  </>;
}

export function AiChatForPage() {
  const location = useLocation();
  const website = useHotelWebsite();
  const hotelPath = location.pathname.match(/^\/public\/([^/]+)/);
  const propertyCode = website?.propertyCode || (hotelPath && !['auth', 'reservations', 'profile'].includes(hotelPath[1]) ? hotelPath[1] : null);
  // The marketing bot follows the owner from the landing page to the For Hotels page, keeping the conversation.
  if (['/', '/for-hotels'].includes(location.pathname) && !website) return <AiChat key="sales" kind="sales" />;
  if (propertyCode && (website || hotelPath)) return <AiChat key={`hotel-${propertyCode}`} kind="hotel" propertyCode={propertyCode} />;
  return null;
}
