import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight, BarChart3, BedDouble, Building2, CalendarCheck2, Check,
  ChevronRight, Globe2, ShieldCheck, Sparkles,
  Users, Wallet, Wifi,
} from 'lucide-react';
import PublicNavbar from '../components/public/PublicNavbar';
import api from '../lib/axios';

const fallbackPricing = {
  packages: [
    { code: 'standard', name: 'Standard', monthlyPrice: 200, rooms: 10, staff: 2 },
    { code: 'pro', name: 'Pro', monthlyPrice: 350, rooms: 20, staff: 4 },
  ],
  custom: { name: 'Custom', baseFee: 50, perRoom: 5, perStaff: 10 },
  trial: { days: 14, rooms: 20, staff: 5 },
};

const included = ['Reservations and guest records', 'Front desk and room management', 'Housekeeping workflows', 'Payments and balances', 'Reports and activity history', 'Direct-booking hotel website'];

const hotelFeatures = [
  { icon: CalendarCheck2, title: 'Reservations made simple', copy: 'Keep upcoming stays, arrivals, departures, guest details, and balances organised in one reliable workspace.' },
  { icon: BedDouble, title: 'Rooms & housekeeping', copy: 'See which rooms are free, occupied, need cleaning, or require attention—and keep every shift in sync.' },
  { icon: Wallet, title: 'Payments you can follow', copy: 'Record payments, monitor outstanding balances, and keep a clear history from booking through checkout.' },
  { icon: BarChart3, title: 'A clearer daily picture', copy: 'Understand occupancy, revenue, and front-desk activity with reports built for practical hotel decisions.' },
  { icon: Users, title: 'The right access for each role', copy: 'Invite managers, receptionists, and housekeepers with tools suited to the work they do.' },
  { icon: Globe2, title: 'Your hotel online', copy: 'Give guests a professional booking website where they can view rooms and book directly with your property.' },
];

const steps = [
  { number: '01', title: 'Create your property', copy: 'Register your hotel and add the details guests and staff need.' },
  { number: '02', title: 'Set up rooms and your team', copy: 'Add room types, rates, staff access, and your public hotel information.' },
  { number: '03', title: 'Run each day with confidence', copy: 'Manage bookings, guests, rooms, payments, and reports from one place.' },
];

export default function LandingPage() {
  const pricing = useQuery({
    queryKey: ['public-pricing'],
    queryFn: () => api.get('/public/pricing', { skipErrorToast: true }).then((response) => response.data.data),
    staleTime: 5 * 60 * 1000,
  });
  const plans = pricing.data || fallbackPricing;
  return (
    <div className="min-h-screen bg-background text-text">
      <PublicNavbar />
      <main>
        <section className="relative isolate overflow-hidden bg-secondary-900">
          <picture aria-hidden="true" className="absolute inset-0 -z-20">
            <source media="(max-width: 767px)" srcSet="/images/discovery-hero-mobile-480.webp 480w, /images/discovery-hero-mobile-768.webp 768w" sizes="100vw" />
            <img src="/images/discovery-hero-1920.webp" alt="" className="h-full w-full object-cover object-center" width="1920" height="900" fetchPriority="high" />
          </picture>
          <div className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgba(15,23,42,0.97)_0%,rgba(15,23,42,0.88)_48%,rgba(6,78,59,0.54)_100%)]" />
          <div className="mx-auto grid max-w-7xl gap-12 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[1.08fr_0.92fr] lg:items-center lg:py-28">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-300/25 bg-emerald-300/10 px-4 py-2 text-xs font-bold uppercase tracking-[0.16em] text-emerald-100">
                <Sparkles size={15} /> Modern hotel management for Ghana
              </div>
              <h1 className="mt-6 max-w-3xl text-4xl font-black leading-[1.04] tracking-tight text-white sm:text-5xl lg:text-6xl">
                Run your hotel.<br />Welcome more guests.
              </h1>
              <p className="mt-6 max-w-2xl text-lg leading-8 text-white/75 sm:text-xl">
                HideOut24 brings reservations, rooms, housekeeping, payments, staff, and direct online bookings together—so your team can focus on a better guest experience.
              </p>
              <div className="mt-9 flex flex-col gap-3 sm:flex-row">
                <Link to="/register-your-hotel" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary-500 px-6 py-3 font-bold text-white shadow-xl shadow-primary-900/30 transition hover:bg-primary-400 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-300">
                  Register your hotel <ArrowRight size={18} />
                </Link>
                <a href="#pricing" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-6 py-3 font-semibold text-white backdrop-blur-sm transition hover:bg-white/15 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/30">
                  View pricing <ChevronRight size={18} />
                </a>
              </div>
              <div className="mt-8 flex flex-wrap gap-x-6 gap-y-3 text-sm text-white/65">
                <span className="inline-flex items-center gap-2"><ShieldCheck size={17} className="text-emerald-300" /> Secure property workspace</span>
                <span className="inline-flex items-center gap-2"><Wifi size={17} className="text-emerald-300" /> Available wherever your team works</span>
              </div>
            </div>

            <div className="relative hidden lg:block">
              <div className="absolute -inset-6 rounded-[2rem] bg-primary-400/15 blur-3xl" />
              <div className="relative overflow-hidden rounded-3xl border border-white/15 bg-white/10 p-3 shadow-2xl backdrop-blur-md">
                <div className="rounded-2xl bg-white p-6">
                  <div className="flex items-center justify-between border-b border-border pb-5">
                    <div><p className="text-xs font-bold uppercase tracking-wider text-primary-700">Today at a glance</p><p className="mt-1 text-xl font-black">Good morning, Ama</p></div>
                    <span className="rounded-lg bg-success-50 px-3 py-1.5 text-xs font-bold text-success-700">Live</span>
                  </div>
                  <div className="mt-5 grid grid-cols-2 gap-3">
                    <DashboardCard icon={CalendarCheck2} label="Arrivals today" value="6" detail="4 already checked in" />
                    <DashboardCard icon={BedDouble} label="Rooms free tonight" value="8" detail="73% occupancy" />
                    <DashboardCard icon={Sparkles} label="Need cleaning" value="3" detail="2 being prepared" />
                    <DashboardCard icon={Wallet} label="Collected today" value="GHS 4,820" detail="6 payments recorded" />
                  </div>
                  <div className="mt-4 rounded-xl border border-primary-100 bg-primary-50 p-4">
                    <p className="text-xs font-bold uppercase tracking-wide text-primary-700">Next arrival</p>
                    <div className="mt-2 flex items-center justify-between gap-3"><div><p className="font-bold">Kwame Mensah</p><p className="text-xs text-text-muted">Room 204 · 2 nights</p></div><span className="rounded-lg bg-white px-3 py-2 text-xs font-bold text-primary-700 shadow-sm">View booking</span></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="border-b border-border bg-white">
          <div className="mx-auto grid max-w-7xl gap-8 px-5 py-9 sm:grid-cols-3 sm:px-8">
            <TrustItem icon={Building2} title="One connected system" copy="Front desk, rooms, guests, and money stay in sync." />
            <TrustItem icon={ShieldCheck} title="Clear staff access" copy="Each team member sees the tools they need." />
            <TrustItem icon={Globe2} title="Built for direct bookings" copy="Turn more website visitors into hotel guests." />
          </div>
        </section>

        <section id="features" className="mx-auto max-w-7xl scroll-mt-20 px-5 py-16 sm:px-8 md:py-24">
          <div className="max-w-3xl">
            <p className="text-sm font-black uppercase tracking-[0.18em] text-primary-700">Everything in one place</p>
            <h2 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">A professional operating system for your hotel</h2>
            <p className="mt-4 text-lg leading-8 text-text-muted">Replace scattered notebooks and spreadsheets with a shared, up-to-date view of the work that keeps your property moving.</p>
          </div>
          <div className="mt-11 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {hotelFeatures.map(({ icon: Icon, title, copy }) => (
              <article key={title} className="rounded-2xl border border-border bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:border-primary-200 hover:shadow-md">
                <span className="inline-flex rounded-xl bg-primary-50 p-3 text-primary-700"><Icon size={23} /></span>
                <h3 className="mt-5 text-lg font-bold">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-text-muted">{copy}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="pricing" className="scroll-mt-20 bg-secondary-900 text-white">
          <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 md:py-24">
            <div className="mx-auto max-w-3xl text-center">
              <p className="text-sm font-black uppercase tracking-[0.18em] text-emerald-300">Simple, public pricing</p>
              <h2 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">All features included. Choose the capacity you need.</h2>
              <p className="mt-5 text-lg leading-8 text-white/70">Start with a {plans.trial?.days || 14}-day free trial for up to {plans.trial?.rooms || 20} rooms and {plans.trial?.staff || 5} staff accounts. No feature is held back on smaller plans.</p>
            </div>
            <div className="mt-12 grid gap-5 lg:grid-cols-3">
              {(plans.packages || []).map((plan, index) => (
                <PricingCard key={plan.code} plan={plan} featured={index === 1} />
              ))}
              {plans.custom && <CustomPricingCard plan={plans.custom} />}
            </div>
            <div className="mt-10 grid gap-x-8 gap-y-3 rounded-2xl border border-white/10 bg-white/5 p-6 sm:grid-cols-2 lg:grid-cols-3">
              {included.map(item => <p key={item} className="flex items-center gap-3 text-sm text-white/80"><span className="rounded-full bg-primary-500 p-1 text-white"><Check size={13} /></span>{item}</p>)}
            </div>
            <p className="mt-6 text-center text-sm text-white/55">Prices are billed in Ghana cedis. Longer subscriptions may qualify for automatic discounts shown during checkout.</p>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 md:py-24">
          <div className="text-center"><p className="text-sm font-black uppercase tracking-[0.18em] text-primary-700">Simple to get started</p><h2 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">From registration to your first booking</h2></div>
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {steps.map(step => <article key={step.number} className="rounded-2xl border border-border bg-white p-7"><span className="text-sm font-black tracking-widest text-primary-600">{step.number}</span><h3 className="mt-4 text-xl font-bold">{step.title}</h3><p className="mt-2 leading-7 text-text-muted">{step.copy}</p></article>)}
          </div>
        </section>

        <section className="px-5 pb-16 sm:px-8 md:pb-24">
          <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-7 overflow-hidden rounded-3xl bg-gradient-to-br from-primary-700 to-primary-900 p-8 text-white shadow-xl sm:p-12 lg:flex-row lg:items-center">
            <div><p className="text-sm font-bold uppercase tracking-widest text-primary-200">Move your hotel forward</p><h2 className="mt-3 text-3xl font-black sm:text-4xl">Give your team one clear place to work.</h2><p className="mt-3 max-w-2xl text-white/75">Set up your property, rooms, and team, then manage every guest stay with confidence.</p></div>
            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row lg:flex-col xl:flex-row">
              <Link to="/register-your-hotel" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-6 py-3 font-bold text-primary-800 transition hover:bg-primary-50">Get started <ArrowRight size={18} /></Link>
              <Link to="/hotel/login" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/25 px-6 py-3 font-semibold text-white transition hover:bg-white/10">Staff sign in <ChevronRight size={18} /></Link>
            </div>
          </div>
        </section>
      </main>
      <footer className="border-t border-border bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-5 px-5 py-8 text-sm text-text-muted sm:flex-row sm:items-center sm:justify-between sm:px-8"><div><p className="font-black text-text">HideOut24</p><p className="mt-1">Hotel management and direct booking, made clearer.</p></div><div className="flex flex-wrap gap-5"><a href="#features" className="hover:text-primary-700">Features</a><a href="#pricing" className="hover:text-primary-700">Pricing</a><Link to="/for-hotels" className="hover:text-primary-700">For hotels</Link><Link to="/hotel/login" className="hover:text-primary-700">Staff sign in</Link></div></div>
      </footer>
    </div>
  );
}

function DashboardCard({ icon: Icon, label, value, detail }) {
  return <div className="rounded-xl border border-border bg-background p-4"><span className="flex items-center gap-2 text-xs font-semibold text-text-muted"><Icon size={15} className="text-primary-600" />{label}</span><p className="mt-3 text-2xl font-black">{value}</p><p className="mt-1 text-xs text-text-muted">{detail}</p></div>;
}

function TrustItem({ icon: Icon, title, copy }) {
  return <div className="flex gap-4"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-700"><Icon size={21} /></span><div><h2 className="font-bold">{title}</h2><p className="mt-1 text-sm leading-6 text-text-muted">{copy}</p></div></div>;
}

function PricingCard({ plan, featured }) {
  return (
    <article className={`relative flex flex-col rounded-2xl border p-7 ${featured ? 'border-primary-400 bg-white text-text shadow-2xl shadow-black/20' : 'border-white/15 bg-white/5'}`}>
      {featured && <span className="absolute -top-3 left-6 rounded-full bg-primary-500 px-3 py-1 text-xs font-bold uppercase tracking-wide text-white">Popular</span>}
      <h3 className="text-xl font-bold">{plan.name}</h3>
      <p className={`mt-2 text-sm ${featured ? 'text-text-muted' : 'text-white/60'}`}>For hotels with up to {plan.rooms} rooms</p>
      <p className="mt-6 text-4xl font-black">GHS {Number(plan.monthlyPrice).toLocaleString('en-GH')}<span className={`text-sm font-normal ${featured ? 'text-text-muted' : 'text-white/55'}`}> / month</span></p>
      <div className={`my-6 h-px ${featured ? 'bg-border' : 'bg-white/10'}`} />
      <p className="flex items-center gap-2 text-sm"><Check size={16} className="text-primary-400" /> Up to {plan.rooms} rooms</p>
      <p className="mt-3 flex items-center gap-2 text-sm"><Check size={16} className="text-primary-400" /> {plan.staff} staff accounts</p>
      <Link to="/register-your-hotel" className={`mt-7 inline-flex min-h-12 items-center justify-center rounded-xl px-5 py-3 font-bold transition ${featured ? 'bg-primary-600 text-white hover:bg-primary-700' : 'bg-white text-secondary-900 hover:bg-secondary-100'}`}>Start free trial</Link>
    </article>
  );
}

function CustomPricingCard({ plan }) {
  return (
    <article className="flex flex-col rounded-2xl border border-white/15 bg-white/5 p-7">
      <h3 className="text-xl font-bold">{plan.name || 'Custom'}</h3>
      <p className="mt-2 text-sm text-white/60">Build a plan around your exact property size</p>
      <p className="mt-6 text-4xl font-black">GHS {Number(plan.baseFee).toLocaleString('en-GH')}<span className="text-sm font-normal text-white/55"> base / month</span></p>
      <div className="my-6 h-px bg-white/10" />
      <p className="flex items-center gap-2 text-sm"><Check size={16} className="text-primary-400" /> GHS {Number(plan.perRoom).toLocaleString('en-GH')} per room</p>
      <p className="mt-3 flex items-center gap-2 text-sm"><Check size={16} className="text-primary-400" /> GHS {Number(plan.perStaff).toLocaleString('en-GH')} per staff account</p>
      <Link to="/register-your-hotel" className="mt-7 inline-flex min-h-12 items-center justify-center rounded-xl bg-white px-5 py-3 font-bold text-secondary-900 transition hover:bg-secondary-100">Start free trial</Link>
    </article>
  );
}
