import { SkeletonRows } from '../components/ui/Skeleton';
import ResponsiveTable from '../components/ui/ResponsiveTable';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Building2, CheckCircle2, CreditCard, Crown, Edit2, Gift, Globe2, MapPin, Plus, Power, PowerOff, RefreshCcw, Search, Settings2, ShieldCheck, Trash2, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import PropertyModal from '../components/catalog/PropertyModal';
import WebsiteDomainsDialog from '../components/catalog/WebsiteDomainsDialog';
import FreeAccessDialog from '../components/catalog/FreeAccessDialog';
import HotelSubscriptionDialog from '../components/catalog/HotelSubscriptionDialog';
import SubscriptionSettingsDialog from '../components/catalog/SubscriptionSettingsDialog';
import {
  createPlatformProperty,
  deactivatePlatformProperty,
  reactivatePlatformProperty,
  permanentlyDeletePlatformProperty,
  resetPlatformPropertyData,
  getPlatformProperties,
  updatePlatformProperty,
} from '../api/platformProperties';

export default function PlatformPropertiesPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [stateFilter, setStateFilter] = useState('');
  const [sort, setSort] = useState('newest');
  const [editingProperty, setEditingProperty] = useState(null);
  const [websiteProperty, setWebsiteProperty] = useState(null);
  const [freeAccessProperty, setFreeAccessProperty] = useState(null);
  const [subscriptionProperty, setSubscriptionProperty] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [deletingProperty, setDeletingProperty] = useState(null);
  const [resettingProperty, setResettingProperty] = useState(null);
  const [confirmationCode, setConfirmationCode] = useState('');
  const [administratorPassword, setAdministratorPassword] = useState('');

  const { data, isLoading, isError } = useQuery({
    queryKey: ['platformProperties', page, search, stateFilter, sort],
    queryFn: () => getPlatformProperties({ page, limit: 25, search, state: stateFilter || undefined, sort }).then((response) => response.data),
  });
  const properties = data?.data || [];
  const pagination = data?.pagination || { page: 1, totalPages: 1, total: 0 };
  const stats = data?.stats || { total: 0, active: 0, trials: 0 };

  const saveMutation = useMutation({
    mutationFn: (formData) => editingProperty
      ? updatePlatformProperty(editingProperty.propertyId, formData)
      : createPlatformProperty(formData),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['platformProperties'] });
      queryClient.invalidateQueries({ queryKey: ['properties'] });
      queryClient.invalidateQueries({ queryKey: ['publicDiscover'] });
      toast.success(editingProperty ? 'Property updated.' : 'Property created.');
      closeModal();
    },
  });

  const reactivateMutation = useMutation({
    mutationFn: reactivatePlatformProperty,
    onSuccess: (response) => {
      queryClient.invalidateQueries({ queryKey: ['platformProperties'] });
      toast.success(response.data?.message || 'Property reactivated.');
    },
    onError: (error) => toast.error(error.response?.data?.message || 'Could not reactivate property.'),
  });

  const deactivateMutation = useMutation({
    mutationFn: deactivatePlatformProperty,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['platformProperties'] });
      queryClient.invalidateQueries({ queryKey: ['properties'] });
      toast.success('Property deactivated. Its records have been retained.');
    },
    onError: (error) => toast.error(error.response?.data?.message || 'Could not deactivate property.'),
  });

  const deleteMutation = useMutation({
    mutationFn: permanentlyDeletePlatformProperty,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['platformProperties'] });
      queryClient.invalidateQueries({ queryKey: ['properties'] });
      queryClient.invalidateQueries({ queryKey: ['publicDiscover'] });
      if (properties.length === 1 && page > 1) setPage(page - 1);
      setDeletingProperty(null);
      setConfirmationCode('');
      toast.success('Property permanently deleted.');
    },
    onError: (error) => toast.error(error.response?.data?.message || 'Could not delete property.'),
  });

  const resetMutation = useMutation({
    mutationFn: resetPlatformPropertyData,
    onSuccess: (response) => {
      queryClient.invalidateQueries({ queryKey: ['platformProperties'] });
      setResettingProperty(null);
      setConfirmationCode('');
      setAdministratorPassword('');
      toast.success(response.data?.message || 'Hotel data reset.');
    },
    onError: (error) => toast.error(error.response?.data?.message || 'Could not reset hotel data.'),
  });

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingProperty(null);
    saveMutation.reset();
  };

  const openAdd = () => {
    setEditingProperty(null);
    saveMutation.reset();
    setIsModalOpen(true);
  };

  const openEdit = (property) => {
    setEditingProperty(property);
    saveMutation.reset();
    setIsModalOpen(true);
  };

  const handleDeactivate = (property) => {
    const confirmed = window.confirm(
      `Deactivate ${property.propertyName}? Staff access and public booking will be disabled. Existing reservation and payment records will be retained.`
    );
    if (confirmed) deactivateMutation.mutate(property.propertyId);
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-primary-100 bg-primary-50 px-3 py-1 text-xs font-semibold text-primary-700">
            <ShieldCheck size={14} /> Platform administration
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-text">All properties</h1>
          <p className="mt-1 text-sm text-text-muted">Manage properties across the HideOut24 platform.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setSettingsOpen(true)} className="inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 py-2.5 text-sm font-semibold text-text shadow-sm transition hover:bg-secondary-50">
            <Settings2 size={16} /> Plans & pricing
          </button>
          <button onClick={openAdd} className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary-600 px-4 py-2.5 text-sm font-semibold text-text-inverted shadow-sm transition hover:bg-primary-700">
            <Plus size={16} /> Add property
          </button>
        </div>
      </header>

      {/* Click a card to show only those hotels; click again (or All) to clear. */}
      <section aria-label="Filter hotels" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ['', 'All hotels', stats.total, Building2, 'primary'],
          ['active', 'Active', stats.active, CheckCircle2, 'success'],
          ['inactive', 'Deactivated', stats.inactive, PowerOff, 'secondary'],
          ['trial', 'On trial', stats.trials, CreditCard, 'primary'],
          ['paid', 'Paid', stats.paid, Users, 'success'],
          ['expired', 'Expired', stats.expired, AlertTriangle, 'danger'],
        ].map(([key, label, value, Icon, tone]) => (
          <FilterCard key={key || 'all'} label={label} value={value ?? 0} icon={Icon} tone={tone} active={stateFilter === key} onClick={() => { setStateFilter(stateFilter === key ? '' : key); setPage(1); }} />
        ))}
      </section>

      <div className="rounded-xl border border-border bg-surface p-3 shadow-sm">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" size={17} />
          <input
            value={search}
            onChange={(event) => { setSearch(event.target.value); setPage(1); }}
            placeholder="Search properties by name, code, or location"
            className="w-full rounded-lg border border-border bg-background py-2.5 pl-10 pr-4 text-sm text-text outline-none transition placeholder:text-text-muted focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20"
          />
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm text-text-muted">Sort by
          <select value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); }} className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-text">
            <option value="newest">Newest first</option>
            <option value="name">Name (A–Z)</option>
            <option value="expiry">Subscription ending soonest</option>
          </select>
        </label>
      </div>

      <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
        {isLoading ? (
          <SkeletonRows label="Loading platform properties…" />
        ) : isError ? (
          <div className="p-12 text-center text-sm font-semibold text-danger-600">Could not load platform properties.</div>
        ) : properties.length === 0 ? (
          <div className="p-12 text-center text-sm text-text-muted">No matching properties.</div>
        ) : (
          <div className="overflow-x-auto">
            <ResponsiveTable className="w-full min-w-[850px] text-left">
              <thead className="border-b border-border bg-secondary-50/50">
                <tr>
                  <TableHead>Property</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Subscription</TableHead>
                  <TableHead>Usage</TableHead>
                  <TableHead>State</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </tr>
              </thead>
              <tbody>
                {properties.map((property) => {
                  const isActive = property.status === 'Active' && property.isActive;
                  return (
                    <tr key={property.propertyId} className="border-b border-border last:border-0 hover:bg-secondary-50/40">
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-50 text-primary-600"><Building2 size={19} /></span>
                          <span>
                            <span className="block text-sm font-semibold text-text">{property.propertyName}</span>
                            <span className="mt-0.5 block font-mono text-xs text-text-muted">{property.propertyCode} · {property.propertyType}</span>
                            {property.owner && <span className="mt-0.5 block text-xs text-text-muted">Owner: {property.owner.fullName}{property.owner.ownedProperties > 1 ? ` · owns ${property.owner.ownedProperties} properties` : ''}</span>}
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-sm text-text-muted">
                        <span className="inline-flex items-center gap-1.5"><MapPin size={14} />{[property.city, property.country].filter(Boolean).join(', ') || 'Location not set'}</span>
                        <span className="mt-1 block max-w-48 truncate text-xs">{property.address || 'No address'}</span>
                      </td>
                      <td className="px-5 py-4">
                        <span className="block text-sm font-semibold text-text">{property.subscriptionPlan || 'Trial'}</span>
                        <span className="text-xs text-text-muted">{property.subscriptionStatus || 'Unknown'}{subscriptionEnd(property) ? ` · until ${subscriptionEnd(property)}` : ''}</span>
                      </td>
                      <td className="px-5 py-4 text-sm text-text-muted">
                        <span className="font-semibold text-text">{property._count?.rooms || 0}</span> rooms
                        <span className="mx-2 text-border">·</span>
                        <span className="font-semibold text-text">{property._count?.users || 0}</span> staff
                      </td>
                      <td className="px-5 py-4">
                        <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${isActive ? 'bg-success-50 text-success-700' : 'bg-secondary-100 text-secondary-600'}`}>
                          {isActive ? 'Active' : 'Deactivated'}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex justify-end gap-1.5">
                          <button onClick={() => setSubscriptionProperty(property)} title="Subscription, overrides and history" aria-label={`Subscription for ${property.propertyName}`} className="rounded-lg p-2 text-primary-600 transition hover:bg-primary-50"><Crown size={16} /></button>
                          <button onClick={() => setWebsiteProperty(property)} title="Hotel website and domains" aria-label={`Website for ${property.propertyName}`} className="rounded-lg p-2 text-primary-600 transition hover:bg-primary-50"><Globe2 size={16} /></button>
                          {isActive && (
                            <button onClick={() => setFreeAccessProperty(property)} title="Grant free access" aria-label={`Grant free access to ${property.propertyName}`} className="rounded-lg p-2 text-success-600 transition hover:bg-success-50"><Gift size={16} /></button>
                          )}
                          <button onClick={() => openEdit(property)} title="Edit property" className="rounded-lg p-2 text-primary-600 transition hover:bg-primary-50"><Edit2 size={16} /></button>
                          <button onClick={() => { setResettingProperty(property); setConfirmationCode(''); setAdministratorPassword(''); }} disabled={resetMutation.isPending} title="Reset hotel test data" aria-label={`Reset data for ${property.propertyName}`} className="rounded-lg p-2 text-warning-700 transition hover:bg-warning-50 disabled:opacity-50"><RefreshCcw size={16} /></button>
                          {!isActive && (
                            <button onClick={() => { if (window.confirm(`Reactivate ${property.propertyName}? Staff access returns and online booking resumes if the subscription is valid.`)) reactivateMutation.mutate(property.propertyId); }} disabled={reactivateMutation.isPending} title="Reactivate property" aria-label={`Reactivate ${property.propertyName}`} className="inline-flex items-center gap-1 rounded-lg border border-success-200 px-2.5 py-1.5 text-xs font-semibold text-success-700 transition hover:bg-success-50 disabled:opacity-50"><Power size={14} /> Reactivate</button>
                          )}
                          {isActive && (
                            <button onClick={() => handleDeactivate(property)} disabled={deactivateMutation.isPending} title="Deactivate property" className="rounded-lg p-2 text-danger-600 transition hover:bg-danger-50 disabled:opacity-50"><Power size={16} /></button>
                          )}
                          <button onClick={() => { setDeletingProperty(property); setConfirmationCode(''); }} disabled={deleteMutation.isPending} title="Permanently delete property" aria-label={`Permanently delete ${property.propertyName}`} className="rounded-lg p-2 text-danger-600 transition hover:bg-danger-50 disabled:opacity-50"><Trash2 size={16} /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </ResponsiveTable>
          </div>
        )}
        {!isLoading && !isError && pagination.total > 0 && (
          <div className="flex flex-col gap-3 border-t border-border px-5 py-4 text-sm text-text-muted sm:flex-row sm:items-center sm:justify-between">
            <span>Showing {(pagination.page - 1) * pagination.limit + 1}–{Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total} properties</span>
            <div className="flex items-center gap-2">
              <button onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={pagination.page <= 1} className="rounded-lg border border-border px-3 py-1.5 font-medium text-text disabled:cursor-not-allowed disabled:opacity-40">Previous</button>
              <span>Page {pagination.page} of {Math.max(1, pagination.totalPages)}</span>
              <button onClick={() => setPage((current) => Math.min(pagination.totalPages, current + 1))} disabled={pagination.page >= pagination.totalPages} className="rounded-lg border border-border px-3 py-1.5 font-medium text-text disabled:cursor-not-allowed disabled:opacity-40">Next</button>
            </div>
          </div>
        )}
      </section>

      {deletingProperty && (
        <div className="mobile-dialog-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form role="dialog" aria-modal="true" aria-labelledby="delete-property-title" onSubmit={(event) => {
            event.preventDefault();
            if (!deleteMutation.isPending && confirmationCode === deletingProperty.propertyCode) {
              deleteMutation.mutate({ id: deletingProperty.propertyId, confirmationCode });
            }
          }} className="w-full max-w-lg space-y-4 rounded-xl bg-surface p-6 shadow-xl">
            <h2 id="delete-property-title" className="text-xl font-bold text-text">Permanently delete {deletingProperty.propertyName}?</h2>
            <p className="text-sm text-text-muted">This permanently removes the hotel, staff accounts, hotel guest records, rooms, reservations, payments, subscription records, and staff audit logs. This cannot be undone. Shared online guest accounts are retained.</p>
            <label className="block text-sm text-text">
              Type <strong className="font-mono">{deletingProperty.propertyCode}</strong> to confirm.
              <input autoFocus autoComplete="off" value={confirmationCode} onChange={(event) => setConfirmationCode(event.target.value)} disabled={deleteMutation.isPending} className="mt-2 w-full rounded-lg border border-border bg-background px-3 py-2 text-text" />
            </label>
            <div className="flex justify-end gap-3">
              <button type="button" disabled={deleteMutation.isPending} onClick={() => setDeletingProperty(null)} className="rounded-lg border border-border px-4 py-2 text-sm text-text disabled:opacity-50">Cancel</button>
              <button type="submit" disabled={deleteMutation.isPending || confirmationCode !== deletingProperty.propertyCode} className="rounded-lg bg-danger-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{deleteMutation.isPending ? 'Deleting…' : 'Permanently delete'}</button>
            </div>
          </form>
        </div>
      )}

      {resettingProperty && (
        <div className="mobile-dialog-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form role="dialog" aria-modal="true" aria-labelledby="reset-property-title" onSubmit={(event) => {
            event.preventDefault();
            if (!resetMutation.isPending && confirmationCode === resettingProperty.propertyCode && administratorPassword) {
              resetMutation.mutate({ id: resettingProperty.propertyId, confirmationCode, password: administratorPassword });
            }
          }} className="max-h-[calc(100dvh-2rem)] w-full max-w-lg space-y-4 overflow-y-auto rounded-xl bg-surface p-6 shadow-xl">
            <h2 id="reset-property-title" className="text-xl font-bold text-text">Reset data for {resettingProperty.propertyName}?</h2>
            <p className="text-sm text-text-muted">This permanently removes reservations, payments, refunds, hotel guest records, cash counts, room issues, messages, and operational history. Rooms return to available and clean.</p>
            <p className="rounded-lg bg-primary-50 p-3 text-sm font-semibold text-primary-800">Staff accounts, rooms, room types, rates, subscription, and website settings will be kept.</p>
            <label className="block text-sm text-text">
              Type <strong className="font-mono">{resettingProperty.propertyCode}</strong> to confirm.
              <input autoFocus autoComplete="off" value={confirmationCode} onChange={(event) => setConfirmationCode(event.target.value)} disabled={resetMutation.isPending} className="mt-2 min-h-11 w-full rounded-lg border border-border bg-background px-3 py-2 text-text" />
            </label>
            <label className="block text-sm text-text">
              Your platform administrator password
              <input type="password" autoComplete="current-password" value={administratorPassword} onChange={(event) => setAdministratorPassword(event.target.value)} disabled={resetMutation.isPending} className="mt-2 min-h-11 w-full rounded-lg border border-border bg-background px-3 py-2 text-text" />
            </label>
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button type="button" disabled={resetMutation.isPending} onClick={() => { setResettingProperty(null); setConfirmationCode(''); setAdministratorPassword(''); }} className="min-h-11 rounded-lg border border-border px-4 py-2 text-sm text-text disabled:opacity-50">Cancel</button>
              <button type="submit" disabled={resetMutation.isPending || confirmationCode !== resettingProperty.propertyCode || !administratorPassword} className="min-h-11 rounded-lg bg-danger-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{resetMutation.isPending ? 'Resetting…' : 'Reset hotel data'}</button>
            </div>
          </form>
        </div>
      )}

      <PropertyModal
        isOpen={isModalOpen}
        onClose={closeModal}
        onSubmit={(formData) => saveMutation.mutate(formData)}
        isLoading={saveMutation.isPending}
        initialData={editingProperty}
        error={saveMutation.error?.response?.data?.message || (saveMutation.isError ? 'Failed to save property.' : null)}
      />
      {freeAccessProperty && <FreeAccessDialog property={freeAccessProperty} onClose={() => setFreeAccessProperty(null)} />}
      {subscriptionProperty && <HotelSubscriptionDialog property={subscriptionProperty} onClose={() => setSubscriptionProperty(null)} />}
      {settingsOpen && <SubscriptionSettingsDialog onClose={() => setSettingsOpen(false)} />}
      {websiteProperty && <WebsiteDomainsDialog property={websiteProperty} onClose={() => setWebsiteProperty(null)} />}
    </div>
  );
}

const subscriptionEnd = (property) => {
  const end = property.subscriptionStatus === 'Trial' ? property.trialEndsAt : property.subscriptionEndsAt;
  return end ? new Date(end).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
};

const FILTER_TONES = { primary: 'bg-primary-50 text-primary-600', success: 'bg-success-50 text-success-600', secondary: 'bg-secondary-100 text-secondary-600', danger: 'bg-danger-50 text-danger-600' };
function FilterCard({ label, value, icon: Icon, tone, active, onClick }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className={`flex items-center gap-3 rounded-xl border p-4 text-left shadow-sm transition hover:shadow-md ${active ? 'border-primary-500 ring-2 ring-primary-500/30' : 'border-border bg-surface'}`}>
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${FILTER_TONES[tone]}`}><Icon size={18} /></span>
      <span className="min-w-0"><span className="block truncate text-xs text-text-muted">{label}</span><strong className="block text-xl text-text">{value}</strong></span>
    </button>
  );
}

function SummaryCard({ label, value, icon: Icon }) {
  return (
    <div className="flex items-center gap-4 rounded-xl border border-border bg-surface p-5 shadow-sm">
      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-50 text-primary-600"><Icon size={20} /></span>
      <span><span className="block text-sm text-text-muted">{label}</span><strong className="mt-0.5 block text-2xl text-text">{value}</strong></span>
    </div>
  );
}

function TableHead({ children, className = '' }) {
  return <th className={`px-5 py-3 text-xs font-semibold uppercase tracking-wide text-text-muted ${className}`}>{children}</th>;
}
