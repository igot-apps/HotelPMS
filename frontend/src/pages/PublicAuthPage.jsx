import { Link, useLocation, useNavigate } from 'react-router-dom';
import GuestSignInForm from '../components/public/GuestSignInForm';
import BrandMark from '../components/ui/BrandMark';
import BackButton from '../components/ui/BackButton';
import './landing.css';

export default function PublicAuthPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from || '/';
  return <div className="lp flex min-h-screen flex-col">
    <header className="border-b border-[#0c2a21]/10"><div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4"><Link to="/" className="flex items-center gap-2"><BrandMark className="h-8 w-8" /><span className="lp-serif text-lg font-semibold text-[var(--ink)]">HideOut24</span></Link><BackButton fallback="/" label="Back" /></div></header>
    <main className="flex flex-1 items-center justify-center px-4 py-10"><section className="lp-fade w-full max-w-md min-w-0 rounded-3xl border border-[#0c2a21]/10 bg-white p-6 shadow-[0_30px_60px_-30px_rgba(12,42,33,0.35)] sm:p-9"><GuestSignInForm onSuccess={() => navigate(from, { replace: true })} /></section></main>
  </div>;
}
