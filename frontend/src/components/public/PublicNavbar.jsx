import { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Menu, X, User, LogOut, Calendar } from 'lucide-react';
import PublicAuthModal from "./PublicAuthModal"; // Correct relative path
import BrandMark from '../ui/BrandMark';
import { useHotelWebsite } from '../../lib/hotelWebsite';

export default function PublicNavbar() {
  const hotelWebsite = useHotelWebsite();
  const homePath = hotelWebsite ? `/public/${hotelWebsite.propertyCode}` : '/';
  const [isOpen, setIsOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const isMarketingSite = !hotelWebsite && ['/', '/for-hotels'].includes(location.pathname);
  useEffect(() => { setIsOpen(false); }, [location.pathname]);
  
  // 🛡️ STRICT ISOLATION: Read ONLY from public guest localStorage.
  // We completely ignore the PMS authStore so staff logins never leak here.
  const [guestInfo, setGuestInfo] = useState(null);

  useEffect(() => {
    const syncGuest = () => {
      const str = localStorage.getItem('guestInfo');
      try {
        setGuestInfo(str && str !== 'undefined' ? JSON.parse(str) : null);
      } catch {
        setGuestInfo(null);
      }
    };
    syncGuest();
    window.addEventListener('storage', syncGuest);
    window.addEventListener('guest-session-changed', syncGuest);
    return () => {
      window.removeEventListener('storage', syncGuest);
      window.removeEventListener('guest-session-changed', syncGuest);
    };
  }, []);

  const isAuthenticated = !!guestInfo;

  const handleLogout = () => {
    // 🛡️ Clear ONLY the public guest keys
    localStorage.removeItem('guestInfo');
    localStorage.removeItem('guestToken');
    setGuestInfo(null);
    window.dispatchEvent(new Event('guest-session-changed'));
    navigate(homePath);
    setIsOpen(false);
  };

  return (
    <>
      <nav className="sticky top-0 z-50 bg-surface/80 backdrop-blur-md border-b border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <Link to={homePath} className="flex items-center gap-2 group">
              <BrandMark className="h-9 w-9" />
              <span className="text-xl font-black text-text tracking-tight">{hotelWebsite?.propertyName || 'HideOut24'}</span>
            </Link>

            <div className="hidden lg:flex items-center gap-8">
              {hotelWebsite ? <Link to={homePath} className="text-sm font-semibold text-text-muted hover:text-primary-600 transition">Rooms & availability</Link> : <><a href="/#features" className="text-sm font-semibold text-text-muted hover:text-primary-600 transition">Features</a><a href="/#pricing" className="text-sm font-semibold text-text-muted hover:text-primary-600 transition">Pricing</a><Link to="/for-hotels" className="text-sm font-semibold text-text-muted hover:text-primary-600 transition">For Hotels</Link></>}
              
              {isMarketingSite ? (
                <div className="flex items-center gap-3">
                  <Link to="/hotel/login" className="inline-flex min-h-11 items-center px-3 text-sm font-semibold text-text hover:text-primary-700">Staff sign in</Link>
                  <Link to="/register-your-hotel" className="inline-flex min-h-11 items-center rounded-lg bg-primary-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-primary-700">Get started</Link>
                </div>
              ) : isAuthenticated ? (
                <>
                  <Link to="/public/reservations" className="text-sm font-semibold text-text-muted hover:text-primary-600 transition flex items-center gap-1.5">
                    <Calendar size={16} /> My Bookings
                  </Link>
                  <div className="flex items-center gap-3 pl-4 border-l border-border">
                    <Link to="/public/profile" title="My profile" className="flex items-center gap-2 rounded-lg px-2 py-1 text-sm font-medium text-text transition hover:bg-secondary-50 hover:text-primary-600">
                      <User size={16} className="text-primary-600" />
                      {/* 🛡️ Display public guest name */}
                      <span>{guestInfo?.fullName || guestInfo?.phone || 'Guest'}</span>
                    </Link>
                    <button onClick={handleLogout} className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-semibold text-danger-600 bg-danger-50 hover:bg-danger-100 rounded-lg transition">
                      <LogOut size={16} /> Logout
                    </button>
                  </div>
                </>
              ) : (
                <button onClick={() => setIsAuthModalOpen(true)} className="px-4 py-2 text-sm font-semibold text-white bg-primary-600 hover:bg-primary-700 rounded-lg transition shadow-sm shadow-primary-600/20">
                  Sign In
                </button>
              )}
            </div>

            <button onClick={() => setIsOpen(!isOpen)} aria-expanded={isOpen} aria-controls="public-mobile-menu" className="lg:hidden p-2 rounded-lg text-text-muted hover:bg-secondary-100 transition" aria-label="Toggle menu">
              {isOpen ? <X size={24} /> : <Menu size={24} />}
            </button>
          </div>
        </div>

        {isOpen && (
          <div id="public-mobile-menu" className="lg:hidden border-t border-border bg-surface shadow-lg">
            <div className="px-4 py-4 space-y-3">
              {hotelWebsite ? <Link to={homePath} onClick={() => setIsOpen(false)} className="block px-3 py-2.5 text-base font-medium text-text hover:bg-secondary-50 rounded-lg transition">Rooms & availability</Link> : <><a href="/#features" onClick={() => setIsOpen(false)} className="block min-h-11 rounded-lg px-3 py-2.5 text-base font-medium text-text hover:bg-secondary-50">Features</a><a href="/#pricing" onClick={() => setIsOpen(false)} className="block min-h-11 rounded-lg px-3 py-2.5 text-base font-medium text-text hover:bg-secondary-50">Pricing</a><Link to="/for-hotels" onClick={() => setIsOpen(false)} className="block min-h-11 rounded-lg bg-primary-50 px-3 py-2.5 text-base font-semibold text-primary-700 hover:bg-primary-100">For Hotels · Manage your property</Link></>}
              
              {isMarketingSite ? (
                <div className="space-y-2 border-t border-border pt-3">
                  <Link to="/hotel/login" onClick={() => setIsOpen(false)} className="block min-h-11 rounded-lg px-3 py-2.5 text-center text-base font-semibold text-text hover:bg-secondary-50">Staff sign in</Link>
                  <Link to="/register-your-hotel" onClick={() => setIsOpen(false)} className="block min-h-11 rounded-lg bg-primary-600 px-4 py-2.5 text-center text-base font-semibold text-white hover:bg-primary-700">Get started</Link>
                </div>
              ) : isAuthenticated ? (
                <>
                  <Link to="/public/reservations" onClick={() => setIsOpen(false)} className="block px-3 py-2.5 text-base font-medium text-text hover:bg-secondary-50 rounded-lg transition flex items-center gap-2">
                    <Calendar size={18} className="text-primary-600" /> My Bookings
                  </Link>
                  <div className="pt-3 border-t border-border">
                    <Link to="/public/profile" onClick={() => setIsOpen(false)} className="px-3 py-2.5 text-base font-medium text-text hover:bg-secondary-50 rounded-lg transition flex items-center gap-2">
                      <User size={18} className="text-primary-600" />
                      My profile · {guestInfo?.fullName || guestInfo?.phone || 'Guest'}
                    </Link>
                    <button onClick={handleLogout} className="w-full mt-2 flex items-center justify-center gap-2 px-3 py-2.5 text-base font-semibold text-danger-600 bg-danger-50 hover:bg-danger-100 rounded-lg transition">
                      <LogOut size={18} /> Logout
                    </button>
                  </div>
                </>
              ) : (
                <button onClick={() => { setIsAuthModalOpen(true); setIsOpen(false); }} className="block w-full text-center px-4 py-2.5 text-base font-semibold text-white bg-primary-600 hover:bg-primary-700 rounded-lg transition">
                  Sign In
                </button>
              )}
            </div>
          </div>
        )}
      </nav>

      {/* Render the Auth Modal */}
      <PublicAuthModal 
        isOpen={isAuthModalOpen} 
        onClose={() => {
          setIsAuthModalOpen(false);
          // 🛡️ Re-read localStorage immediately so the navbar updates without a refresh
          const str = localStorage.getItem('guestInfo');
          setGuestInfo(str && str !== 'undefined' ? JSON.parse(str) : null);
        }} 
      />
    </>
  );
}
