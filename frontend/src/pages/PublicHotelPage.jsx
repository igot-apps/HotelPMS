import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { addDays, defaultToday } from '../lib/period';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight, BedDouble, Calendar, Check, ChevronLeft, ChevronRight, Clock, ExternalLink, Mail, MapPin,
  MessageCircle, Phone, ShieldCheck, Smartphone, Users,
} from 'lucide-react';
import api from '../lib/axios';
import PublicNavbar from '../components/public/PublicNavbar';
import BackButton from '../components/ui/BackButton';
import { useHotelWebsite } from '../lib/hotelWebsite';
import { publicImageSrc } from '../lib/publicImages';
import StayNights from '../components/ui/StayNights';
import NightsStepper from '../components/public/NightsStepper';
import useReveal from '../hooks/useReveal';
import './landing.css';

// Helper to fetch property data
const fetchProperty = async (propertyCode) => {
  const res = await api.get(`/public/${propertyCode}`);
  return res.data.data;
};

// Helper to fetch rooms with pagination
const fetchRooms = async ({ propertyCode, checkIn, checkOut, page }) => {
  let url = `/public/${propertyCode}/room-types?page=${page}&limit=6`;
  if (checkIn && checkOut) {
    url += `&checkIn=${checkIn}&checkOut=${checkOut}`;
  }
  const res = await api.get(url);
  return res.data;
};

const toWhatsAppNumber = (phone) => {
  const digits = String(phone ?? '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.startsWith('0') ? `233${digits.slice(1)}` : digits.startsWith('233') ? digits : `233${digits}`;
};

export default function PublicHotelPage() {
  const hotelWebsite = useHotelWebsite(); // on a hotel's own domain there is no hotel list to go back to
  const { propertyCode } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const roomResultsRef = useRef(null);

// 🌟 Smart Date Initialization (Prevent past dates)
const today = defaultToday(); // hotel today (server time once known)
const tomorrow = addDays(today, 1);
// Discovery, availability, and checkout share the same stay dates in the URL.
const checkIn = searchParams.get('checkIn') ?? today;
const checkOut = searchParams.get('checkOut') ?? tomorrow;
const updateStayDate = (field, value) => {
  setSearchParams(current => {
    const next = new URLSearchParams(current);
    next.set('checkIn', field === 'checkIn' ? value : checkIn);
    next.set('checkOut', field === 'checkOut' ? value : checkOut);
    return next;
  }, { replace: true });
};
const isStayDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '')
  && Number.isFinite(new Date(`${value}T00:00:00Z`).getTime())
  && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const [currentPage, setCurrentPage] = useState(1);
const [activePhoto, setActivePhoto] = useState(0);
const hasPickedDates = Boolean(searchParams.get('checkIn') && searchParams.get('checkOut'));
const hasInvalidDates = !isStayDate(checkIn) || !isStayDate(checkOut) || checkOut <= checkIn;
const earliestDeparture = isStayDate(checkIn) ? new Date(new Date(`${checkIn}T00:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10) : tomorrow.toISOString().slice(0, 10);
const formatStayDate = value => isStayDate(value) ? new Date(`${value}T00:00:00Z`).toLocaleDateString('en-GH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : 'Choose date';

  // Reset to page 1 whenever dates change
  useEffect(() => {
    setCurrentPage(1);
  }, [checkIn, checkOut]);

  // Queries
  const { data: property, isLoading: isLoadingProp, error: propError } = useQuery({
    queryKey: ['publicProperty', propertyCode],
    queryFn: () => fetchProperty(propertyCode),
  });

  // Start each hotel visit at its gallery, including after the loading screen.
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [propertyCode, isLoadingProp]);

  const { data: roomsResponse, isLoading: isLoadingRooms } = useQuery({
    queryKey: ['publicRooms', propertyCode, checkIn, checkOut, currentPage],
    queryFn: () => fetchRooms({ propertyCode, checkIn, checkOut, page: currentPage }),
    enabled: !!property && property.onlineBookingAvailable !== false && !hasInvalidDates,
  });

  const rooms = roomsResponse?.data || [];
  const pagination = roomsResponse?.pagination || { page: 1, totalPages: 1, total: 0 };
  const pageRef = useReveal(property?.propertyCode);
  const photoCount = [...new Set([property?.coverImage, ...(Array.isArray(property?.galleryImages) ? property.galleryImages : [])].filter(Boolean))].slice(0, 3).length;

  // Hero photos change on their own every few seconds (not for visitors who turn off motion).
  useEffect(() => {
    if (photoCount < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const timer = setInterval(() => setActivePhoto(index => (index + 1) % photoCount), 6500);
    return () => clearInterval(timer);
  }, [photoCount]);

  const handleSearch = (e) => {
    e.preventDefault();
    if (hasInvalidDates) return;
    setSearchParams(current => {
      const next = new URLSearchParams(current);
      next.set('checkIn', checkIn);
      next.set('checkOut', checkOut);
      return next;
    }, { replace: true });
    roomResultsRef.current?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      block: 'start',
    });
  };

  const handleBookNow = (roomTypeId) => {
    navigate(`/public/${propertyCode}/book/${roomTypeId}?checkIn=${checkIn}&checkOut=${checkOut}`);
  };

  // 🌟 Skeleton Loader for a premium feel
  if (isLoadingProp) {
    return (
      <div className="min-h-screen bg-background">
        <PublicNavbar />
        <div className="max-w-5xl mx-auto px-4 py-12 space-y-8 animate-pulse">
          <div className="h-[400px] bg-secondary-100 rounded-2xl" />
          <div className="h-24 bg-surface rounded-xl border border-border" />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="space-y-6">
              <div className="h-40 bg-surface rounded-xl border border-border" />
              <div className="h-32 bg-surface rounded-xl border border-border" />
            </div>
            <div className="lg:col-span-2 space-y-4">
              <div className="h-64 bg-surface rounded-xl border border-border" />
              <div className="h-64 bg-surface rounded-xl border border-border" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (propError || !property) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background text-center p-6">
        <div className="w-16 h-16 bg-danger-50 rounded-full flex items-center justify-center mb-4">
          <MapPin size={32} className="text-danger-600" />
        </div>
        <h1 className="text-2xl font-bold text-text mb-2">Hotel Not Found</h1>
        <p className="text-text-muted max-w-md mb-6">This hotel may not exist, has been removed, or has temporarily disabled online bookings.</p>
        <button onClick={() => navigate('/')} className="min-h-11 rounded-lg bg-primary-600 px-6 py-2.5 font-semibold text-text-inverted transition hover:bg-primary-700">Return to HideOut24</button>
      </div>
    );
  }

  // Format today's date for the min attribute on date inputs
  const minDate = today;
  const propertyPhotos = [...new Set([property.coverImage, ...(Array.isArray(property.galleryImages) ? property.galleryImages : [])].filter(Boolean))].slice(0, 3);
  const googleMapUrl = property.latitude != null && property.longitude != null
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${property.latitude},${property.longitude}`)}`
    : null;
  const whatsappNumber = toWhatsAppNumber(property.primaryPhone);
  const contactHref = property.primaryPhone
    ? property.primaryPhoneWhatsappOnly
      ? (whatsappNumber ? `https://wa.me/${whatsappNumber}` : null)
      : `tel:${property.primaryPhone}`
    : property.primaryEmail
      ? `mailto:${property.primaryEmail}`
      : null;
  const contactLabel = property.primaryPhoneWhatsappOnly && property.primaryPhone
    ? 'WhatsApp hotel'
    : property.primaryPhone
      ? 'Call hotel'
      : 'Email hotel';

  const location = [property.area, property.city, property.region].filter(Boolean).join(', ') || property.country;
  const aboutPhoto = propertyPhotos[1] || propertyPhotos[0];
  const closingPhoto = propertyPhotos[2] || propertyPhotos[0];
  const contactIcon = property.primaryPhoneWhatsappOnly && property.primaryPhone ? MessageCircle : property.primaryPhone ? Phone : Mail;
  const ContactIcon = contactIcon;
  const contactIsExternal = Boolean(contactHref?.startsWith('http'));
  const scrollToDates = () => {
    const panel = document.querySelector(`[data-dates="${propertyCode}"]`);
    if (!panel) return;
    panel.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    setTimeout(() => document.getElementById('hotel-check-in')?.focus({ preventScroll: true }), 450);
  };
  const nameWords = String(property.propertyName || '').split(' ');

  return (
    <div ref={pageRef} className="lp min-h-screen">
      <PublicNavbar />
      {!hotelWebsite && <div className="mx-auto max-w-7xl px-4 py-3 md:hidden"><BackButton fallback="/" label="Back" /></div>}

      {/* HERO: the hotel's own photos, full width */}
      <section className="relative isolate h-[68vh] min-h-[460px] overflow-hidden bg-[var(--ink)] sm:h-[78vh] sm:max-h-[820px]">
        {propertyPhotos.length > 0 ? propertyPhotos.map((photo, index) => (
          <img key={photo} src={publicImageSrc(photo)} alt={index === activePhoto ? `${property.propertyName} — photo ${index + 1}` : ''} aria-hidden={index !== activePhoto} loading={index === 0 ? 'eager' : 'lazy'} fetchPriority={index === 0 ? 'high' : undefined} decoding="async" width="1280" height="900" className={`hp-photo -z-10 ${index === activePhoto ? 'is-active' : ''}`} />
        )) : <div className="hp-pattern absolute inset-0 -z-10" />}
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/80 via-black/25 to-black/10" />

        <div className="mx-auto flex h-full max-w-7xl flex-col justify-end px-5 pb-24 text-white sm:px-8 sm:pb-28">
          <p className="lp-mono lp-fade flex items-center gap-2 text-xs font-semibold uppercase text-white/85"><MapPin size={15} /> {location}</p>
          <h1 className="lp-serif mt-3 max-w-4xl text-5xl font-semibold leading-[0.98] drop-shadow-lg sm:text-7xl lg:text-8xl">
            {nameWords.map((word, index) => <span key={`${word}-${index}`} className="lp-word" style={{ animationDelay: `${120 + index * 90}ms` }}>{word}&nbsp;</span>)}
          </h1>
          <div className="lp-fade mt-6 flex flex-wrap items-center gap-3" style={{ animationDelay: '450ms' }}>
            {property.onlineBookingAvailable !== false && (
              <button type="button" onClick={scrollToDates} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-white px-6 py-3 font-bold text-[var(--ink)] shadow-lg transition hover:bg-[var(--paper)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/50">
                Book a room <ArrowRight size={18} />
              </button>
            )}
            {contactHref && (
              <a href={contactHref} target={contactIsExternal ? '_blank' : undefined} rel={contactIsExternal ? 'noopener noreferrer' : undefined} className="inline-flex min-h-12 items-center gap-2 rounded-full border border-white/50 bg-white/10 px-6 py-3 font-semibold text-white backdrop-blur-sm transition hover:bg-white/20">
                <ContactIcon size={17} /> {contactLabel}
              </a>
            )}
          </div>
        </div>

        {propertyPhotos.length > 1 && (
          <div className="absolute bottom-24 right-5 hidden gap-2 sm:right-8 sm:bottom-28 md:flex">
            {propertyPhotos.map((photo, index) => (
              <button key={photo} type="button" onClick={() => setActivePhoto(index)} aria-label={`Show photo ${index + 1}`} aria-pressed={index === activePhoto} className={`h-14 w-20 overflow-hidden rounded-lg border-2 transition ${index === activePhoto ? 'border-white opacity-100' : 'border-transparent opacity-60 hover:opacity-100'}`}>
                <img src={publicImageSrc(photo)} alt="" loading="lazy" decoding="async" width="480" height="320" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        )}
        {propertyPhotos.length > 1 && (
          <div className="absolute bottom-[4.6rem] left-1/2 flex -translate-x-1/2 gap-2 md:hidden">
            {propertyPhotos.map((photo, index) => <button key={photo} type="button" onClick={() => setActivePhoto(index)} aria-label={`Show photo ${index + 1}`} className="flex h-6 w-6 items-center justify-center"><span className={`h-1.5 rounded-full transition-all ${index === activePhoto ? 'w-6 bg-white' : 'w-1.5 bg-white/60'}`} /></button>)}
          </div>
        )}
      </section>

      {/* DATES BAR */}
      <div className="relative z-10 mx-auto -mt-14 max-w-5xl px-4" data-dates={propertyCode}>
        {property.onlineBookingAvailable === false ? (
          <div className="rounded-2xl border border-warning-200 bg-warning-50 p-5 text-warning-800 shadow-xl" role="status">
            <p className="font-bold">Online booking temporarily unavailable</p>
            {contactHref && <a href={contactHref} className="mt-2 inline-block font-semibold underline">{contactLabel}</a>}
          </div>
        ) : (
          <form onSubmit={handleSearch} className="lp-fade grid min-w-0 grid-cols-1 gap-4 rounded-2xl border border-[#0c2a21]/10 bg-white p-4 shadow-[0_30px_60px_-30px_rgba(12,42,33,.55)] sm:p-5 md:grid-cols-[1fr_1fr_auto] md:items-end" style={{ animationDelay: '600ms' }}>
            <div className="min-w-0 w-full">
              <label htmlFor="hotel-check-in" className="lp-mono mb-1.5 block text-[11px] font-semibold uppercase text-[var(--ink-soft)]">Check in</label>
              <div className="flex w-full min-w-0 max-w-full">
                <input id="hotel-check-in" type="date" value={checkIn} onChange={(e) => updateStayDate('checkIn', e.target.value)} min={minDate} required className="responsive-date-input rounded-xl border border-[#0c2a21]/15 bg-[var(--paper)]/50 px-4 py-3 text-[var(--ink)] outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20" />
              </div>
            </div>
            <div className="min-w-0 w-full">
              <label htmlFor="hotel-check-out" className="lp-mono mb-1.5 block text-[11px] font-semibold uppercase text-[var(--ink-soft)]">Departure<StayNights checkIn={checkIn} checkOut={checkOut} /></label>
              <div className="flex w-full min-w-0 max-w-full">
                <input id="hotel-check-out" type="date" value={checkOut} onChange={(e) => updateStayDate('checkOut', e.target.value)} min={earliestDeparture} aria-invalid={hasInvalidDates} aria-describedby={hasInvalidDates ? 'hotel-date-error' : undefined} required className="responsive-date-input rounded-xl border border-[#0c2a21]/15 bg-[var(--paper)]/50 px-4 py-3 text-[var(--ink)] outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20" />
              </div>
            </div>
            <NightsStepper checkIn={checkIn} checkOut={checkOut} onChange={(value) => updateStayDate('checkOut', value)} className="md:order-last md:col-span-3" />
            <button type="submit" className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--ink)] px-8 py-3 font-bold text-white transition hover:bg-[var(--leaf)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-300 md:w-auto">
              <Calendar size={18} /> See available rooms
            </button>
            {hasInvalidDates && <p id="hotel-date-error" role="alert" className="text-sm text-danger-600 md:order-last md:col-span-3">Choose arrival and departure dates. Departure must be after arrival.</p>}
          </form>
        )}
      </div>

      {/* QUICK FACTS */}
      <div className="mx-auto mt-8 flex max-w-5xl flex-wrap justify-center gap-x-8 gap-y-3 px-5 text-sm text-[var(--ink-soft)]">
        {property.checkInTime && <span className="inline-flex items-center gap-2"><Clock size={16} className="text-[var(--leaf)]" /> Check-in from {property.checkInTime}</span>}
        {property.checkOutTime && <span className="inline-flex items-center gap-2"><Clock size={16} className="text-[var(--leaf)]" /> Check-out by {property.checkOutTime}</span>}
        {property.onlineBookingAvailable !== false && <span className="inline-flex items-center gap-2"><Smartphone size={16} className="text-[var(--leaf)]" /> Pay with mobile money</span>}
        {googleMapUrl && <a href={googleMapUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 font-semibold text-[var(--leaf)] hover:underline"><MapPin size={16} /> Get directions</a>}
      </div>

      {/* ROOMS */}
      {property.onlineBookingAvailable !== false && (
        <section ref={roomResultsRef} className="mx-auto max-w-6xl scroll-mt-24 px-5 pb-8 pt-16 sm:px-8 md:pt-24">
          <div className="lp-reveal flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="lp-mono text-xs font-semibold uppercase text-[var(--leaf)]">{hasPickedDates ? `${formatStayDate(checkIn)} – ${formatStayDate(checkOut)}` : 'Our rooms'}</p>
              <h2 className="lp-serif mt-2 text-4xl font-semibold sm:text-5xl">{hasPickedDates ? 'Available for your stay' : 'Choose your room'}</h2>
            </div>
            <p className="w-fit rounded-full border border-[#0c2a21]/15 px-3 py-1 text-sm font-medium text-[var(--ink-soft)]">
              {pagination.total} {pagination.total === 1 ? 'room type' : 'room types'} available
            </p>
          </div>

          <div className="mt-10 space-y-6">
            {isLoadingRooms ? (
              [1, 2].map(i => <div key={i} className="h-64 animate-pulse rounded-3xl bg-white/70" />)
            ) : rooms.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-[#0c2a21]/25 bg-white/60 p-12 text-center">
                <BedDouble size={36} className="mx-auto text-[var(--ink-soft)]" />
                <p className="lp-serif mt-4 text-2xl font-semibold">{hasPickedDates ? "We're fully booked for these dates" : "Online booking isn't available right now"}</p>
                <p className="mt-2 text-sm text-[var(--ink-soft)]">{hasPickedDates ? 'Try different dates, or contact us — we may have a last-minute opening.' : 'Please contact the hotel to book your stay.'}</p>
                <div className="mt-6 flex flex-wrap justify-center gap-2">
                  {hasPickedDates && <button type="button" onClick={scrollToDates} className="min-h-11 rounded-full bg-[var(--ink)] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[var(--leaf)]">Change dates</button>}
                  {contactHref && <a href={contactHref} target={contactIsExternal ? '_blank' : undefined} rel="noopener noreferrer" className="min-h-11 rounded-full border border-[#0c2a21]/25 px-5 py-2.5 text-sm font-semibold hover:bg-white">{contactLabel}</a>}
                </div>
              </div>
            ) : rooms.map((room, index) => (
              <RoomCard key={`${room.roomTypeId}-${checkIn}-${checkOut}`} room={room} index={index} onBook={() => handleBookNow(room.roomTypeId)} />
            ))}

            {pagination.totalPages > 1 && (
              <div className="flex items-center justify-center gap-3 pt-4">
                <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className="flex min-h-11 items-center gap-1.5 rounded-full border border-[#0c2a21]/20 bg-white px-4 py-2 text-sm font-semibold transition hover:bg-[var(--paper)] disabled:cursor-not-allowed disabled:opacity-40">
                  <ChevronLeft size={16} /> Previous
                </button>
                <span className="text-sm font-semibold text-[var(--ink-soft)]">Page {currentPage} of {pagination.totalPages}</span>
                <button onClick={() => setCurrentPage(p => Math.min(pagination.totalPages, p + 1))} disabled={currentPage === pagination.totalPages} className="flex min-h-11 items-center gap-1.5 rounded-full border border-[#0c2a21]/20 bg-white px-4 py-2 text-sm font-semibold transition hover:bg-[var(--paper)] disabled:cursor-not-allowed disabled:opacity-40">
                  Next <ChevronRight size={16} />
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {/* ABOUT */}
      <section className="mx-auto grid max-w-6xl gap-12 px-5 py-16 sm:px-8 md:py-24 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
        <div className="lp-reveal">
          <p className="lp-mono text-xs font-semibold uppercase text-[var(--leaf)]">About the hotel</p>
          <h2 className="lp-serif mt-2 text-4xl font-semibold sm:text-5xl">Welcome to {property.propertyName}</h2>
          <p className="mt-6 whitespace-pre-line text-lg leading-8 text-[var(--ink-soft)]">
            {property.publicDescription || 'Welcome to our beautiful property. We offer comfortable rooms and excellent service to make your stay memorable.'}
          </p>
          <div className="mt-8 space-y-3">
            {property.primaryPhone && (property.primaryPhoneWhatsappOnly ? (
              <a href={`https://wa.me/${whatsappNumber}`} target="_blank" rel="noopener noreferrer" className="flex w-fit items-center gap-3 rounded-full bg-green-50 px-4 py-2.5 text-green-800 transition hover:bg-green-100"><MessageCircle size={18} /><span><span className="font-semibold">WhatsApp</span> · {property.primaryPhone}</span></a>
            ) : (
              <a href={`tel:${property.primaryPhone}`} className="flex w-fit items-center gap-3 rounded-full px-1 py-1.5 font-semibold transition hover:text-[var(--leaf)]"><Phone size={18} className="text-[var(--leaf)]" />{property.primaryPhone}</a>
            ))}
            {property.primaryEmail && <p className="flex items-center gap-3 px-1 font-semibold"><Mail size={18} className="text-[var(--leaf)]" />{property.primaryEmail}</p>}
            {googleMapUrl && <a href={googleMapUrl} target="_blank" rel="noopener noreferrer" aria-label={`View ${property.propertyName} on Google Maps`} className="flex w-fit items-center gap-3 px-1 py-1.5 font-semibold transition hover:text-[var(--leaf)]"><MapPin size={18} className="text-[var(--leaf)]" />View on Google Maps <ExternalLink size={15} /></a>}
          </div>
        </div>
        <div className="lp-reveal relative" style={{ transitionDelay: '120ms' }}>
          {aboutPhoto ? (
            <img src={publicImageSrc(aboutPhoto)} alt={`${property.propertyName}`} loading="lazy" decoding="async" width="1280" height="900" className="aspect-[4/5] w-full rotate-[1.5deg] rounded-3xl object-cover shadow-[0_40px_70px_-35px_rgba(12,42,33,.6)] sm:aspect-[4/3] lg:aspect-[4/5]" />
          ) : (
            <div className="hp-pattern flex aspect-[4/3] w-full items-center justify-center rounded-3xl"><span className="lp-serif text-8xl font-semibold italic text-white/80">{nameWords[0]?.[0]}</span></div>
          )}
        </div>
      </section>

      {/* GOOD TO KNOW */}
      <section className="bg-[var(--paper-2)]">
        <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 md:py-20">
          <h2 className="lp-serif lp-reveal text-3xl font-semibold sm:text-4xl">Good to know before you book</h2>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            <InfoCard icon={Smartphone} title="Paying online" delay={0}>Pay securely with MTN MoMo, Telecel Cash or AT Money. Your room is confirmed once the payment goes through.</InfoCard>
            <InfoCard icon={ShieldCheck} title="Refund policy" delay={100}><strong className="text-[var(--ink)]">Non-refundable.</strong> Bookings paid online are not refunded, even if you cancel.</InfoCard>
            <InfoCard icon={Clock} title="Arrival & departure" delay={200}>Check-in from {property.checkInTime || '14:00'}. Check-out by {property.checkOutTime || '11:00'}.</InfoCard>
          </div>
          {property.houseRules && (
            <div className="lp-reveal mt-5 rounded-2xl bg-white/70 p-6 sm:p-7">
              <h3 className="flex items-center gap-2 font-bold"><Check size={18} className="text-[var(--leaf)]" /> House rules</h3>
              <p className="mt-3 whitespace-pre-line text-sm leading-7 text-[var(--ink-soft)]">{property.houseRules}</p>
            </div>
          )}
        </div>
      </section>

      {/* CLOSING */}
      {property.onlineBookingAvailable !== false && (
        <section className="relative isolate overflow-hidden bg-[var(--ink)] text-white">
          {closingPhoto && <img src={publicImageSrc(closingPhoto)} alt="" loading="lazy" decoding="async" width="1280" height="900" className="absolute inset-0 -z-10 h-full w-full object-cover opacity-40" />}
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-5 py-20 sm:px-8 md:flex-row md:items-center md:justify-between md:py-24">
            <h2 className="lp-serif lp-reveal max-w-2xl text-4xl font-semibold leading-tight sm:text-5xl">Ready to stay at {property.propertyName}?</h2>
            <button type="button" onClick={scrollToDates} className="lp-reveal inline-flex min-h-12 shrink-0 items-center gap-2 rounded-full bg-white px-7 py-3 font-bold text-[var(--ink)] transition hover:bg-[var(--paper)]">
              Check availability <ArrowRight size={18} />
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

function RoomCard({ room, index, onBook }) {
  const soldOut = room.availableRooms === 0;
  const photos = [...new Set([room.coverImage, ...(Array.isArray(room.galleryImages) ? room.galleryImages : [])].filter(item => typeof item === 'string' && item))].map(publicImageSrc);
  const [shown, setShown] = useState(0);
  const amenities = room.amenities || [];
  return (
    <article className="hp-room lp-fade grid overflow-hidden rounded-3xl border border-[#0c2a21]/10 bg-white md:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]" style={{ animationDelay: `${index * 110}ms` }}>
      <div className="hp-room-visual relative min-h-[190px] overflow-hidden md:min-h-[280px]">
        {photos.length > 0 ? (
          <div className="absolute inset-0">
            {photos.map((photo, photoIndex) => (
              <img key={photo} src={photo} alt={photoIndex === shown ? `${room.typeName} — photo ${photoIndex + 1}` : ''} aria-hidden={photoIndex !== shown} loading="lazy" decoding="async" className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${photoIndex === shown ? 'opacity-100' : 'opacity-0'}`} />
            ))}
            {photos.length > 1 && (
              <>
                <button type="button" onClick={() => setShown(value => (value - 1 + photos.length) % photos.length)} aria-label={`Previous ${room.typeName} photo`} className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[var(--ink)] shadow transition hover:bg-white"><ChevronLeft size={18} /></button>
                <button type="button" onClick={() => setShown(value => (value + 1) % photos.length)} aria-label={`Next ${room.typeName} photo`} className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[var(--ink)] shadow transition hover:bg-white"><ChevronRight size={18} /></button>
                <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5" aria-hidden="true">
                  {photos.map((photo, photoIndex) => <span key={photo} className={`h-1.5 rounded-full bg-white transition-all ${photoIndex === shown ? 'w-5' : 'w-1.5 opacity-60'}`} />)}
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="hp-pattern absolute inset-0 flex flex-col justify-between p-6 text-white">
            <BedDouble size={30} className="text-[var(--mint)]" />
            <div>
              <p className="lp-serif text-6xl font-semibold italic leading-none text-white/90">{room.typeName?.[0]}</p>
              <p className="lp-mono mt-3 text-[11px] uppercase text-white/70">Up to {room.maxOccupancy} {room.maxOccupancy === 1 ? 'guest' : 'guests'}</p>
            </div>
          </div>
        )}
        {!soldOut && room.availableRooms != null && (
          <span className={`absolute right-4 top-4 rounded-full px-3 py-1 text-xs font-bold shadow ${room.availableRooms <= 2 ? 'bg-[var(--clay)] text-white' : 'bg-white text-emerald-800'}`}>
            {room.availableRooms <= 2 ? `Only ${room.availableRooms} left` : `${room.availableRooms} available`}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-col p-6 sm:p-8">
        <h3 className="lp-serif text-3xl font-semibold">{room.typeName}</h3>
        <p className="mt-3 leading-7 text-[var(--ink-soft)]">{room.description || 'A comfortable and well-appointed room designed for your relaxation.'}</p>
        <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold text-[var(--ink-soft)]">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--paper)] px-3 py-1.5"><Users size={13} /> {room.maxOccupancy} {room.maxOccupancy === 1 ? 'guest' : 'guests'}</span>
          {amenities.slice(0, 4).map(link => <span key={link.amenityId} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--paper)] px-3 py-1.5"><Check size={13} className="text-[var(--leaf)]" /> {link.amenity.name}</span>)}
          {amenities.length > 4 && <span className="rounded-full bg-[var(--paper)] px-3 py-1.5">+{amenities.length - 4} more</span>}
        </div>
        <div className="mt-6 flex flex-wrap items-end justify-between gap-4 border-t border-[#0c2a21]/10 pt-5 md:mt-auto">
          <p><span className="lp-serif text-4xl font-semibold">GH₵ {parseFloat(room.basePrice).toFixed(2)}</span><span className="ml-1 text-sm text-[var(--ink-soft)]">/ night</span></p>
          <button onClick={onBook} disabled={soldOut} className="group/btn inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[var(--ink)] px-7 py-3 font-bold text-white transition hover:bg-[var(--leaf)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-300 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 max-sm:w-full">
            {soldOut ? 'Sold out' : <>Book now <ChevronRight size={18} className="transition group-hover/btn:translate-x-0.5" /></>}
          </button>
        </div>
      </div>
    </article>
  );
}

function InfoCard({ icon: Icon, title, delay, children }) {
  return (
    <div className="lp-reveal rounded-2xl bg-white/70 p-6 sm:p-7" style={{ transitionDelay: `${delay}ms` }}>
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--ink)] text-[var(--mint)]"><Icon size={20} /></span>
      <h3 className="mt-4 font-bold">{title}</h3>
      <p className="mt-2 text-sm leading-6 text-[var(--ink-soft)]">{children}</p>
    </div>
  );
}
