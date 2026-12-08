"use client";
import { useEffect, useState, type FormEvent } from 'react';
import type { Campaign, CampaignTracking, TrackedVideo } from '@/lib/finance';
import { createId, currency } from '@/lib/finance';
import { useFinance } from '@/components/finance-provider';
import { trackingTotal, videoAmount, type TrackingAction } from '@/lib/campaign-tracking';
import { bogotaDate } from '@/lib/usd';

const usd = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'USD' });
const dayLabel = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayYearLabel = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
type Level = { id: string | null; label: string; extra: number };

function levelsOf(t: CampaignTracking): Level[] {
  return [{ id: null, label: 'Todavía no', extra: 0 }, { id: 'base', label: 'Sí, calificó', extra: 0 }, ...t.bonuses.map((b) => ({ id: b.id, label: `Sí + ${b.label}`, extra: b.amount }))];
}

/** One choice per level, as radio chips: only one primary action stays on screen. */
function LevelChoice({ name, levels, value, onChange, money }: { name: string; levels: Level[]; value: string | null; onChange: (level: string | null) => void; money: (n: number) => string }) {
  return <div className="flex flex-wrap gap-1.5">{levels.map((level) => <label key={level.id ?? 'none'} className="relative cursor-pointer rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 transition-colors duration-150 hover:border-slate-400 has-checked:border-slate-900 has-checked:bg-slate-900 has-checked:text-white has-focus-visible:ring-2 has-focus-visible:ring-slate-300">
    <input type="radio" className="sr-only" name={name} checked={value === level.id} onChange={() => onChange(level.id)} />
    {level.label}{level.extra > 0 && <span className="ml-1 opacity-70">+{money(level.extra)}</span>}
  </label>)}</div>;
}

function StatusPill({ tracking, video }: { tracking: CampaignTracking; video: TrackedVideo }) {
  if (video.level === null) return <span className="whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">Por revisar</span>;
  const bonus = tracking.bonuses.find((b) => b.id === video.level);
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${bonus ? 'bg-violet-100 text-violet-800' : 'bg-emerald-50 text-emerald-800'}`}>{bonus ? `+ ${bonus.label}` : 'Califica'}</span>;
}

/** Edits a copy of the video; nothing is stored until Guardar, so the row does not jump to another day mid-edit. */
function VideoEditor({ video, levels, money, onSave, onCancel, onDelete }: { video: TrackedVideo; levels: Level[]; money: (n: number) => string; onSave: (date: string, level: string | null) => void; onCancel: () => void; onDelete: () => void }) {
  const [date, setDate] = useState(video.date);
  const [level, setLevel] = useState(video.level);
  const changed = date !== video.date || level !== video.level;
  return <form className="mt-2.5 space-y-3 border-t border-slate-100 pt-2.5" onSubmit={(e) => { e.preventDefault(); onSave(date, level); }}>
    <label className="block max-w-52"><span className="label">Fecha en que lo subiste</span><input className="field min-w-0" type="date" required value={date} max={bogotaDate()} onChange={(e) => setDate(e.target.value)} /></label>
    <fieldset><legend className="label">¿Calificó?</legend><LevelChoice name={`level-${video.id}`} levels={levels} value={level} onChange={setLevel} money={money} /></fieldset>
    <div className="flex flex-wrap items-center gap-2">
      <button type="submit" className="button disabled:opacity-50" disabled={!changed || !date}>Guardar cambios</button>
      <button type="button" className="button-secondary" onClick={onCancel}>Cancelar</button>
      <button type="button" className="ml-auto text-sm font-medium text-rose-700 hover:underline" onClick={onDelete}>Eliminar video</button>
    </div>
  </form>;
}

/** Videos of a per-video campaign: register each upload, then mark whether it qualified and which bonus it reached. */
export function CampaignTrackingPanel({ campaign }: { campaign: Campaign }) {
  const { trackCampaign } = useFinance();
  const tracking = campaign.tracking!;
  const [adding, setAdding] = useState(false);
  const [date, setDate] = useState(bogotaDate());
  const [level, setLevel] = useState<string | null>(null);
  const [saved, setSaved] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [moved, setMoved] = useState<string | null>(null);
  const money = (amount: number) => campaign.currency === 'USD' ? usd.format(amount / 100) : currency.format(amount);
  const levels = levelsOf(tracking);
  const qualified = tracking.videos.filter((v) => v.level !== null).length;
  const toReview = tracking.videos.length - qualified;
  // Most recent day first; within a day, newest registration first (videos are stored in creation order).
  const newestFirst = [...tracking.videos].reverse();
  // One running number for the whole campaign: oldest day first, and within a day in registration order (stable sort).
  const numbers = new Map([...tracking.videos].sort((a, b) => a.date.localeCompare(b.date)).map((v, i) => [v.id, i + 1]));
  const dates = [...new Set(newestFirst.map((v) => v.date))].sort().reverse();
  const formatDay = (day: string) => (day.slice(0, 4) === bogotaDate().slice(0, 4) ? dayLabel : dayYearLabel).format(new Date(`${day}T00:00:00Z`));

  // After saving, bring the edited video into view (it may now sit under another day) and flash it briefly.
  useEffect(() => {
    if (!moved) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(`video-${moved}`)?.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
    const timer = window.setTimeout(() => setMoved(null), 1200);
    return () => window.clearTimeout(timer);
  }, [moved]);

  function act(action: TrackingAction) {
    try { trackCampaign(campaign.id, action); setError(''); return true; }
    catch (e) { setError(e instanceof Error ? e.message : 'No fue posible guardar'); return false; }
  }
  function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!act({ kind: 'add', video: { id: createId(), date, level } })) return;
    setSaved(`Video registrado el ${formatDay(date)}. Puedes registrar otro o cerrar.`);
    setLevel(null);
  }

  return <section aria-label={`Videos de ${campaign.name}`} className="mt-3 min-w-0 rounded-2xl border border-slate-200 bg-slate-50/60 p-3 sm:p-4">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h4 className="font-bold">Videos</h4>
        <p className="mt-0.5 text-sm text-slate-500">{tracking.videos.length} subidos · {qualified} califican{toReview > 0 && <> · <span className="text-amber-700">{toReview} por revisar</span></>}</p>
      </div>
      <div className="shrink-0 text-right"><p className="text-xs text-slate-500">Ganado</p><p className="text-lg font-bold tabular-nums sm:text-xl">{money(trackingTotal(tracking))}</p></div>
    </div>

    {!adding ? <button type="button" className="button mt-3 w-full sm:w-auto" onClick={() => { setAdding(true); setSaved(''); }}>+ Registrar video</button>
      : <form onSubmit={register} aria-label="Registrar video" className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-white p-3">
        <label className="block max-w-52"><span className="label">¿Qué día lo subiste?</span><input className="field min-w-0" type="date" required value={date} max={bogotaDate()} onChange={(e) => setDate(e.target.value)} /></label>
        <fieldset><legend className="label">¿Ya calificó? <span className="font-normal text-slate-500">Pago por video: {money(tracking.rate)}</span></legend><LevelChoice name="new-video-level" levels={levels} value={level} onChange={setLevel} money={money} /><p className="mt-1.5 text-xs text-slate-500">Si aún no sabes, déjalo en Todavía no y cámbialo después.</p></fieldset>
        {saved && <p role="status" className="text-sm text-emerald-700">{saved}</p>}
        <div className="flex flex-wrap gap-2"><button type="submit" className="button">Guardar video</button><button type="button" className="button-secondary" onClick={() => { setAdding(false); setSaved(''); }}>Cerrar</button></div>
      </form>}

    {tracking.videos.length === 0 ? !adding && <p className="mt-3 text-sm text-slate-500">Registra cada video el día que lo subas. Cuando sepas si llegó a la meta, lo marcas como calificado.</p>
      : <div className="mt-4 space-y-4">{dates.map((day) => { const videos = newestFirst.filter((v) => v.date === day); return <div key={day}>
        <h5 className="text-xs font-semibold text-slate-500 first-letter:uppercase">{formatDay(day)}</h5>
        <ul className="mt-1.5 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">{videos.map((v) => { const number = numbers.get(v.id)!; return <li key={v.id} id={`video-${v.id}`} className={`p-2.5 transition-colors ease-out first:rounded-t-xl last:rounded-b-xl ${moved === v.id ? 'bg-violet-50 duration-0' : 'duration-1000'}`}>
          <button type="button" className="-m-1 flex w-[calc(100%+0.5rem)] items-center gap-2 rounded-lg p-1 text-left transition-colors hover:bg-slate-50" aria-expanded={editing === v.id} aria-label={`Editar video ${number} del ${formatDay(day)}`} onClick={() => setEditing(editing === v.id ? null : v.id)}>
            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1"><span className="whitespace-nowrap text-sm font-medium">Video {number}</span><StatusPill tracking={tracking} video={v} /></span>
            <span className="shrink-0 text-sm font-semibold tabular-nums">{money(videoAmount(tracking, v))}</span>
            <svg aria-hidden="true" viewBox="0 0 16 16" className={`size-4 shrink-0 text-slate-400 transition-transform duration-200 ease-out ${editing === v.id ? 'rotate-180' : ''}`}><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          {editing === v.id && <VideoEditor key={v.id} video={v} levels={levels} money={money} onCancel={() => setEditing(null)}
            onSave={(date, level) => { if (act({ kind: 'update', videoId: v.id, date, level })) { setEditing(null); setMoved(v.id); } }}
            onDelete={() => { if (window.confirm('¿Eliminar este video?') && act({ kind: 'delete', videoId: v.id })) setEditing(null); }} />}
        </li>; })}</ul>
      </div>; })}</div>}
    {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
  </section>;
}
