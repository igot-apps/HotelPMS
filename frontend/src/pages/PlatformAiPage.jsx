import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AlertTriangle, Bot, CheckCircle2, Search, XCircle } from 'lucide-react';
import api from '../lib/axios';
import { SkeletonCards } from '../components/ui/Skeleton';

const numberField = 'min-h-11 w-full rounded-lg border border-border px-3 text-text';
const usd = (n, digits = 2) => `$${Number(n || 0).toFixed(digits)}`;
const MIN = 0.1; // each request reserves $0.10, so a limit below this can never serve a request
const suggestedModels = ['deepseek/deepseek-v4.1-flash-1017', 'deepseek/deepseek-v3.2', 'openai/gpt-4o-mini', 'google/gemini-2.5-flash', 'anthropic/claude-haiku-4.5'];

// One card per assistant: its switch, model, limit and spending live together.
const ASSISTANTS = [
  { kind: 'sales', title: 'Website sales assistant', who: 'Answers visitors on the HideOut24 landing page.', enabled: 'salesEnabled', model: 'salesModel', limit: 'salesLimitUsd', perHotel: false },
  { kind: 'hotel', title: 'Hotel AI receptionist', who: "Answers guests on each hotel's booking website.", enabled: 'hotelEnabled', model: 'hotelModel', limit: 'hotelLimitUsd', perHotel: true },
  { kind: 'manager', title: 'Manager assistant', who: 'Read-only helper for hotel managers inside the staff app.', enabled: 'managerEnabled', model: 'managerModel', limit: 'managerLimitUsd', perHotel: true },
];

function ModelSelect({ label, value, models, onChange, loading, failed }) {
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const matches = query
    ? models.filter(model => `${model.name} ${model.id}`.toLowerCase().includes(query)).slice(0, 20)
    : suggestedModels.map(id => models.find(model => model.id === id)).filter(Boolean);
  const selected = models.find(model => model.id === value);
  const choices = selected && !matches.some(model => model.id === value) ? [selected, ...matches] : matches;
  const display = model => `${model.name} — $${model.inputUsdPerMillion.toFixed(2)} in / $${model.outputUsdPerMillion.toFixed(2)} out per 1M tokens`;
  return <div className="min-w-0 text-sm font-semibold"><label htmlFor={`${label}-search`}>Model</label>
    <input id={`${label}-search`} type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search models" className={`${numberField} mt-1`} />
    <select aria-label={label} required value={value} onChange={event => onChange(event.target.value)} className={`${numberField} mt-2`}>
      {!selected && value && <option value={value}>{value} (currently saved)</option>}
      {!value && <option value="">Choose a model</option>}
      {choices.map(model => <option key={model.id} value={model.id}>{display(model)}</option>)}
    </select>
    <p className="mt-1 text-xs font-normal text-text-muted">{loading ? 'Loading OpenRouter models…' : failed ? 'Model list unavailable; the saved model stays selected. Reload to retry.' : query ? `${matches.length} matches. Prices are OpenRouter estimates.` : 'Suggested models. Search for others.'}</p>
  </div>;
}

// Why an assistant is or isn't answering, in plain words. Mirrors the server's checks.
function statusOf(a, value, keyConfigured, spent, totalSpent) {
  const limit = Number(value[a.limit]); const total = Number(value.monthlyLimitUsd);
  if (!value[a.enabled]) return { tone: 'off', text: 'Switched off' };
  if (!keyConfigured) return { tone: 'bad', text: 'Not working: the OpenRouter key is missing on the backend' };
  if (limit < MIN) return { tone: 'bad', text: `Not working: its monthly limit must be at least ${usd(MIN)}` };
  if (total < MIN) return { tone: 'bad', text: `Not working: the total monthly limit must be at least ${usd(MIN)}` };
  if (a.perHotel && Number(value.propertyLimitUsd) < MIN) return { tone: 'warn', text: `Working only for hotels whose plan sets a limit: the default per-hotel limit is under ${usd(MIN)}` };
  if (spent + MIN > limit) return { tone: 'bad', text: "Paused: this month's limit is used up" };
  if (totalSpent + MIN > total) return { tone: 'bad', text: "Paused: this month's total limit is used up" };
  if (limit > total) return { tone: 'warn', text: `Working. Its limit is higher than the total (${usd(total)}), so the total stops it first` };
  return { tone: 'ok', text: a.perHotel ? 'Working for hotels whose plan includes it' : 'Working' };
}
const STATUS = {
  ok: ['border-success-200 bg-success-50 text-success-700', CheckCircle2],
  warn: ['border-warning-200 bg-warning-50 text-warning-800', AlertTriangle],
  bad: ['border-danger-100 bg-danger-50 text-danger-700', XCircle],
  off: ['border-border bg-secondary-50 text-text-muted', XCircle],
};

export default function PlatformAiPage() {
  const settings = useQuery({ queryKey: ['platform-ai-settings'], queryFn: async () => (await api.get('/platform/ai/settings')).data.data });
  const usage = useQuery({ queryKey: ['platform-ai-usage'], queryFn: async () => (await api.get('/platform/ai/usage')).data.data });
  const catalog = useQuery({ queryKey: ['platform-ai-models'], queryFn: async () => (await api.get('/platform/ai/models', { skipErrorToast: true })).data.data, staleTime: 30 * 60 * 1000, retry: false });
  const [hotelSearch, setHotelSearch] = useState('');
  const hotels = useQuery({ queryKey: ['platform-ai-hotels', hotelSearch], queryFn: async () => (await api.get('/platform/ai/access', { params: { search: hotelSearch } })).data.data });
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const value = draft || (settings.data?.settings && { ...settings.data.settings,
    monthlyLimitUsd: Number(settings.data.settings.monthlyLimitUsd), salesLimitUsd: Number(settings.data.settings.salesLimitUsd), hotelLimitUsd: Number(settings.data.settings.hotelLimitUsd), propertyLimitUsd: Number(settings.data.settings.propertyLimitUsd), managerLimitUsd: Number(settings.data.settings.managerLimitUsd || 0), managerModel: settings.data.settings.managerModel || settings.data.settings.hotelModel });
  const set = (field, next) => { setSaved(false); setDraft({ ...value, [field]: next }); };
  const save = async (event) => {
    event.preventDefault(); setSaving(true); setError(''); setSaved(false);
    try { const response = await api.put('/platform/ai/settings', value); settings.refetch(); hotels.refetch(); setDraft(null); setSaved(true); return response.data; }
    catch (e) { setError(e.response?.data?.message || 'Could not save AI settings.'); }
    finally { setSaving(false); }
  };
  if (settings.isPending) return <SkeletonCards count={4} className="grid gap-4" cardClassName="h-40" label="Loading AI settings…" />;
  if (!value) return <p>AI settings are unavailable.</p>;
  const keyConfigured = settings.data.keyConfigured;
  const rows = usage.data?.rows || [];
  const spentOf = kind => Number(usage.data?.byKind?.[kind] || 0);
  const totalSpent = Number(usage.data?.totalUsd || 0);
  const money = (field, label, hint) => <label className="text-sm font-semibold">{label}
    <input required type="number" min="0" max="100000" step="0.01" value={value[field]} onChange={e => set(field, Number(e.target.value))} className={`${numberField} mt-1`} />
    {hint && <span className="mt-1 block text-xs font-normal text-text-muted">{hint}</span>}</label>;

  return <div className="space-y-6">
    <div><h1 className="page-title flex items-center gap-2"><Bot size={24} /> AI assistants</h1><p className="mt-1 text-sm text-text-muted">Changes take effect as soon as you save. No deploy needed.</p></div>

    <form onSubmit={save} className="space-y-4">
      {/* Shared budget */}
      <section className="card space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="font-semibold text-text">Spending this month</h2>
            <p className="mt-1 font-display text-3xl font-semibold text-primary-900">{usd(totalSpent, 2)} <span className="text-base font-normal text-text-muted">of {usd(value.monthlyLimitUsd)}</span></p></div>
          <p className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-semibold ${keyConfigured ? STATUS.ok[0] : STATUS.bad[0]}`}>{keyConfigured ? <CheckCircle2 size={15} /> : <XCircle size={15} />} OpenRouter key {keyConfigured ? 'set' : 'missing'}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {money('monthlyLimitUsd', 'Total monthly limit, all assistants (USD)', 'Hard ceiling. Nothing runs past this.')}
          {money('propertyLimitUsd', 'Default limit per hotel, per assistant (USD)', "Used when a hotel's plan doesn't set its own limit.")}
        </div>
        <p className="text-xs text-text-muted">Each request holds {usd(MIN)} until OpenRouter reports the real cost{usage.data?.pending ? ` (${usage.data.pending} still waiting)` : ''}, so every limit must be at least {usd(MIN)}. For a provider-level ceiling, also set a credit cap on the OpenRouter key.</p>
      </section>

      {/* One card per assistant */}
      <div className="grid gap-4 lg:grid-cols-3">
        {ASSISTANTS.map(a => {
          const spent = spentOf(a.kind);
          const status = statusOf(a, value, keyConfigured, spent, totalSpent);
          const [tone, Icon] = STATUS[status.tone];
          return <section key={a.kind} className="card flex min-w-0 flex-col gap-4 p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><h2 className="font-semibold text-text">{a.title}</h2><p className="text-xs text-text-muted">{a.who}</p></div>
              <label className="flex min-h-11 shrink-0 items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-5 w-5" checked={value[a.enabled]} onChange={e => set(a.enabled, e.target.checked)} />On</label>
            </div>
            <p role="status" className={`flex items-start gap-2 rounded-lg border p-2.5 text-sm font-medium ${tone}`}><Icon size={16} className="mt-0.5 shrink-0" />{status.text}</p>
            {money(a.limit, a.perHotel ? 'Monthly limit, all hotels together (USD)' : 'Monthly limit (USD)')}
            <p className="text-sm text-text-muted">Spent this month: <strong className="text-text">{usd(spent, 4)}</strong></p>
            <ModelSelect label={`${a.title} model`} value={value[a.model]} models={catalog.data || []} onChange={model => set(a.model, model)} loading={catalog.isPending} failed={catalog.isError} />
          </section>;
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button disabled={saving} className="btn-primary min-h-11 disabled:opacity-50">{saving ? 'Saving…' : 'Save AI settings'}</button>
        {error && <p role="alert" className="text-sm text-danger-700">{error}</p>}{saved && <p role="status" className="text-sm text-success-700">Saved.</p>}
      </div>
    </form>

    {/* Which hotels get the per-hotel assistants */}
    <section className="card p-5">
      <h2 className="font-semibold text-text">Which hotels have AI</h2>
      <p className="mt-1 text-xs text-text-muted">Follows each hotel's plan. Change it per plan in <Link to={{ search: '' }} className="font-semibold text-primary-700 underline">Hotels → Subscription settings</Link>, or for one hotel in its Subscription (always on or off). An assistant switched off above stays off everywhere.</p>
      <div className="relative mt-3 max-w-md"><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" /><input aria-label="Search hotels" value={hotelSearch} onChange={e => setHotelSearch(e.target.value)} placeholder="Search hotels" className={`${numberField} pl-9`} /></div>
      <div className="mt-3 max-h-80 divide-y divide-border overflow-y-auto rounded-lg border border-border">
        {(hotels.data || []).map(hotel => <div key={hotel.propertyId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2 text-sm">
          <span className="min-w-0"><span className="block truncate font-semibold text-text">{hotel.propertyName}</span><span className="block text-xs text-text-muted">{hotel.source === 'expired' ? 'Plan expired' : hotel.plan}</span></span>
          <span className="flex flex-wrap gap-2">
            {[['Receptionist', hotel.allowed, hotel.source], ['Manager', hotel.managerAllowed, hotel.managerSource]].map(([label, on, source]) => <span key={label} className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${on ? 'bg-success-50 text-success-700' : 'bg-secondary-50 text-text-muted'}`}>{label}: {on ? 'On' : 'Off'}{source === 'override' ? ' (override)' : ''}</span>)}
          </span>
        </div>)}
        {hotels.data?.length === 0 && <p className="px-3 py-4 text-sm text-text-muted">No hotels match.</p>}
      </div>
      {hotels.isError && <p className="mt-2 text-xs text-danger-700">Could not load hotels.</p>}{hotels.data?.length === 100 && <p className="mt-2 text-xs text-text-muted">Showing the first 100. Search to find another hotel.</p>}
    </section>

    <section className="card p-5"><h2 className="font-semibold text-text">Recent requests</h2><div className="mt-3 max-h-72 overflow-auto text-sm">{rows.length === 0 && <p className="text-text-muted">No requests this month.</p>}{rows.slice(0, 30).map((row, i) => <p key={i} className="border-t border-border py-2">{new Date(row.createdAt).toLocaleString()} · {ASSISTANTS.find(a => a.kind === row.kind)?.title || row.kind}{row.propertyId ? ` · hotel #${row.propertyId}` : ''} · {row.model} · {row.status === 'Completed' ? usd(row.costUsd, 6) : 'cost pending'} · {row.inputTokens + row.outputTokens} tokens</p>)}</div></section>
  </div>;
}
