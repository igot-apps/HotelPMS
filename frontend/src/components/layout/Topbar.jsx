import { lazy, Suspense, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '../../store/authStore';
import { Menu, HandCoins, FileSearch } from 'lucide-react';
import { getManagerAssistantStatus } from '../../api/managerAssistant';
import ArrivalsDueButton from './ArrivalsDueButton';
import PropertySwitcher from './PropertySwitcher';
import UserMenu from './UserMenu';
import { Link } from 'react-router-dom';
import useRefundCount from '../../hooks/useRefundCount';

const ManagerAssistant = lazy(() => import('../assistant/ManagerAssistant'));

export default function Topbar({ onMenuClick, isMenuOpen, desktopHidden = false }) {
  const user = useAuthStore((state) => state.user);
  const refunds = useRefundCount();
  // Managers only: receptionists keep the fast operational screens without an assistant.
  const isManager = user?.role === 'Manager';
  const assistant = useQuery({ queryKey: ['manager-assistant-status', user?.userId, user?.propertyId], queryFn: async () => (await getManagerAssistantStatus()).data.data, enabled: isManager, staleTime: 5 * 60 * 1000, retry: false });
  const [assistantOpen, setAssistantOpen] = useState(false);

  return (
    <header className="h-16 shrink-0 gap-2 bg-surface border-b border-border flex items-center justify-between px-3 sm:px-4 md:px-8 sticky top-0 z-40">
      {/* Left Side: Mobile Menu Button & Current Property */}
      <div className="min-w-0 flex items-center gap-1 sm:gap-4">
        {/* Menu button: opens the menu on phones; hides or shows the sidebar on larger screens. */}
        <button 
          type="button"
          onClick={onMenuClick} 
          className="p-2 rounded-lg hover:bg-secondary-100 text-text-muted transition md:-ml-2"
          aria-label="Show or hide the menu"
          title={desktopHidden ? 'Show menu' : 'Hide menu'}
          aria-expanded={isMenuOpen || undefined}
          aria-controls="hotel-sidebar"
        >
          <Menu size={24} />
        </button>

        {/* Active property, always visible. Owners with several properties can switch here. */}
        <PropertySwitcher />
      </div>

      {/* Right Side: User Profile */}
      <div className="shrink-0 flex items-center gap-2 sm:gap-4 ml-auto">
        {user?.role === 'Receptionist' && <Link to="/refunds" aria-label={refunds.isError ? 'Refunds, count unavailable' : `Refunds, ${refunds.data?.ready || 0} waiting to be returned`} className="relative flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-border px-2.5 text-sm font-semibold text-primary-700 md:hidden"><HandCoins size={19} /><span>Refunds</span>{(refunds.data?.ready > 0 || refunds.isError) && <span className="absolute -right-1 -top-1 rounded-full bg-primary-100 px-1.5 text-xs font-bold text-primary-900">{refunds.isError ? '!' : refunds.data.ready > 99 ? '99+' : refunds.data.ready}</span>}</Link>}
        <ArrivalsDueButton />
        {isManager && assistant.data?.available && <button type="button" onClick={() => setAssistantOpen(true)} aria-haspopup="dialog" aria-label="Open the manager assistant" className="flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-border px-2.5 text-sm font-semibold text-primary-700 hover:bg-secondary-50"><FileSearch size={19} /><span className="hidden sm:inline">Assistant</span></button>}
        <div className="text-right hidden sm:block max-w-40 truncate">
          <p className="text-sm font-semibold text-text">{user?.fullName || 'User'}</p>
          <p className="text-xs text-text-muted">{user?.role || 'Staff'}</p>
        </div>
        <UserMenu />
      </div>
      {assistantOpen && <Suspense fallback={null}><ManagerAssistant userId={user?.userId} propertyId={user?.propertyId} onClose={() => setAssistantOpen(false)} /></Suspense>}
    </header>
  );
}
