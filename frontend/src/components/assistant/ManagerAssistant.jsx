import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileSearch, RotateCcw, Send, Square, Volume2, X } from 'lucide-react';
import { askManagerAssistant } from '../../api/managerAssistant';
import { SkeletonLines } from '../ui/Skeleton';
import useReadAloud from '../../hooks/useReadAloud';

const ReactMarkdown = lazy(() => import('react-markdown'));

// Manager-only, read-only assistant. Answers come from this hotel's records through fixed lookups on the
// server; booking links come from those lookups, never from the model's text.

const SUGGESTIONS = [
  'What needs my attention this month?',
  'Show me all refunds handled by each receptionist this month.',
  'Find bookings where the departure date was changed after payment.',
  'Show me payments that were voided and replaced this month.',
  'Compare this month with last month.',
  'What were our occupancy, ADR and RevPAR this month?',
];
const LOOKUP_NAMES = {
  find_bookings: 'bookings', booking_history: 'booking history', staff_list: 'staff list', staff_activity: 'activity log', money_records: 'money records',
  find_cases: 'booking patterns', performance_summary: 'reports', compare_periods: 'reports', cash_reconciliation: 'cash counts', attention_scan: 'attention scan',
};
const markdown = {
  a: ({ children }) => <span>{children}</span>,
  p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="mb-2 ml-4 list-disc space-y-1 last:mb-0">{children}</ul>,
  ol: ({ children }) => <ol className="mb-2 ml-4 list-decimal space-y-1 last:mb-0">{children}</ol>,
  strong: ({ children }) => <strong className="font-semibold text-text">{children}</strong>,
  h1: ({ children }) => <p className="mb-1 font-semibold">{children}</p>, h2: ({ children }) => <p className="mb-1 font-semibold">{children}</p>, h3: ({ children }) => <p className="mb-1 font-semibold">{children}</p>,
};

const storageKey = (userId, propertyId) => `manager-assistant:${userId}:${propertyId}`;
function loadChat(key) {
  try { const saved = JSON.parse(sessionStorage.getItem(key) || '[]'); return Array.isArray(saved) ? saved.slice(-30) : []; } catch { return []; }
}

export default function ManagerAssistant({ userId, propertyId, onClose }) {
  const key = storageKey(userId, propertyId);
  const [chat, setChat] = useState(() => loadChat(key));
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef(null);
  const inputRef = useRef(null);
  const voice = useReadAloud();

  useEffect(() => { try { sessionStorage.setItem(key, JSON.stringify(chat.slice(-30))); } catch { /* private window: chat still works */ } }, [key, chat]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [chat, busy]);
  useEffect(() => {
    inputRef.current?.focus();
    const escape = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [onClose]);

  const ask = async (text) => {
    const message = text.trim();
    if (!message || busy) return;
    setError(''); setDraft(''); setBusy(true);
    const history = chat.slice(-10).map(({ role, content }) => ({ role, content }));
    setChat((items) => [...items, { role: 'user', content: message }]);
    try {
      const { data } = (await askManagerAssistant(message, history)).data;
      setChat((items) => [...items, { role: 'assistant', content: data.answer, evidence: data.evidence || [], lookups: data.lookups || [], unverifiedFigures: data.unverifiedFigures || [] }]);
    } catch (e) {
      setError(e.response?.data?.message || (e.code === 'ECONNABORTED' ? 'That took too long. Try a narrower question.' : 'The assistant could not answer. Check the connection and try again.'));
      setChat((items) => items.slice(0, -1));
      setDraft(message);
    } finally { setBusy(false); }
  };

  return (
    <div className="mobile-dialog-overlay fixed inset-0 z-50 flex justify-end bg-black/40" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="manager-assistant-title" className="flex h-full w-full max-w-xl flex-col overflow-hidden bg-surface shadow-xl max-md:rounded-xl md:border-l md:border-border">
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-border p-4">
          <div className="min-w-0">
            <h2 id="manager-assistant-title" className="flex items-center gap-2 font-display text-lg font-semibold text-text"><FileSearch size={19} className="text-primary-600" /> Manager assistant</h2>
            <p className="mt-0.5 text-xs text-text-muted">Answers from this hotel's records. It can look things up but cannot change anything.</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {chat.length > 0 && <button type="button" onClick={() => { voice.stop(); setChat([]); setError(''); }} disabled={busy} className="flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-text-muted hover:bg-secondary-50 disabled:opacity-50" aria-label="Start a new conversation"><RotateCcw size={16} /><span className="hidden sm:inline">New</span></button>}
            <button type="button" onClick={onClose} className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-text-muted hover:bg-secondary-50" aria-label="Close the assistant"><X size={20} /></button>
          </div>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
          {!chat.length && (
            <div>
              <p className="text-sm text-text">Ask about a booking, a staff member, money or performance. For one booking, give its code, for example <span className="font-semibold">"What happened to booking RES-1A2B3C?"</span></p>
              <div className="mt-3 grid gap-2">
                {SUGGESTIONS.map((s) => <button key={s} type="button" onClick={() => ask(s)} className="min-h-11 rounded-lg border border-border px-3 py-2 text-left text-sm text-text hover:border-primary-600 hover:bg-secondary-50">{s}</button>)}
              </div>
            </div>
          )}
          {chat.map((item, index) => item.role === 'user'
            ? <div key={index} className="ml-auto w-fit max-w-[90%] whitespace-pre-wrap break-words rounded-lg bg-primary-700 px-3 py-2 text-sm text-white">{item.content}</div>
            : (
              <div key={index} className="rounded-lg border border-border bg-background p-3 text-sm text-text">
                <Suspense fallback={<SkeletonLines lines={3} label="Loading answer…" />}><div className="break-words"><ReactMarkdown components={markdown}>{item.content}</ReactMarkdown></div></Suspense>
                {item.unverifiedFigures?.length > 0 && <p role="note" className="mt-2 rounded-lg border border-danger-200 bg-danger-50 px-2 py-1.5 text-xs text-danger-700">These figures could not be matched to the records: {item.unverifiedFigures.join(', ')}. Check them on the booking or report before relying on them.</p>}
                {item.evidence?.length > 0 && (
                  <div className="mt-3 border-t border-border pt-2">
                    <p className="text-xs font-semibold text-text-muted">Records</p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {item.evidence.map((e) => <Link key={e.code} to={e.link} onClick={onClose} className="inline-flex min-h-9 items-center rounded-full border border-border bg-surface px-2.5 text-xs font-semibold text-primary-700 hover:border-primary-600">{e.code}{e.guest ? <span className="ml-1 font-normal text-text-muted">· {e.guest}</span> : null}</Link>)}
                    </div>
                  </div>
                )}
                {item.lookups?.length > 0 && <p className="mt-2 text-xs text-text-muted">Looked at: {[...new Set(item.lookups.map((l) => LOOKUP_NAMES[l.name] || l.name))].join(', ')}</p>}
                {voice.supported && (voice.speakingId === index
                  ? <button type="button" onClick={voice.stop} className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border px-2.5 text-xs font-semibold text-primary-700 hover:bg-secondary-50" aria-label="Stop reading this answer"><Square size={13} /> Stop</button>
                  : <button type="button" onClick={() => voice.speak(index, item.content)} className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border px-2.5 text-xs font-semibold text-primary-700 hover:bg-secondary-50" aria-label="Read this answer aloud"><Volume2 size={14} /> Listen</button>)}
              </div>
            ))}
          {busy && <div className="rounded-lg border border-border bg-background p-3"><SkeletonLines lines={4} label="Checking the records…" /><p className="mt-2 text-xs text-text-muted">Checking the records…</p></div>}
          {error && <p role="alert" className="text-sm text-danger-700">{error}</p>}
          <div ref={endRef} />
        </div>

        <form className="shrink-0 border-t border-border p-3" onSubmit={(event) => { event.preventDefault(); ask(draft); }}>
          <label htmlFor="manager-assistant-input" className="sr-only">Your question</label>
          <div className="flex items-end gap-2">
            <textarea id="manager-assistant-input" ref={inputRef} rows={2} maxLength={1000} value={draft} onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); ask(draft); } }}
              placeholder="Ask about bookings, staff, refunds, cash or performance…" className="min-h-11 w-full min-w-0 resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-text outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20" />
            <button type="submit" disabled={busy || !draft.trim()} className="btn-primary inline-flex min-h-11 shrink-0 items-center gap-1.5 disabled:opacity-50" aria-label="Ask"><Send size={16} /><span className="hidden sm:inline">Ask</span></button>
          </div>
        </form>
      </section>
    </div>
  );
}
