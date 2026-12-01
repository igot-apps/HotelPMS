import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ArrowUpRight, BadgeCheck, BedDouble, Check, CircleDollarSign, MessageCircle, Smartphone } from 'lucide-react';
import PublicNavbar from '../components/public/PublicNavbar';
import api from '../lib/axios';
import './landing.css';

const fallbackPricing = {
  packages: [
    { code: 'standard', name: 'Standard', monthlyPrice: 200, rooms: 10, staff: 2 },
    { code: 'pro', name: 'Pro', monthlyPrice: 350, rooms: 20, staff: 4 },
  ],
  custom: { name: 'Custom', baseFee: 50, perRoom: 5, perStaff: 10 },
  trial: { days: 14, rooms: 20, staff: 5 },
};

const included = ['Reservations and guest records', 'Front desk and room management', 'Housekeeping workflows', 'Payments and balances', 'Reports and activity history', 'Direct-booking hotel website'];

const whatsappContacts = [
  { label: '054 088 3880', href: 'https://wa.me/233540883880?text=Hello%20HideOut24%2C%20I%20want%20to%20set%20up%20online%20booking%20for%20my%20hotel%20or%20guest%20house.' },
  { label: '055 856 2056', href: 'https://wa.me/233558562056?text=Hello%20HideOut24%2C%20I%20want%20to%20set%20up%20online%20booking%20for%20my%20hotel%20or%20guest%20house.' },
];

const tickerItems = ['Room 204 booked online', 'GHS 700 received by MTN MoMo', 'Room 112 marked clean', 'Ama Mensah checked in', '2 departures before noon', 'Telecel Cash payment verified', 'Room 301 ready for arrival', '3-night stay confirmed'];

const walkthrough = [
  { image: '/images/pms-guest-site.webp', w: 1200, h: 563, url: 'your-hotel.hideout24', tag: 'Guest', title: 'A guest finds your hotel’s own website', copy: 'Photos, room types and live availability on a page that carries your hotel’s name. Guests pick dates and a room on their phone, without calling back and forth.' },
  { image: '/images/pms-bookings.webp', w: 1200, h: 641, url: 'Bookings', tag: 'Front desk', title: 'The booking lands at reception, already paid', copy: 'Guest name, room, dates and “Paid in full” arrive together. Nobody copies details from WhatsApp into a notebook.' },
  { image: '/images/pms-booking-detail.webp', w: 1200, h: 669, url: 'Booking RES-12F6671D', tag: 'Arrival', title: 'Check the guest in with one tap', copy: 'Room, dates, payment and balance sit on one screen. Made a mistake? Undo it, and the change is written to the activity log.' },
  { image: '/images/pms-dashboard.webp', w: 1200, h: 770, url: 'Dashboard', tag: 'Owner', title: 'You see the whole day at a glance', copy: 'Arrivals, departures, guests in house and rooms free tonight, from your phone, wherever you are.' },
];

const steps = [
  { title: 'Tell us about your property', copy: 'Register your hotel or guest house and add what your guests need to know.' },
  { title: 'Add rooms and your MoMo wallet', copy: 'Room types, rates, photos, availability and your hotel’s payment account.' },
  { title: 'Share your link, take bookings', copy: 'Put your booking website on WhatsApp, Instagram or Google and start receiving paid reservations.' },
];

function useReveal() {
  const ref = useRef(null);
  useEffect(() => {
    const items = ref.current?.querySelectorAll('.lp-reveal') || [];
    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      items.forEach(item => item.classList.add('is-in'));
      return undefined;
    }
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add('is-in'); observer.unobserve(entry.target); }
    }), { threshold: 0.15, rootMargin: '0px 0px -8% 0px' });
    items.forEach(item => observer.observe(item));
    return () => observer.disconnect();
  }, []);
  return ref;
}

export default function LandingPage() {
  const pricing = useQuery({
    queryKey: ['public-pricing'],
    queryFn: () => api.get('/public/pricing', { skipErrorToast: true }).then((response) => response.data.data),
    staleTime: 5 * 60 * 1000,
  });
  const plans = pricing.data || fallbackPricing;
  const pageRef = useReveal();
  const headline = ['Run', 'your', 'guest', 'house', 'or', 'hotel', 'smarter.'];

  return (
    <div ref={pageRef} className="lp min-h-screen">
      <PublicNavbar />
      <main>
        {/* HERO */}
        <section className="lp-grain relative overflow-hidden">
          <div className="mx-auto grid max-w-7xl gap-12 px-5 pb-14 pt-12 sm:px-8 sm:pt-16 lg:grid-cols-[1fr_1.05fr] lg:items-center lg:gap-10 lg:pb-24 lg:pt-20">
            <div>
              <p className="lp-mono lp-fade inline-flex items-center gap-2 rounded-full border border-[#0c2a21]/15 bg-white/60 px-3 py-1.5 text-[11px] font-semibold uppercase text-[var(--ink-soft)]">
                <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-60" /><span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600" /></span>
                For hotels &amp; guest houses in Ghana
              </p>
              <h1 className="lp-serif mt-6 text-[2.6rem] font-semibold leading-[1.02] sm:text-6xl lg:text-[4.4rem]">
                {headline.map((word, index) => <span key={index} className="lp-word" style={{ animationDelay: `${80 + index * 70}ms` }}>{word}&nbsp;</span>)}
                <span className="relative mt-1 inline-block">
                  <span className="lp-word italic text-[var(--leaf)]" style={{ animationDelay: '600ms' }}>Earn more.</span>
                  <svg className="lp-underline absolute -bottom-3 left-0 h-4 w-full" viewBox="0 0 300 16" preserveAspectRatio="none" aria-hidden="true">
                    <path d="M3 11 C 60 3, 120 4, 170 8 S 260 13, 297 5" fill="none" stroke="var(--clay)" strokeWidth="4" strokeLinecap="round" />
                  </svg>
                </span>
              </h1>
              <p className="lp-fade mt-8 max-w-xl text-lg leading-8 text-[var(--ink-soft)]" style={{ animationDelay: '750ms' }}>
                Guests book a room on your own website and pay with mobile money before they arrive. Your front desk, rooms, housekeeping and payments run from one simple app.
              </p>
              <div className="lp-fade mt-9 flex flex-col gap-3 sm:flex-row" style={{ animationDelay: '900ms' }}>
                <Link to="/register-your-hotel" className="group inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[var(--ink)] px-7 py-3 font-bold text-white transition hover:bg-[var(--leaf)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-300">
                  Start {plans.trial?.days || 14}-day free trial <ArrowRight size={18} className="transition group-hover:translate-x-1" />
                </Link>
                <a href="#features" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-[#0c2a21]/25 px-7 py-3 font-semibold transition hover:bg-white/70 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-200">
                  See the app <ArrowUpRight size={18} />
                </a>
              </div>
              <dl className="lp-fade mt-10 grid max-w-md grid-cols-3 gap-4 border-t border-[#0c2a21]/15 pt-6" style={{ animationDelay: '1050ms' }}>
                <Fact value="MoMo" label="MTN, Telecel, AT" />
                <Fact value="1 app" label="Phone or computer" />
                <Fact value={`${plans.trial?.days || 14} days`} label="Free to try" />
              </dl>
            </div>

            <div className="relative mx-auto w-full max-w-[640px] pb-10 sm:pb-16 lg:pb-0">
              <div className="lp-float-a lp-frame relative z-10 ml-auto w-[94%]">
                <div className="lp-frame-bar"><i /><i /><i /><span>Dashboard · Front desk</span></div>
                <img src="/images/pms-dashboard.webp" alt="HideOut24 front-desk dashboard showing arrivals, departures, guests in house and rooms free tonight" width="1200" height="770" fetchPriority="high" />
              </div>
              <div className="lp-float-b lp-frame absolute -bottom-2 left-0 z-20 w-[52%] sm:-bottom-4">
                <div className="lp-frame-bar"><i /><i /><i /><span>Your booking site</span></div>
                <img src="/images/pms-guest-site.webp" alt="A hotel's own booking website built with HideOut24" width="1200" height="563" />
              </div>
              <div className="absolute -top-5 right-2 z-30 w-[64%] max-w-[270px] sm:-right-3" aria-hidden="true">
                <div className="relative h-[68px]">
                  <Toast icon={BedDouble} tone="bg-emerald-600" title="New online booking" detail="Room 301 · 2 nights" />
                  <Toast icon={CircleDollarSign} tone="bg-[var(--clay)]" title="GHS 700 received" detail="MTN MoMo · verified" />
                  <Toast icon={BadgeCheck} tone="bg-[var(--ink)]" title="Ama Mensah checked in" detail="Room 301 · just now" />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* TICKER */}
        <div className="overflow-hidden border-y border-[#0c2a21]/80 bg-[var(--ink)] py-3.5 text-[var(--paper)]" aria-hidden="true">
          <div className="lp-ticker lp-mono text-xs uppercase">
            {[...tickerItems, ...tickerItems].map((item, index) => (
              <span key={index} className="flex shrink-0 items-center gap-3 px-6"><span className="h-1.5 w-1.5 rounded-full bg-[var(--mint)]" />{item}</span>
            ))}
          </div>
        </div>

        {/* WALKTHROUGH */}
        <Walkthrough />

        {/* MONEY */}
        <section className="bg-[var(--paper-2)]">
          <div className="mx-auto grid max-w-7xl gap-12 px-5 py-20 sm:px-8 md:py-28 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
            <div className="lp-reveal">
              <p className="lp-mono text-xs font-semibold uppercase text-[var(--leaf)]">Getting paid</p>
              <h2 className="lp-serif mt-3 text-4xl font-semibold leading-[1.08] sm:text-5xl">The money goes to <em className="text-[var(--leaf)]">your</em> wallet. Not a receptionist’s phone.</h2>
              <p className="mt-6 max-w-xl text-lg leading-8 text-[var(--ink-soft)]">Connect your hotel’s own Moolre wallet and accept MTN MoMo, Telecel Cash and AT Money online. Each payment is checked before it is recorded against the right booking, so reception never re-types it.</p>
              <p className="mt-4 max-w-xl text-sm leading-6 text-[var(--ink-soft)]/80">You manage and withdraw the money through your own Moolre account. Same-day availability depends on Moolre and the mobile-money network’s processing times.</p>
            </div>
            <div className="lp-reveal mx-auto w-full max-w-sm" style={{ transitionDelay: '120ms' }}>
              <div className="lp-receipt rotate-[1.5deg] rounded-t-xl p-7 shadow-[0_30px_60px_-25px_rgba(12,42,33,.45)]">
                <div className="flex items-center justify-between"><p className="lp-mono text-[11px] uppercase text-[var(--ink-soft)]">Payment receipt</p><Smartphone size={18} className="text-[var(--leaf)]" /></div>
                <p className="lp-serif mt-4 text-4xl font-semibold">GHS 700.00</p>
                <div className="lp-mono mt-6 space-y-2.5 border-t border-dashed border-[#0c2a21]/25 pt-5 text-xs">
                  <Row k="Guest" v="Ama Mensah" />
                  <Row k="Room" v="301 · Executive" />
                  <Row k="Stay" v="Nov 30 → Dec 2" />
                  <Row k="Method" v="MTN MoMo" />
                  <Row k="Paid to" v="Your hotel wallet" />
                </div>
                <div className="relative mt-6 flex justify-end">
                  <span className="lp-stamp lp-mono inline-block rounded-md border-2 border-emerald-700 px-3 py-1 text-sm font-bold uppercase text-emerald-700">Paid in full</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* PRICING */}
        <section id="pricing" className="scroll-mt-20 bg-[var(--ink)] text-white">
          <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 md:py-28">
            <div className="lp-reveal max-w-3xl">
              <p className="lp-mono text-xs font-semibold uppercase text-[var(--mint)]">Pricing</p>
              <h2 className="lp-serif mt-3 text-4xl font-semibold sm:text-5xl">Every feature on every plan. Pay for the size you are.</h2>
              <p className="mt-5 text-lg leading-8 text-white/70">Try it free for {plans.trial?.days || 14} days with up to {plans.trial?.rooms || 20} rooms and {plans.trial?.staff || 5} staff accounts.</p>
            </div>
            <div className="mt-12 grid gap-5 lg:grid-cols-3">
              {(plans.packages || []).map((plan, index) => (
                <div key={plan.code} className="lp-reveal flex" style={{ transitionDelay: `${index * 100}ms` }}><PricingCard plan={plan} featured={index === 1} /></div>
              ))}
              {plans.custom && <div className="lp-reveal flex" style={{ transitionDelay: '200ms' }}><CustomPricingCard plan={plans.custom} /></div>}
            </div>
            <div className="mt-10 grid gap-x-8 gap-y-3 border-t border-white/10 pt-8 sm:grid-cols-2 lg:grid-cols-3">
              {included.map(item => <p key={item} className="flex items-center gap-3 text-sm text-white/80"><Check size={16} className="shrink-0 text-[var(--mint)]" />{item}</p>)}
            </div>
            <p className="mt-6 text-sm text-white/50">Prices are billed in Ghana cedis. Longer subscriptions may qualify for automatic discounts shown during checkout.</p>
          </div>
        </section>

        {/* GET STARTED + CONTACT */}
        <section id="contact" className="scroll-mt-20">
          <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 md:py-28">
            <div className="lp-reveal max-w-2xl">
              <p className="lp-mono text-xs font-semibold uppercase text-[var(--leaf)]">Getting started</p>
              <h2 className="lp-serif mt-3 text-4xl font-semibold sm:text-5xl">From sign-up to your first online booking.</h2>
            </div>
            <ol className="mt-12 grid gap-8 md:grid-cols-3 md:gap-6">
              {steps.map((step, index) => (
                <li key={step.title} className="lp-reveal relative border-t-2 border-[var(--ink)] pt-6" style={{ transitionDelay: `${index * 120}ms` }}>
                  <span className="lp-serif text-5xl font-semibold italic text-[var(--clay)]">{index + 1}</span>
                  <h3 className="mt-3 text-xl font-bold">{step.title}</h3>
                  <p className="mt-2 leading-7 text-[var(--ink-soft)]">{step.copy}</p>
                </li>
              ))}
            </ol>

            <div className="lp-reveal mt-16 flex flex-col gap-8 rounded-3xl bg-[var(--leaf)] p-8 text-white sm:p-12 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="lp-serif text-3xl font-semibold sm:text-4xl">Questions first? Talk to a person.</h2>
                <p className="mt-3 max-w-xl text-white/80">Ask us about pricing, setup, online bookings or mobile-money payments on WhatsApp. Or just start the free trial.</p>
              </div>
              <div className="flex w-full flex-col gap-3 sm:w-auto">
                <Link to="/register-your-hotel" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-white px-7 py-3 font-bold text-[var(--ink)] transition hover:bg-[var(--paper)]">Start free trial <ArrowRight size={18} /></Link>
                <div className="flex flex-col gap-3 sm:flex-row">
                  {whatsappContacts.map(contact => (
                    <a key={contact.label} href={contact.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-white/40 px-5 py-3 font-semibold transition hover:bg-white/10">
                      <MessageCircle size={18} /> {contact.label}
                    </a>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#0c2a21]/15">
        <div className="mx-auto flex max-w-7xl flex-col gap-5 px-5 py-8 text-sm text-[var(--ink-soft)] sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div><p className="lp-serif text-lg font-semibold text-[var(--ink)]">HideOut24</p><p className="mt-1">Hotel management and direct booking, made clearer.</p></div>
          <div className="flex flex-wrap gap-5"><a href="#features" className="hover:text-[var(--leaf)]">How it works</a><a href="#pricing" className="hover:text-[var(--leaf)]">Pricing</a><Link to="/for-hotels" className="hover:text-[var(--leaf)]">For hotels</Link></div>
        </div>
      </footer>
    </div>
  );
}

function Walkthrough() {
  const [active, setActive] = useState(0);
  const stepRefs = useRef([]);
  useEffect(() => {
    let frame = 0;
    // The step whose middle is closest to the middle of the screen is the one shown.
    const update = () => {
      frame = 0;
      const middle = window.innerHeight / 2;
      let best = 0;
      let bestDistance = Infinity;
      stepRefs.current.forEach((step, index) => {
        if (!step) return;
        const box = step.getBoundingClientRect();
        const distance = Math.abs(box.top + box.height / 2 - middle);
        if (distance < bestDistance) { bestDistance = distance; best = index; }
      });
      setActive(best);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); cancelAnimationFrame(frame); };
  }, []);
  const current = walkthrough[active];

  return (
    <section id="features" className="scroll-mt-16">
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 md:py-28">
        <div className="lp-reveal max-w-2xl">
          <p className="lp-mono text-xs font-semibold uppercase text-[var(--leaf)]">The real app, not a mock-up</p>
          <h2 className="lp-serif mt-3 text-4xl font-semibold leading-[1.08] sm:text-5xl">Follow one booking from a guest’s phone to your front desk.</h2>
        </div>
        <div className="mt-14 grid gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
          <ol className="space-y-12 lg:space-y-[28vh] lg:py-[12vh]">
            {walkthrough.map((step, index) => (
              <li key={step.title} ref={element => { stepRefs.current[index] = element; }} data-index={index} className={`lp-step pl-6 ${active === index ? 'is-active' : ''}`}>
                <p className="lp-mono text-[11px] font-semibold uppercase text-[var(--clay)]">{String(index + 1).padStart(2, '0')} · {step.tag}</p>
                <h3 className="lp-serif mt-2 text-2xl font-semibold sm:text-3xl">{step.title}</h3>
                <p className="mt-3 leading-7 text-[var(--ink-soft)]">{step.copy}</p>
                <div className="lp-frame mt-6 lg:hidden">
                  <div className="lp-frame-bar"><i /><i /><i /><span>{step.url}</span></div>
                  <img src={step.image} alt={step.title} width={step.w} height={step.h} loading="lazy" />
                </div>
              </li>
            ))}
          </ol>
          <div className="hidden lg:block">
            <div className="sticky top-28">
              <div className="lp-frame">
                <div className="lp-frame-bar"><i /><i /><i /><span>{current.url}</span><span className="ml-auto lp-mono text-[10px] uppercase text-[var(--leaf)]">{active + 1} / {walkthrough.length}</span></div>
                <div className="relative aspect-[16/10] bg-[#f8fafc]">
                  {walkthrough.map((step, index) => (
                    <img key={step.image} src={step.image} alt={index === active ? step.title : ''} aria-hidden={index !== active} width={step.w} height={step.h} loading="lazy" className={`lp-shot h-full w-full object-cover object-top ${index === active ? 'is-active' : ''}`} />
                  ))}
                </div>
              </div>
              <div className="mt-5 flex gap-2" aria-hidden="true">
                {walkthrough.map((step, index) => <span key={step.title} className={`h-1 flex-1 rounded-full transition-colors duration-500 ${index <= active ? 'bg-[var(--leaf)]' : 'bg-[#0c2a21]/15'}`} />)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Fact({ value, label }) {
  return <div><dt className="lp-serif text-2xl font-semibold">{value}</dt><dd className="mt-1 text-xs text-[var(--ink-soft)]">{label}</dd></div>;
}

function Toast({ icon: Icon, tone, title, detail }) {
  return (
    <div className="lp-toast absolute inset-x-0 top-0 flex items-center gap-3 rounded-2xl border border-[#0c2a21]/10 bg-white/95 p-3 shadow-[0_18px_40px_-18px_rgba(12,42,33,.5)] backdrop-blur">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white ${tone}`}><Icon size={19} /></span>
      <span className="min-w-0"><span className="block truncate text-sm font-bold text-[var(--ink)]">{title}</span><span className="block truncate text-xs text-[var(--ink-soft)]">{detail}</span></span>
    </div>
  );
}

function Row({ k, v }) {
  return <p className="flex justify-between gap-4"><span className="text-[var(--ink-soft)]">{k}</span><span className="text-right font-semibold">{v}</span></p>;
}

function PricingCard({ plan, featured }) {
  return (
    <article className={`relative flex w-full flex-col rounded-2xl border p-7 ${featured ? 'border-transparent bg-[var(--paper)] text-[var(--ink)] shadow-2xl shadow-black/30' : 'border-white/15 bg-white/[0.04]'}`}>
      {featured && <span className="lp-mono absolute -top-3 left-6 rounded-full bg-[var(--clay)] px-3 py-1 text-[11px] font-bold uppercase text-white">Most hotels pick this</span>}
      <h3 className="text-xl font-bold">{plan.name}</h3>
      <p className={`mt-2 text-sm ${featured ? 'text-[var(--ink-soft)]' : 'text-white/60'}`}>For hotels with up to {plan.rooms} rooms</p>
      <p className="lp-serif mt-6 text-5xl font-semibold">GHS {Number(plan.monthlyPrice).toLocaleString('en-GH')}<span className={`font-sans text-sm font-normal ${featured ? 'text-[var(--ink-soft)]' : 'text-white/55'}`}> / month</span></p>
      <div className={`my-6 h-px ${featured ? 'bg-[#0c2a21]/15' : 'bg-white/10'}`} />
      <p className="flex items-center gap-2 text-sm"><Check size={16} className={featured ? 'text-[var(--leaf)]' : 'text-[var(--mint)]'} /> Up to {plan.rooms} rooms</p>
      <p className="mt-3 flex items-center gap-2 text-sm"><Check size={16} className={featured ? 'text-[var(--leaf)]' : 'text-[var(--mint)]'} /> {plan.staff} staff accounts</p>
      <Link to="/register-your-hotel" className={`mt-7 inline-flex min-h-12 items-center justify-center rounded-full px-5 py-3 font-bold transition ${featured ? 'bg-[var(--ink)] text-white hover:bg-[var(--leaf)]' : 'bg-white text-[var(--ink)] hover:bg-[var(--paper)]'}`}>Start free trial</Link>
    </article>
  );
}

function CustomPricingCard({ plan }) {
  return (
    <article className="flex w-full flex-col rounded-2xl border border-white/15 bg-white/[0.04] p-7">
      <h3 className="text-xl font-bold">{plan.name || 'Custom'}</h3>
      <p className="mt-2 text-sm text-white/60">Built around your exact property size</p>
      <p className="lp-serif mt-6 text-5xl font-semibold">GHS {Number(plan.baseFee).toLocaleString('en-GH')}<span className="font-sans text-sm font-normal text-white/55"> base / month</span></p>
      <div className="my-6 h-px bg-white/10" />
      <p className="flex items-center gap-2 text-sm"><Check size={16} className="text-[var(--mint)]" /> GHS {Number(plan.perRoom).toLocaleString('en-GH')} per room</p>
      <p className="mt-3 flex items-center gap-2 text-sm"><Check size={16} className="text-[var(--mint)]" /> GHS {Number(plan.perStaff).toLocaleString('en-GH')} per staff account</p>
      <Link to="/register-your-hotel" className="mt-7 inline-flex min-h-12 items-center justify-center rounded-full bg-white px-5 py-3 font-bold text-[var(--ink)] transition hover:bg-[var(--paper)]">Start free trial</Link>
    </article>
  );
}
