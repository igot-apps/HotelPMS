import { useLocation, useNavigate, useParams } from 'react-router-dom';
import GuestSignInForm from '../components/public/GuestSignInForm';
import BackButton from '../components/ui/BackButton';
import './landing.css';

export default function GuestAuthPage() {
  const { propertyCode } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from || `/public/${propertyCode}`;
  return <main className="lp flex min-h-screen items-center justify-center px-4 py-8"><section className="lp-fade w-full max-w-md min-w-0 rounded-3xl border border-[#0c2a21]/10 bg-white p-6 shadow-[0_30px_60px_-30px_rgba(12,42,33,0.35)] sm:p-9"><BackButton fallback={`/public/${propertyCode}`} label="Back to hotel" className="mb-6" /><GuestSignInForm onSuccess={() => navigate(from, { replace: true })} /></section></main>;
}
