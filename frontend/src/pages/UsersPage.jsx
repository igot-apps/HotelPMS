import { SkeletonTableRows } from '../components/ui/Skeleton';
import ResponsiveTable from '../components/ui/ResponsiveTable';
// frontend/src/pages/UsersPage.jsx
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getUsers, inviteStaff, resendStaffInvitation, updateUser, deactivateUser } from '../api/users';
import { getProperties, setHousekeepingEnabled } from '../api/properties';
import { useAuthStore } from '../store/authStore'; // ✅ ADDED: To get the current user's propertyId
import UserModal from '../components/users/UserModal';
import OnlineRoomPermission from '../components/users/OnlineRoomPermission';
import RequirePermission from '../components/RequirePermission';
import toast from 'react-hot-toast';
import { Shield, Plus, Edit2, Trash2, Search, Building2, Sparkles } from 'lucide-react';
import EmptyState from '../components/ui/EmptyState';

import AllowanceHint from '../components/billing/AllowanceHint';
export default function UsersPage() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user); // ✅ ADDED: Get logged-in user data
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [emailDelivery, setEmailDelivery] = useState(null);
  const [permissionUser, setPermissionUser] = useState(null);

  const { data: usersData, isLoading } = useQuery({
    queryKey: ['users'],
    queryFn: () => getUsers({ limit: 100 }).then(res => res.data.data),
  });

  const users = usersData || [];
  const { data: propertyData } = useQuery({ queryKey: ['properties'], queryFn: () => getProperties({ limit: 50 }).then(res => res.data.data), enabled: Boolean(user?.propertyId) });
  const property = propertyData?.find(item => item.propertyId === user?.propertyId);
  const housekeepingEnabled = property?.housekeepingEnabled ?? user?.housekeepingEnabled ?? false;
  const housekeepingMutation = useMutation({ mutationFn: setHousekeepingEnabled, onSuccess: (response) => {
    const enabled = response.data.data.housekeepingEnabled;
    useAuthStore.setState(state => ({ user: { ...state.user, housekeepingEnabled: enabled } }));
    queryClient.invalidateQueries({ queryKey: ['properties'] });
    toast.success(enabled ? 'Housekeeping is on.' : 'Housekeeping is off. Reception can still update rooms.');
  }, onError: err => toast.error(err.response?.data?.message || 'Could not update Housekeeping.') });

  const filteredUsers = users.filter(u =>
    u.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
    u.username.toLowerCase().includes(searchTerm.toLowerCase()) ||
    u.role?.roleName.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const mutation = useMutation({
    mutationFn: ({ id, data }) => id ? updateUser(id, data) : inviteStaff(data),
    onSuccess: (response) => {
      if (response.data.data?.delivery) setEmailDelivery(response.data.data.delivery);
      queryClient.invalidateQueries({ queryKey: ['users'] });
      if (editingUser) toast.success('User updated!');
      setIsModalOpen(false);
      setEditingUser(null);
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to save user'),
  });

  const deactivateMutation = useMutation({
    mutationFn: (id) => deactivateUser(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success('User deactivated.');
    },
  });

  const resendMutation = useMutation({
    mutationFn: resendStaffInvitation,
    onSuccess: (response) => { setEmailDelivery(response.data.data.delivery); },
    onError: (error) => toast.error(error.response?.data?.message || 'Could not resend invitation.'),
  });

  const handleSave = (data) => {
    if (editingUser) {
      mutation.mutate({ id: editingUser.userId, data });
    } else {
      // ✅ CRITICAL FIX: Inject the current user's propertyId so the backend knows which hotel this staff belongs to
      const payload = { ...data, propertyId: user.propertyId };
      mutation.mutate({ data: payload });
    }
  };

  const handleDeactivate = (id, name) => {
    if (window.confirm(`Deactivate ${name}? They will no longer be able to log in.`)) {
      deactivateMutation.mutate(id);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="page-title flex items-center gap-2">
            <Shield size={24} className="text-primary-500" /> Staff Management
          </h1>
          <p className="text-text-muted text-sm mt-1">Manage system users, roles, and property assignments.</p>
        <div className="mt-1"><AllowanceHint kind="staff" /></div>
        </div>
        <RequirePermission permission="CanManageStaffAndRoles">
          <button onClick={() => { setEditingUser(null); setIsModalOpen(true); }} className="inline-flex items-center gap-2 px-4 py-2 bg-primary-600 text-text-inverted text-sm font-semibold rounded-lg hover:bg-primary-700 transition shadow-sm">
            <Plus size={16} /> Invite staff
          </button>
        </RequirePermission>
      </div>

      <section className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div><h2 className="flex items-center gap-2 font-bold text-text"><Sparkles size={18} className="text-primary-600" /> Housekeeping</h2><p className="mt-1 text-sm text-text-muted">{housekeepingEnabled ? 'Housekeepers can see room readiness and mark rooms ready. Reception keeps its room controls.' : 'Turn on to invite housekeepers and give them a simple room cleaning view. Reception can still update rooms while this is off.'}</p></div>
        <label className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-3 text-sm font-semibold text-text"><input type="checkbox" role="switch" aria-label="Enable Housekeeping" checked={housekeepingEnabled} disabled={!property || housekeepingMutation.isPending} onChange={event => housekeepingMutation.mutate(event.target.checked)} className="h-5 w-5 accent-primary-600" />{housekeepingEnabled ? 'On' : 'Off'}</label>
      </section>

      {emailDelivery && (
        <section className={`space-y-3 rounded-xl border p-5 ${emailDelivery.mode === 'failed' ? 'border-danger-200 bg-danger-50' : 'border-primary-200 bg-primary-50'}`}>
          <h2 className="font-bold text-text">{emailDelivery.mode === 'resend' ? 'Invitation submitted for delivery' : emailDelivery.mode === 'failed' ? 'Invitation email could not be sent' : 'Simulated email — no email was sent'}</h2>
          <p className="text-sm text-text-muted">To: {emailDelivery.to}</p>
          {emailDelivery.mode === 'resend' && <p className="text-sm text-text">Resend accepted the email. The staff member can use its link to set their password within 24 hours.</p>}
          {emailDelivery.mode === 'failed' && <p role="alert" className="text-sm text-danger-700">{emailDelivery.message}</p>}
          {emailDelivery.mode === 'simulation' && <><p className="text-sm text-text">Share this link with the staff member. It expires in 24 hours and works once.</p><input aria-label="Staff setup link" readOnly value={emailDelivery.setupUrl} onFocus={(event) => event.target.select()} className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text" /></>}
          <div className="flex flex-wrap gap-3">
            {emailDelivery.mode === 'simulation' && <button onClick={async () => { try { await navigator.clipboard.writeText(emailDelivery.setupUrl); toast.success('Link copied.'); } catch { toast.error('Select and copy the link above.'); } }} className="rounded-lg bg-primary-600 px-4 py-2 text-sm text-white">Copy setup link</button>}
            <button onClick={() => setEmailDelivery(null)} className="px-4 py-2 text-sm text-text">Dismiss</button>
          </div>
        </section>
      )}

      {permissionUser && <OnlineRoomPermission key={`online-${permissionUser.userId}`} user={permissionUser} />}
      {permissionUser && <section className="space-y-2 rounded-xl border border-primary-200 bg-surface p-4 text-sm"><div className="flex items-start justify-between gap-3"><h2 className="font-bold text-text">What {permissionUser.fullName} can do</h2><button type="button" onClick={() => setPermissionUser(null)} className="min-h-10 rounded-lg border border-border px-3 text-xs font-semibold text-text">Close</button></div><p className="text-text-muted">Receptionists extend and shorten stays (unused nights only), check guests out with a balance owing, correct manual payments, undo mistaken check-ins and checkouts, restore bookings and transfer rooms. Everything is audited.</p><p className="text-text-muted"><strong className="text-text">A manager approves:</strong> refunds and recording an earlier departure for a forgotten checkout.</p></section>}
      <div className="bg-surface border border-border rounded-xl shadow-sm overflow-hidden">
        <div className="p-4 border-b border-border">
          <div className="relative max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" size={16} />
            <input type="text" placeholder="Search staff..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="w-full pl-9 pr-4 py-2 bg-background border border-border rounded-lg text-sm text-text placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary-500/20" />
          </div>
        </div>
        <div className="overflow-x-auto">
          <ResponsiveTable className="w-full text-left">
            <thead className="bg-secondary-50/50 border-b border-border">
              <tr>
                <th className="px-6 py-3 text-xs font-semibold text-text-muted uppercase">Staff Member</th>
                <th className="px-6 py-3 text-xs font-semibold text-text-muted uppercase">Role</th>
                <th className="px-6 py-3 text-xs font-semibold text-text-muted uppercase">Property</th>
                <th className="px-6 py-3 text-xs font-semibold text-text-muted uppercase">Status</th>
                <th className="px-6 py-3 text-xs font-semibold text-text-muted uppercase text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <SkeletonTableRows colSpan="5" rows={4} label="Loading staff…" />
              ) : filteredUsers.length === 0 ? (
                <tr><td colSpan="5" className="p-0"><EmptyState icon={Shield} title="No staff members found">Add your front desk, housekeeping and managers so each person signs in with their own account.</EmptyState></td></tr>
              ) : (
                filteredUsers.map((user) => (
                  <tr key={user.userId} className="border-b border-border last:border-0 hover:bg-secondary-50/50 transition">
                    <td className="px-6 py-4">
                      <p className="text-sm font-bold text-text">{user.fullName}</p>
                      <p className="text-xs text-text-muted">@{user.username} • {user.email || 'No email'}</p>
                    </td>
                    <td className="px-6 py-4">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-primary-50 text-primary-700">
                        <Shield size={12} /> {user.role?.roleName}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm text-text-muted flex items-center gap-1.5">
                      <Building2 size={14} /> {user.property?.propertyName || 'Unassigned'}
                    </td>
                    <td className="px-6 py-4">
                      <span className={`px-2.5 py-1 rounded-md text-xs font-bold ${user.isActive ? 'bg-success-50 text-success-700' : 'bg-danger-50 text-danger-700'}`}>
                        {user.invitationPending ? 'Pending invitation' : user.isActive ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {user.role?.roleName === 'Receptionist' && <button onClick={() => setPermissionUser(user)} className="min-h-11 rounded-lg border border-border px-3 py-2 text-xs font-semibold text-primary-700">Permissions</button>}
                        {user.invitationPending && <button disabled={resendMutation.isPending} onClick={() => resendMutation.mutate(user.userId)} className="text-xs font-semibold text-primary-600 disabled:opacity-50">Resend invite</button>}
                        <RequirePermission permission="CanManageStaffAndRoles">
                          <button disabled={!['Receptionist', 'Housekeeper'].includes(user.role?.roleName)} onClick={() => { setEditingUser(user); setIsModalOpen(true); }} className="p-2 rounded-lg hover:bg-secondary-100 text-text-muted transition disabled:opacity-30" title="Edit User">
                            <Edit2 size={16} />
                          </button>
                        </RequirePermission>
                        <RequirePermission permission="CanManageStaffAndRoles">
                          <button onClick={() => handleDeactivate(user.userId, user.fullName)} className="p-2 rounded-lg hover:bg-danger-50 text-danger-600 transition" title="Disable account and cancel invitation" disabled={!['Receptionist', 'Housekeeper'].includes(user.role?.roleName) || (!user.isActive && !user.invitationPending)}>
                            <Trash2 size={16} />
                          </button>
                        </RequirePermission>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </ResponsiveTable>
        </div>
      </div>

      <UserModal 
        isOpen={isModalOpen} 
        onClose={() => { setIsModalOpen(false); setEditingUser(null); }} 
        onSubmit={handleSave} 
        isLoading={mutation.isPending} 
        editingUser={editingUser} 
        housekeepingEnabled={housekeepingEnabled}
      />
    </div>
  );
}
