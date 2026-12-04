import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../lib/axios';

const numberField = 'min-h-11 w-full rounded-lg border border-border px-3 text-text';
const suggestedModels = ['deepseek/deepseek-v4.1-flash-1017', 'deepseek/deepseek-v3.2', 'openai/gpt-4o-mini', 'google/gemini-2.5-flash', 'anthropic/claude-haiku-4.5'];
function ModelSelect({ label, value, models, onChange, loading, failed }) {
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const matches = query
    ? models.filter(model => `${model.name} ${model.id}`.toLowerCase().includes(query)).slice(0, 20)
    : suggestedModels.map(id => models.find(model => model.id === id)).filter(Boolean);
  const selected = models.find(model => model.id === value);
  const choices = selected && !matches.some(model => model.id === value) ? [selected, ...matches] : matches;
  const display = model => `${model.name} — ${model.id} · $${model.inputUsdPerMillion.toFixed(2)} in / $${model.outputUsdPerMillion.toFixed(2)} out per 1M tokens`;
  return <div className="min-w-0 text-sm font-semibold"><label htmlFor={`${label}-search`}>{label}</label>
    <input id={`${label}-search`} type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search models" className={`${numberField} mt-1`} />
    <select aria-label={label} required value={value} onChange={event => onChange(event.target.value)} className={`${numberField} mt-2`}>
      {!selected && value && <option value={value}>{value} (currently saved)</option>}
      {!value && <option value="">Choose a model</option>}
      {choices.map(model => <option key={model.id} value={model.id}>{display(model)}</option>)}
    </select>
    <p className="mt-1 text-xs font-normal text-text-muted">{loading ? 'Loading OpenRouter models…' : failed ? 'Catalog unavailable; the saved model remains selected. Retry by reloading this page.' : query ? `Showing ${matches.length} matches. Prices are OpenRouter catalog estimates.` : 'Suggested models shown. Search to find other OpenRouter models. Prices are catalog estimates.'}</p>
  </div>;
}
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
    try { const response = await api.put('/platform/ai/settings', value); settings.refetch(); setDraft(null); setSaved(true); return response.data; }
    catch (e) { setError(e.response?.data?.message || 'Could not save AI settings.'); }
    finally { setSaving(false); }
  };
  if (settings.isPending) return <p>Loading AI settings…</p>;
  if (!value) return <p>AI settings are unavailable.</p>;
  const rows = usage.data?.rows || [];
  const byKind = kind => usage.data?.byKind?.[kind] || 0;
  return <div className="space-y-6"><div><h1 className="text-2xl font-bold text-text">AI assistants</h1><p className="text-sm text-text-muted">Model and access changes take effect without a deploy. The OpenRouter key stays in the backend environment.</p></div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[['This month', usage.data?.totalUsd], ['HideOut24 assistant', byKind('sales')], ['Hotel receptionists', byKind('hotel')], ['Manager assistant', byKind('manager')]].map(([label, amount]) => <div key={label} className="rounded-xl border border-border bg-white p-4"><p className="text-sm text-text-muted">{label}</p><strong className="text-xl text-text">${Number(amount || 0).toFixed(4)}</strong></div>)}</div>
    <form onSubmit={save} className="space-y-5 rounded-xl border border-border bg-white p-5"><p className="text-sm">OpenRouter key: <strong>{settings.data.keyConfigured ? 'Configured' : 'Missing — set OPENROUTER_API_KEY on the backend'}</strong></p><p className="text-xs text-text-muted">Limits reserve $0.10 per request until OpenRouter reports its actual cost. {usage.data?.pending || 0} request(s) have an unresolved cost. Also set a credit cap on the OpenRouter API key for a provider-level ceiling.</p>
      {[['salesEnabled', 'Landing page assistant'], ['hotelEnabled', 'Hotel receptionists'], ['managerEnabled', 'Manager assistant (hotel managers, read-only)']].map(([field, label]) => <label key={field} className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={value[field]} onChange={e => set(field, e.target.checked)} />{label}</label>)}
      <div className="grid gap-4 sm:grid-cols-2">{[['salesModel', 'Sales model'], ['hotelModel', 'Receptionist model'], ['managerModel', 'Manager assistant model']].map(([field, label]) => <ModelSelect key={field} label={label} value={value[field]} models={catalog.data || []} onChange={model => set(field, model)} loading={catalog.isPending} failed={catalog.isError} />)}</div>
      <div className="grid gap-4 sm:grid-cols-2">{[['monthlyLimitUsd', 'Total monthly limit (USD)'], ['salesLimitUsd', 'Sales monthly limit (USD)'], ['hotelLimitUsd', 'Receptionists monthly limit (USD)'], ['propertyLimitUsd', 'Each hotel monthly limit, unless its plan sets one (USD)'], ['managerLimitUsd', 'Manager assistant monthly limit, all hotels (USD)']].map(([field, label]) => <label key={field} className="text-sm font-semibold">{label}<input required type="number" min="0" max="100000" step="0.01" value={value[field]} onChange={e => set(field, Number(e.target.value))} className={numberField} /></label>)}</div>
      <div><h2 className="font-semibold">Hotels and AI receptionist access</h2><p className="text-xs text-text-muted">Access follows each hotel's plan. Change it in Hotels → Subscription settings (per plan) or a hotel's Subscription (always on or off). The manager assistant is set the same way, separately.</p><input aria-label="Search hotels" value={hotelSearch} onChange={e => setHotelSearch(e.target.value)} placeholder="Search hotels" className={`${numberField} mt-2 max-w-md`} /><div className="mt-2 grid max-h-60 gap-2 overflow-y-auto sm:grid-cols-2">{(hotels.data || []).map(hotel => <div key={hotel.propertyId} className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm"><span className="min-w-0"><span className="block truncate">{hotel.propertyName}</span><span className="block text-xs text-text-muted">{hotel.source === 'expired' ? 'Plan expired' : hotel.source === 'override' ? 'Hotel override' : hotel.plan}</span></span><strong className={hotel.allowed ? 'text-success-700' : 'text-text-muted'}>{hotel.allowed ? 'On' : 'Off'}</strong></div>)}</div>{hotels.isError && <p className="text-xs text-danger-700">Could not load hotels.</p>}{hotels.data?.length === 100 && <p className="text-xs text-text-muted">Showing first 100 matches. Search to find another hotel.</p>}</div>
      {error && <p role="alert" className="text-sm text-danger-700">{error}</p>}{saved && <p role="status" className="text-sm text-success-700">Saved.</p>}<button disabled={saving} className="min-h-11 rounded-lg bg-primary-700 px-5 font-semibold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save AI settings'}</button>
    </form><section className="rounded-xl border border-border bg-white p-5"><h2 className="font-semibold">Recent API usage</h2><div className="mt-3 max-h-72 overflow-auto text-sm">{rows.slice(0, 30).map((row, i) => <p key={i} className="border-t border-border py-2">{new Date(row.createdAt).toLocaleString()} · {row.kind}{row.propertyId ? ` · hotel #${row.propertyId}` : ''} · {row.model} · {row.status === 'Completed' ? `$${Number(row.costUsd).toFixed(6)}` : 'cost unresolved'} · {row.inputTokens + row.outputTokens} tokens</p>)}</div></section>
  </div>;
}
