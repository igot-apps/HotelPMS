import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  AlarmClock, ArrowRight, BedDouble, BrushCleaning, Hotel, LogIn, LogOut, Sparkles, UserRound, Wallet,
} from 'lucide-react';
import PublicNavbar from '../components/public/PublicNavbar';
import BackButton from '../components/ui/BackButton';
import useReveal from '../hooks/useReveal';
import './landing.css';

const glanceTiles = [
  { icon: LogIn, label: 'Arrivals to check in', value: 6, hint: '4 arrived · 3 unpaid', tone: 'text-emerald-700 bg-emerald-50 border-emerald-100' },
  { icon: LogOut, label: 'Departures', value: 4, hint: '2 checked out today', tone: 'text-amber-700 bg-amber-50 border-amber-100' },
  { icon: Hotel, label: 'Guests in house', value: 28, hint: '22 of 30 rooms taken', tone: 'text-emerald-700 bg-emerald-50 border-emerald-100' },
  { icon: BedDouble, label: 'Rooms free tonight', value: 8, hint: '73% occupancy', tone: 'text-emerald-700 bg-emerald-50 border-emerald-100', live: true },
  { icon: AlarmClock, label: 'Overdue checkouts', value: 1, hint: '35 minutes late', tone: 'text-red-700 bg-red-50 border-red-100' },
  { icon: Sparkles, label: 'Needs attention', value: 3, hint: '2 to clean · 1 repair', tone: 'text-amber-700 bg-amber-50 border-amber-100' },
];

const shift = [
  { time: '07:00', title: 'Open the front desk', copy: 'Arrivals, departures, guests in house and anything overdue are waiting on one screen before the first guest walks in.', image: '/images/pms-dashboard.webp', w: 1200, h: 770, url: 'Dashboard' },
  { time: '09:20', title: 'A guest leaves, the balance is settled', copy: 'Take the remaining payment, check out, and the room flips to “needs cleaning” for housekeeping.' },
  { time: '11:45', title: 'An online booking arrives, already paid', copy: 'It lands in Bookings with the guest’s name, room, dates and “Paid in full”. Nobody re-types it.', image: '/images/pms-bookings.webp', w: 1200, h: 641, url: 'Bookings' },
  { time: '12:30', title: 'Room 204 is marked clean', copy: 'Housekeeping updates the room from their phone. Reception sees it is ready without walking upstairs.' },
  { time: '14:05', title: 'Check the guest in with one tap', copy: 'Room, dates, payment and balance on one page. A mistake can be undone, and the activity log keeps the record.', image: '/images/pms-booking-detail.webp', w: 1200, h: 669, url: 'Booking' },
  { time: '19:00', title: 'Hand over cleanly', copy: 'See what you handled today and what the next shift has to pick up. The manager sees it too, from anywhere.' },
];

const roles = [
  { icon: UserRound, who: 'Owner & manager', lines: ['Occupancy, collections and balances', 'Every payment tied to a booking and a staff member', 'Activity log of who changed what', 'Rates, rooms, staff and your booking website'] },
  { icon: Hotel, who: 'Receptionist', lines: ['Free rooms before promising one', 'New bookings, check-in and check-out', 'Take payments and see who still owes', 'Find any booking by name, phone or room'] },
  { icon: BrushCleaning, who: 'Housekeeping', lines: ['Rooms that need cleaning today', 'Mark a room clean from a phone', 'Report a room for maintenance', 'Only the screens they need'] },
];

const swaps = [
  ['Two guests promised the same room', 'Live availability for every room and date'],
  ['Cash and MoMo nobody can account for', 'Each payment recorded against its booking'],
  ['“Who checked this guest out?”', 'Every action in the activity log, with a name'],
  ['Calling upstairs to ask if a room is ready', 'Room status updated by housekeeping'],
  ['Booking details copied from WhatsApp', 'Guests book and pay on your own website'],
];

export default function ForHotelsPage() {
  const { key } = useLocation();
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [key]);
  const pageRef = useReveal();
  const headline = ['Your', 'whole', 'front', 'desk,'];

  return (
    <div ref={pageRef} className="lp min-h-screen">
      <PublicNavbar />
      <div className="mx-auto w-full max-w-7xl px-4 py-3 md:hidden">
        <BackButton fallback="/" label="Back" />
      </div>

      <main>
        {/* HERO */}
        <section className="lp-grain overflow-hidden">
          <div className="mx-auto grid max-w-7xl gap-12 px-5 pb-16 pt-6 sm:px-8 md:pt-14 lg:grid-cols-[0.95fr_1.05fr] lg:items-center lg:pb-24 lg:pt-20">
            <div>
              <p className="lp-mono lp-fade inline-flex rounded-full border border-[#0c2a21]/15 bg-white/60 px-3 py-1.5 text-[11px] font-semibold uppercase text-[var(--ink-soft)]">For owners, managers &amp; reception</p>
              <h1 className="lp-serif mt-6 text-[2.6rem] font-semibold leading-[1.03] sm:text-6xl lg:text-[4.2rem]">
                {headline.map((word, index) => <span key={word} className="lp-word" style={{ animationDelay: `${80 + index * 80}ms` }}>{word}&nbsp;</span>)}
                <span className="relative inline-block">
                  <span className="lp-word italic text-[var(--leaf)]" style={{ animationDelay: '420ms' }}>on one screen.</span>
                  <svg className="lp-underline absolute -bottom-3 left-0 h-4 w-full" viewBox="0 0 300 16" preserveAspectRatio="none" aria-hidden="true">
                    <path d="M3 10 C 70 4, 140 3, 190 8 S 265 12, 297 6" fill="none" stroke="var(--clay)" strokeWidth="4" strokeLinecap="round" />
                  </svg>
                </span>
              </h1>
              <p className="lp-fade mt-8 max-w-xl text-lg leading-8 text-[var(--ink-soft)]" style={{ animationDelay: '650ms' }}>
                Who is arriving, who is leaving, which rooms are free tonight, who still owes, and what needs cleaning. Your team sees it before a guest reaches the desk.
              </p>
              <div className="lp-fade mt-9 flex flex-col gap-3 sm:flex-row" style={{ animationDelay: '800ms' }}>
                <Link to="/register-your-hotel" className="group inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[var(--ink)] px-7 py-3 font-bold text-white transition hover:bg-[var(--leaf)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-300">
                  Register your hotel <ArrowRight size={18} className="transition group-hover:translate-x-1" />
                </Link>
                <Link to="/hotel/login" className="inline-flex min-h-12 items-center justify-center rounded-full border border-[#0c2a21]/25 px-7 py-3 font-semibold transition hover:bg-white/70 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-200">
                  Hotel staff sign in
                </Link>
              </div>
            </div>
            <LiveDesk />
          </div>
        </section>

        {/* A SHIFT */}
        <ShiftTimeline />

        {/* ROLES */}
        <section className="bg-[var(--paper-2)]">
          <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 md:py-28">
            <div className="lp-reveal max-w-2xl">
              <p className="lp-mono text-xs font-semibold uppercase text-[var(--leaf)]">One app, three jobs</p>
              <h2 className="lp-serif mt-3 text-4xl font-semibold leading-[1.08] sm:text-5xl">Everyone sees what their job needs. Nothing more.</h2>
            </div>
            <div className="mt-12 grid gap-5 md:grid-cols-3">
              {roles.map(({ icon: Icon, who, lines }, index) => (
                <article key={who} className="lp-reveal flex flex-col rounded-2xl border border-[#0c2a21]/10 bg-[#fffdf8] p-7 shadow-[0_20px_40px_-30px_rgba(12,42,33,.5)]" style={{ transitionDelay: `${index * 110}ms` }}>
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--ink)] text-[var(--mint)]"><Icon size={22} /></span>
                  <h3 className="lp-serif mt-5 text-2xl font-semibold">{who}</h3>
                  <ul className="mt-4 space-y-3 text-[15px] text-[var(--ink-soft)]">
                    {lines.map(line => <li key={line} className="flex gap-3"><span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--clay)]" />{line}</li>)}
                  </ul>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* BEFORE / AFTER */}
        <section className="bg-[var(--ink)] text-white">
          <div className="mx-auto max-w-5xl px-5 py-20 sm:px-8 md:py-28">
            <div className="lp-reveal">
              <p className="lp-mono text-xs font-semibold uppercase text-[var(--mint)]">What stops going wrong</p>
              <h2 className="lp-serif mt-3 text-4xl font-semibold sm:text-5xl">Cross out the usual front-desk headaches.</h2>
            </div>
            <ul className="mt-12 divide-y divide-white/10 border-y border-white/10">
              {swaps.map(([before, after], index) => (
                <li key={before} className="lp-reveal lp-swap grid gap-2 py-5 sm:grid-cols-2 sm:gap-8" style={{ transitionDelay: `${index * 90}ms` }}>
                  <span className="relative w-fit text-white/50"><span className="lp-strike" style={{ transitionDelay: `${400 + index * 90}ms` }} />{before}</span>
                  <span className="flex items-start gap-3 font-semibold"><ArrowRight size={18} className="mt-1 shrink-0 text-[var(--mint)]" />{after}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* CTA */}
        <section className="px-5 py-20 sm:px-8 md:py-28">
          <div className="lp-reveal mx-auto flex max-w-7xl flex-col gap-8 rounded-3xl bg-[var(--leaf)] p-8 text-white sm:p-12 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="lp-serif text-3xl font-semibold sm:text-4xl">Bring your hotel on board.</h2>
              <p className="mt-3 max-w-xl text-white/80">Create your property and manager account, add your rooms, and invite your team. The full hotel system is included in the free trial.</p>
            </div>
            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <Link to="/register-your-hotel" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-white px-7 py-3 font-bold text-[var(--ink)] transition hover:bg-[var(--paper)]">Get started <ArrowRight size={18} /></Link>
              <Link to="/#pricing" className="inline-flex min-h-12 items-center justify-center rounded-full border border-white/40 px-7 py-3 font-semibold transition hover:bg-white/10">See pricing</Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

/* A front-desk dashboard that feels alive: tiles count up, then an online booking takes a free room. */
function LiveDesk() {
  const [counts, setCounts] = useState(() => glanceTiles.map(() => 0));
  const [booked, setBooked] = useState(false);
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { setCounts(glanceTiles.map(tile => tile.value)); return undefined; }
    let frame = 0;
    const started = performance.now();
    const tick = now => {
      const progress = Math.min(1, (now - started - 500) / 1100);
      const eased = progress <= 0 ? 0 : 1 - (1 - progress) ** 3;
      setCounts(glanceTiles.map(tile => Math.round(tile.value * eased)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    const loop = setInterval(() => setBooked(value => !value), 4500);
    return () => { cancelAnimationFrame(frame); clearInterval(loop); };
  }, []);

  return (
    <div className="relative mx-auto w-full max-w-[600px]">
      <div className="lp-float-a lp-frame">
        <div className="lp-frame-bar"><i /><i /><i /><span>Palm Court Hotel · Front desk</span><span className="lp-mono ml-auto flex items-center gap-1.5 text-[10px] uppercase text-emerald-700"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />Live</span></div>
        <div className="space-y-4 bg-[#f8fafc] p-4 sm:p-6">
          <div>
            <p className="text-lg font-bold text-slate-900 sm:text-xl">Good morning, Ama</p>
            <p className="text-xs text-slate-500">Tuesday · Your front desk at a glance</p>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {glanceTiles.map((tile, index) => {
              const Icon = tile.icon;
              const value = tile.live && booked ? tile.value - 1 : counts[index];
              return (
                <div key={tile.label} className={`lp-tile rounded-xl border p-3 ${tile.tone} ${tile.live && booked ? 'is-bumped' : ''}`} style={{ animationDelay: `${300 + index * 90}ms` }}>
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold leading-tight"><Icon size={13} className="shrink-0" />{tile.label}</p>
                  <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">{value}</p>
                  <p className="mt-0.5 text-[10px] leading-tight text-slate-500">{tile.live && booked ? '1 just booked online' : tile.hint}</p>
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-100 bg-white px-4 py-3">
            <p className="flex items-center gap-2 text-xs font-semibold text-emerald-700"><Wallet size={15} />Collected today</p>
            <p className="text-sm font-bold tabular-nums text-slate-900">GHS {booked ? '5,520.00' : '4,820.00'}</p>
          </div>
        </div>
      </div>
      <div className={`absolute -bottom-5 -left-2 z-10 flex max-w-[260px] items-center gap-3 rounded-2xl border border-[#0c2a21]/10 bg-white p-3 shadow-[0_18px_40px_-18px_rgba(12,42,33,.55)] transition-all duration-500 sm:-left-8 ${booked ? 'translate-y-0 opacity-100' : 'translate-y-3 opacity-0'}`} aria-hidden="true">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--clay)] text-white"><BedDouble size={18} /></span>
        <span className="min-w-0"><span className="block text-sm font-bold">Online booking · paid</span><span className="block text-xs text-[var(--ink-soft)]">GHS 700 · MTN MoMo</span></span>
      </div>
    </div>
  );
}

function ShiftTimeline() {
  const listRef = useRef(null);
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const box = listRef.current?.getBoundingClientRect();
      if (!box) return;
      const value = (window.innerHeight * 0.6 - box.top) / box.height;
      setProgress(Math.max(0, Math.min(1, value)));
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); cancelAnimationFrame(frame); };
  }, []);

  return (
    <section>
      <div className="mx-auto max-w-5xl px-5 py-20 sm:px-8 md:py-28">
        <div className="lp-reveal max-w-2xl">
          <p className="lp-mono text-xs font-semibold uppercase text-[var(--leaf)]">A shift with HideOut24</p>
          <h2 className="lp-serif mt-3 text-4xl font-semibold leading-[1.08] sm:text-5xl">From the first coffee to handover.</h2>
        </div>
        <ol ref={listRef} className="relative mt-14 space-y-14 pl-10 sm:pl-0">
          <span className="absolute bottom-0 left-[11px] top-0 w-0.5 bg-[#0c2a21]/12 sm:left-[119px]" aria-hidden="true" />
          <span className="absolute left-[11px] top-0 w-0.5 origin-top bg-[var(--leaf)] sm:left-[119px]" style={{ height: `${progress * 100}%` }} aria-hidden="true" />
          {shift.map((item, index) => {
            const reached = progress * shift.length > index + 0.15;
            return (
              <li key={item.time} className="lp-reveal relative sm:grid sm:grid-cols-[96px_1fr] sm:gap-12">
                <span className={`absolute -left-10 top-1 flex h-6 w-6 items-center justify-center rounded-full border-2 transition-colors duration-500 sm:left-[108px] ${reached ? 'border-[var(--leaf)] bg-[var(--leaf)]' : 'border-[#0c2a21]/25 bg-[var(--paper)]'}`} aria-hidden="true">
                  <span className={`h-2 w-2 rounded-full ${reached ? 'bg-white' : 'bg-transparent'}`} />
                </span>
                <p className="lp-serif text-2xl font-semibold italic text-[var(--clay)] sm:pt-0.5 sm:text-right">{item.time}</p>
                <div className="mt-1 sm:mt-0">
                  <h3 className="text-xl font-bold sm:text-2xl">{item.title}</h3>
                  <p className="mt-2 max-w-2xl leading-7 text-[var(--ink-soft)]">{item.copy}</p>
                  {item.image && (
                    <div className="lp-frame mt-6 max-w-2xl">
                      <div className="lp-frame-bar"><i /><i /><i /><span>{item.url}</span></div>
                      <img src={item.image} alt={item.title} width={item.w} height={item.h} loading="lazy" />
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
