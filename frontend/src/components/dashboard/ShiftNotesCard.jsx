import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { NotebookPen } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../lib/axios';
import { useAuthStore } from '../../store/authStore';

const when = (value) => new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// Notes for the next shift. They cannot be changed or removed; a colleague marks them as read.
export default function ShiftNotesCard() {
  const userId = useAuthStore((state) => state.user?.userId);
  const client = useQueryClient();
  const [note, setNote] = useState('');
  const { data = [], isError } = useQuery({ queryKey: ['shiftNotes'], queryFn: async () => (await api.get('/dashboard/shift-notes', { skipErrorToast: true })).data.data, refetchInterval: 60000 });
  const refresh = () => client.invalidateQueries({ queryKey: ['shiftNotes'] });
  const failed = (error) => toast.error(error.response?.data?.message || 'Could not save. Try again.');
  const add = useMutation({ mutationFn: async () => api.post('/dashboard/shift-notes', { note }, { skipErrorToast: true }), onSuccess: () => { setNote(''); refresh(); toast.success('Note saved for the next shift.'); }, onError: failed });
  const read = useMutation({ mutationFn: async (id) => api.post(`/dashboard/shift-notes/${id}/acknowledge`, {}, { skipErrorToast: true }), onSuccess: refresh, onError: failed });
  if (isError) return null;
  const unread = data.filter((item) => !item.acknowledgedAt);
  const older = data.filter((item) => item.acknowledgedAt);
  const line = (item) => (
    <li key={item.shiftNoteId} className="py-3 text-sm text-text">
      <p className="whitespace-pre-wrap break-words">{item.note}</p>
      <p className="mt-1 text-xs text-text-muted">{item.createdByName} · {when(item.createdAt)}{item.acknowledgedAt ? ` · read by ${item.acknowledgedByName} ${when(item.acknowledgedAt)}` : ''}</p>
      {!item.acknowledgedAt && (item.createdBy === userId ? <p className="text-xs text-text-muted">Not read yet</p> : <button type="button" disabled={read.isPending} onClick={() => read.mutate(item.shiftNoteId)} className="btn-secondary mt-2 min-h-11">Mark as read</button>)}
    </li>
  );
  return (
    <section aria-labelledby="shift-notes-title" className="rounded-xl border border-border bg-surface p-4 shadow-sm">
      <h2 id="shift-notes-title" className="flex items-center gap-2 text-sm font-bold text-text"><NotebookPen size={17} className="text-primary-600" /> Shift notes{unread.length > 0 ? ` · ${unread.length} not read` : ''}</h2>
      {unread.length > 0 ? <ul className="divide-y divide-border">{unread.map(line)}</ul> : <p className="mt-2 text-sm text-text-muted">No unread notes.</p>}
      <form onSubmit={(event) => { event.preventDefault(); if (!add.isPending) add.mutate(); }} className="mt-2 space-y-2">
        <label className="block text-sm font-semibold text-text">Note for the next shift
          <textarea rows={2} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Unpaid guests, late arrivals, keys, anything the next person must know" className="mt-1 w-full rounded-lg border border-border bg-background p-3 text-base font-normal text-text sm:text-sm" />
        </label>
        <button disabled={add.isPending || note.trim().length < 3} className="btn-primary min-h-11">{add.isPending ? 'Saving…' : 'Save note'}</button>
      </form>
      {older.length > 0 && <details className="mt-3"><summary className="min-h-11 cursor-pointer text-sm font-semibold text-text">Read notes, last 14 days ({older.length})</summary><ul className="divide-y divide-border">{older.map(line)}</ul></details>}
    </section>
  );
}
