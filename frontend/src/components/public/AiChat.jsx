import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { MessageCircle, Send, X } from 'lucide-react';
import api from '../../lib/axios';
import { useHotelWebsite } from '../../lib/hotelWebsite';

/** Lock body scroll on mobile when the chatbot is open. Handles iOS position:fixed trick. */
function useLockBodyScroll(locked) {
  useEffect(() => {
    if (!locked) return;
    const isMobile = window.innerWidth < 768;
    if (!isMobile) return;

    const scrollY = window.scrollY;
    const originalOverflow = document.body.style.overflow;
    const originalPosition = document.body.style.position;
    const originalTop = document.body.style.top;
    const originalWidth = document.body.style.width;

    document.body.style.overflow = 'hidden';
    // iOS: position:fixed + top prevents rubber-band bounce from scrolling the body
    document.body.style.position = 'fixed';
    document.body.style.top = `-${scrollY}px`;
    document.body.style.width = '100%';

    return () => {
      document.body.style.overflow = originalOverflow;
      document.body.style.position = originalPosition;
      document.body.style.top = originalTop;
      document.body.style.width = originalWidth;
      window.scrollTo(0, scrollY);
    };
  }, [locked]);
}

const ReactMarkdown = lazy(() => import('react-markdown'));

export default function AiChat({ kind, propertyCode }) {
  const navigate = useNavigate();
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
  const [busy, setBusy] = useState(false);
  const end = useRef(null);

  // Prevent background scroll on mobile while chatbot is open
  useLockBodyScroll(open);

  useEffect(() => {
    let active = true;
    api.get('/ai/status', { params: { propertyCode }, skipErrorToast: true }).then(response => {
      if (active) { setEnabled(Boolean(response.data.data[kind])); if (response.data.data.hotelName) setHotelName(response.data.data.hotelName); }
    }).catch(() => {});
    return () => { active = false; };
  }, [kind, propertyCode]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [history, open]);
  const send = async (event, starter) => {
    event?.preventDefault();
    const question = (starter || message).trim();
    if (!question || busy) return;
    setMessage(''); setBusy(true); setOptions([]); setLinks([]); setPricing(null); setSelected(null);
    const previous = history.slice(-8);
    setHistory(items => [...items, { role: 'user', content: question }]);
    try {
      const response = await api.post(`/ai/${kind}`, { message: question, history: previous, propertyCode, ...dates }, { skipErrorToast: true, timeout: 30000 });
      setHistory(items => [...items, { role: 'assistant', content: response.data.data.answer }]);
      setOptions(response.data.data.options || []);
      setLinks(response.data.data.links || []);
      setPricing(response.data.data.pricing || null);
      if (kind === 'hotel') {
        setDates(response.data.data.stay || { checkIn: '', checkOut: '' });
        setHotelName(response.data.data.hotelName || hotelName);
        setLastIntent(/\b(?:existing|my|previous)\s+(?:booking|reservation)|\b(?:payment|pay|paid)\b/i.test(question) ? 'payment' : /\b(?:book\w*|reserv\w*|rooms?|availab\w*|stay|nights?)\b/i.test(question) || response.data.data.options?.length ? 'booking' : '');
      }
    } catch (error) {
      setHistory(items => [...items, { role: 'assistant', content: error.response?.data?.message || 'I cannot answer right now. Please use the regular website.' }]);
    } finally { setBusy(false); }
  };
  const reserve = async () => {
    if (!selected || busy) return;
    const checkout = `/public/${propertyCode}/book/${selected.id}?checkIn=${dates.checkIn}&checkOut=${dates.checkOut}`;
    let guest;
    try { guest = JSON.parse(localStorage.getItem('guestInfo') || 'null'); } catch { guest = null; }
    if (!localStorage.getItem('guestToken') || !guest?.platformGuestId) { setOpen(false); navigate(checkout); return; }
    setBusy(true);
    try {
      const response = await api.post(`/public/${propertyCode}/reservations`, { roomTypeId: selected.id, checkInDate: dates.checkIn, checkOutDate: dates.checkOut }, { skipErrorToast: true });
      const bookingKey = `${propertyCode}:${selected.id}:${dates.checkIn}:${dates.checkOut}:${guest.platformGuestId}`;
      try { sessionStorage.setItem(`checkout-booking:${bookingKey}`, JSON.stringify({ key: bookingKey, reservationId: response.data.data.reservationId }));
        setOpen(false); navigate(checkout);
      } catch { setOpen(false); navigate('/public/reservations'); }
    } catch (error) {
      setHistory(items => [...items, { role: 'assistant', content: error.response?.data?.message || 'Could not reserve this room. Please try the normal booking page.' }]);
      setSelected(null);
    } finally { setBusy(false); }
  };
  const showBookings = async () => {
    const guestToken = localStorage.getItem('guestToken');
    if (!guestToken) { setHistory(items => [...items, { role: 'assistant', content: 'Please sign in as a guest, then open My reservations to view your booking details.' }]); return; }
    setBusy(true);
    try {
      const response = await api.get('/ai/hotel/reservations', { params: { propertyCode }, headers: { Authorization: `Bearer ${guestToken}` }, skipErrorToast: true });
      setBookings(response.data.data);
      setHistory(items => [...items, { role: 'assistant', content: response.data.data.length ? 'Here are your recent reservations with this hotel.' : 'I could not find any online reservations for your account at this hotel.' }]);
    } catch { setHistory(items => [...items, { role: 'assistant', content: 'Please sign in as a guest and open My reservations to view your booking details.' }]); }
    finally { setBusy(false); }
  };
  if (!enabled) return null;
  return <>
    {!open && <button type="button" onClick={() => setOpen(true)} className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-40 flex min-h-11 items-center gap-2 rounded-full bg-primary-700 px-5 text-sm font-bold text-white shadow-xl hover:bg-primary-800" aria-label={kind === 'sales' ? 'Ask HideOut24' : 'Ask this hotel'}><MessageCircle size={18} /> Ask us</button>}
    {open && createPortal(<div role="region" aria-label={kind === 'sales' ? 'HideOut24 assistant' : 'Hotel assistant'} className="fixed bottom-[max(.75rem,env(safe-area-inset-bottom))] right-3 z-[80] w-[calc(100%-1.5rem)] max-w-sm sm:bottom-5 sm:right-5" onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false); }}>
      <section className="flex h-[min(34rem,75dvh)] max-h-[calc(100dvh-2rem)] w-full flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-2xl">
        <header className="flex min-h-14 shrink-0 items-center justify-between border-b border-border px-4"><div><h2 className="font-bold text-text">{kind === 'sales' ? 'Ask HideOut24' : hotelName || 'Hotel receptionist'}</h2><p className="text-xs text-text-muted">AI assistant · Here to help</p></div><button type="button" onClick={() => setOpen(false)} className="flex min-h-11 min-w-11 items-center justify-center rounded-lg" aria-label="Close chat"><X size={20} /></button></header>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite"><p className="max-w-[90%] rounded-2xl bg-primary-50 p-3 text-sm text-text">{kind === 'sales' ? 'Hi! Welcome to HideOut24. I can help you explore easier hotel management and direct online bookings. What would you like to know?' : `Welcome to ${hotelName || 'our hotel'}! I can help with rooms, facilities, policies and bookings. What can I help you with?`}</p>{kind === 'sales' && history.length === 0 && <div className="flex flex-wrap gap-2">{['How can HideOut24 help my hotel?', 'What features are included?', 'How do I get started?', 'Help me choose a plan'].map(starter => <button key={starter} type="button" onClick={() => send(null, starter)} disabled={busy} className="min-h-11 rounded-xl border border-primary-200 px-3 py-2 text-left text-xs font-medium text-primary-800 hover:bg-primary-50 disabled:opacity-50">{starter}</button>)}</div>}{kind === 'hotel' && history.length === 0 && <div className="flex flex-wrap gap-2">{['What facilities do you have?', 'Which room would suit me?', 'Do you have rooms this weekend?', 'What is your cancellation policy?'].map(starter => <button key={starter} type="button" onClick={() => send(null, starter)} disabled={busy} className="min-h-11 rounded-xl border border-primary-200 px-3 py-2 text-left text-xs font-medium text-primary-800 hover:bg-primary-50 disabled:opacity-50">{starter}</button>)}</div>}{history.map((item, index) => <div key={index} className={`max-w-[90%] break-words rounded-2xl p-3 text-sm ${item.role === 'user' ? 'ml-auto whitespace-pre-wrap bg-primary-700 text-white' : 'bg-secondary-50 text-text'}`}>{item.role === 'assistant' ? <Suspense fallback={<p className="text-text-muted">Loading reply…</p>}><ReactMarkdown components={{ a: ({ children }) => <span>{children}</span>, p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>, ul: ({ children }) => <ul className="ml-4 list-disc space-y-1">{children}</ul>, ol: ({ children }) => <ol className="ml-4 list-decimal space-y-1">{children}</ol> }}>{item.content}</ReactMarkdown></Suspense> : item.content}</div>)}{options.length > 0 && <div className="space-y-2"><p className="text-xs font-semibold text-text-muted">{dates.checkIn && dates.checkOut ? 'Available for your selected dates · live check' : 'Room types and nightly rates · choose dates to check availability'}</p>{options.map(room => <div key={room.id} className="rounded-xl border border-border p-3 text-sm"><strong>{room.name}</strong>{room.maxOccupancy && <p className="text-text-muted">Up to {room.maxOccupancy} guests</p>}<p className="text-text-muted">{room.amenities?.join(' · ')}</p><p className="font-semibold text-primary-800">GHS {Number(room.nightlyGhs).toFixed(2)} per night{room.available != null ? ` · ${room.available} available now` : ' · availability needs dates'}</p>{room.estimatedTotalGhs != null && <p className="text-text-muted">Estimated total: GHS {Number(room.estimatedTotalGhs).toFixed(2)}</p>}{room.available > 0 && <button type="button" onClick={() => setSelected(room)} className="mt-2 min-h-11 rounded-lg bg-primary-700 px-4 font-semibold text-white">Choose room</button>}</div>)}</div>}{selected && <div className="rounded-xl border border-primary-200 bg-primary-50 p-3 text-sm"><strong>Confirm {selected.name}</strong><p>{dates.checkIn} to {dates.checkOut} · estimated GHS {Number(selected.estimatedTotalGhs).toFixed(2)}. The booking service checks availability and final total again. A room is held for 10 minutes while you pay.</p><div className="mt-2 flex gap-2"><button type="button" disabled={busy} onClick={reserve} className="min-h-11 rounded-lg bg-primary-700 px-4 font-semibold text-white disabled:opacity-50">Continue to booking</button><button type="button" onClick={() => setSelected(null)} className="min-h-11 px-3">Cancel</button></div></div>}{pricing && <div className="rounded-xl border border-border bg-primary-50 p-3 text-sm"><strong>Current plans</strong>{pricing.plans.map(plan => <p key={plan.name}>{plan.name}: GHS {Number(plan.monthlyPriceGhs).toFixed(2)}/month · up to {plan.rooms} rooms, {plan.staff} staff</p>)}{pricing.custom && <p>Custom: GHS {Number(pricing.custom.baseFee).toFixed(2)} base + GHS {Number(pricing.custom.perRoom).toFixed(2)}/room + GHS {Number(pricing.custom.perStaff).toFixed(2)}/staff monthly</p>}{pricing.trial && <p>Free trial: {pricing.trial.days} days · up to {pricing.trial.rooms} rooms and {pricing.trial.staff} staff</p>}</div>}{links.length > 0 && <div className="flex flex-wrap gap-2">{links.filter(link => /^(\/|https:\/\/www\.google\.com\/maps\/|https:\/\/wa\.me\/|tel:|mailto:)/.test(link.href)).map(link => <a key={link.href} href={link.href} target={link.href.startsWith('https:') ? '_blank' : undefined} rel={link.href.startsWith('https:') ? 'noopener noreferrer' : undefined} onClick={() => { if (link.href.startsWith('/')) setOpen(false); }} className="inline-flex min-h-11 items-center rounded-xl border border-primary-200 px-3 text-sm font-semibold text-primary-800">{link.label}</a>)}</div>}{kind === 'hotel' && lastIntent === 'booking' && options.length === 0 && <a href={`/public/${propertyCode}`} onClick={() => setOpen(false)} className="inline-flex min-h-11 items-center rounded-xl border border-primary-200 px-3 text-sm font-semibold text-primary-800">Browse rooms & booking</a>}{kind === 'hotel' && lastIntent === 'payment' && <div className="flex flex-wrap gap-2"><button type="button" onClick={() => { setOpen(false); showBookings(); }} className="min-h-11 rounded-xl border border-primary-200 px-3 text-sm font-semibold text-primary-800">Check my bookings</button><a href="/public/reservations" onClick={() => setOpen(false)} className="inline-flex min-h-11 items-center rounded-xl border border-primary-200 px-3 text-sm font-semibold text-primary-800">Reservations & payment</a></div>}{bookings?.map(booking => <div key={booking.reservationId} className="rounded-xl border border-border p-3 text-sm"><strong>{booking.confirmationCode}</strong><p>{booking.status} · {new Date(booking.checkInDate).toLocaleDateString()} to {new Date(booking.checkOutDate).toLocaleDateString()}</p><p>GHS {booking.amountPaid.toFixed(2)} paid of GHS {booking.totalAmount.toFixed(2)}</p></div>)}{busy && <p className="text-sm text-text-muted">Checking…</p>}<div ref={end} /></div>
        <form onSubmit={send} className="flex shrink-0 gap-2 border-t border-border p-3 pb-[max(.75rem,env(safe-area-inset-bottom))]"><input aria-label="Your question" value={message} maxLength={600} onChange={e => setMessage(e.target.value)} placeholder="Ask a question…" className="min-h-11 min-w-0 flex-1 rounded-xl border border-border px-3 text-sm text-text" /><button type="submit" disabled={busy || !message.trim()} className="flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-primary-700 text-white disabled:opacity-50" aria-label="Send question"><Send size={18} /></button></form>
        {kind === 'sales' && <p className="shrink-0 px-4 pb-2 text-center text-xs text-text-muted">Explore <a href="#pricing" onClick={() => setOpen(false)} className="inline-flex min-h-11 items-center underline">plans</a> · <a href="/register-your-hotel" onClick={() => setOpen(false)} className="inline-flex min-h-11 items-center underline">Getting started</a></p>}
      </section>
    </div>, document.body)}
  </>;
}

export function AiChatForPage() {
  const location = useLocation();
  const website = useHotelWebsite();
  const hotelPath = location.pathname.match(/^\/public\/([^/]+)/);
  const propertyCode = website?.propertyCode || (hotelPath && !['auth', 'reservations', 'profile'].includes(hotelPath[1]) ? hotelPath[1] : null);
  if (location.pathname === '/' && !website) return <AiChat key="sales" kind="sales" />;
  if (propertyCode && (website || hotelPath)) return <AiChat key={`hotel-${propertyCode}`} kind="hotel" propertyCode={propertyCode} />;
  return null;
}