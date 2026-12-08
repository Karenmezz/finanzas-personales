import type { Campaign, CampaignTracking, TrackedVideo } from './finance';
import { collaborationKind } from './finance-insights.ts';
import { isDateOnly, revalueCampaign } from './usd.ts';

/** Per-video campaigns earn `rate` for each qualified video, plus the amount of the bonus it reached. */
export function supportsTracking(c: Campaign) { return !c.incomeType && collaborationKind(c) === 'video' && !!c.tracking; }

const positive = (n: unknown) => Number.isSafeInteger(n) && (n as number) > 0;
export function validateTracking(t: CampaignTracking) {
  if (!t || !positive(t.rate) || !Array.isArray(t.bonuses) || t.bonuses.length > 20 || !Array.isArray(t.videos) || t.videos.length > 2000) return false;
  const bonusIds = new Set(t.bonuses.map(b => b?.id));
  if (bonusIds.size !== t.bonuses.length || !t.bonuses.every(b => typeof b.id === 'string' && !!b.id && b.id !== 'base' && typeof b.label === 'string' && !!b.label.trim() && b.label.length <= 60 && positive(b.amount))) return false;
  return new Set(t.videos.map(v => v?.id)).size === t.videos.length && t.videos.every(v => typeof v.id === 'string' && !!v.id && isDateOnly(v.date) && (v.level === null || v.level === 'base' || bonusIds.has(v.level)));
}

export function videoAmount(t: CampaignTracking, v: TrackedVideo) {
  if (v.level === null) return 0;
  return t.rate + (t.bonuses.find(b => b.id === v.level)?.amount ?? 0);
}

export function trackingTotal(t: CampaignTracking) { return t.videos.reduce((s, v) => s + videoAmount(t, v), 0); }

/** Sets the campaign's agreed value to what its videos earned. Rejects totals below what was already received. */
export function withVideoTotal(c: Campaign, tracking: CampaignTracking): Campaign {
  // Any valid day counts, including earlier months: a video may be registered late or belong to a past upload.
  if (!validateTracking(tracking)) throw new Error('Revisa los datos de los videos');
  const total = trackingTotal(tracking);
  if (c.currency === 'USD') {
    if (total < c.payments.reduce((s, p) => s + (p.usdAmountCents ?? 0), 0)) throw new Error('Lo que suman los videos no puede ser menor que lo que ya recibiste');
    return revalueCampaign({ ...c, tracking, usdValueCents: total });
  }
  if (total < c.payments.reduce((s, p) => s + p.amount, 0)) throw new Error('Lo que suman los videos no puede ser menor que lo que ya recibiste');
  return { ...c, tracking, value: total };
}

/** Keeps videos whose bonus was removed from the campaign, as plain qualified videos. */
export function reconcileBonuses(t: CampaignTracking): CampaignTracking {
  const ids = new Set(t.bonuses.map(b => b.id));
  return { ...t, videos: t.videos.map(v => v.level && v.level !== 'base' && !ids.has(v.level) ? { ...v, level: 'base' } : v) };
}

export type TrackingAction = { kind: 'add'; video: TrackedVideo } | { kind: 'level'; videoId: string; level: string | null } | { kind: 'date'; videoId: string; date: string } | { kind: 'delete'; videoId: string };
export function changeTracking(c: Campaign, action: TrackingAction): Campaign {
  if (!supportsTracking(c)) throw new Error('Esta campaña no es por video');
  const t = c.tracking!;
  let videos = t.videos;
  if (action.kind === 'add') { if (videos.some(v => v.id === action.video.id)) throw new Error('El video ya existe'); videos = [...videos, action.video]; }
  else if (action.kind === 'level') { if (!videos.some(v => v.id === action.videoId)) throw new Error('Video no encontrado'); videos = videos.map(v => v.id === action.videoId ? { ...v, level: action.level } : v); }
  else if (action.kind === 'date') { if (!videos.some(v => v.id === action.videoId)) throw new Error('Video no encontrado'); videos = videos.map(v => v.id === action.videoId ? { ...v, date: action.date } : v); }
  else if (action.kind === 'delete') videos = videos.filter(v => v.id !== action.videoId);
  else throw new Error('Acción inválida');
  return withVideoTotal(c, { ...t, videos });
}
