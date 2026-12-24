import { addDays, fullTitle, servicesOf, shelfOf } from './format.ts';
import type { Entry } from './types.ts';

/** iOS keeps at most 64 scheduled alerts for an app. */
const MOST = 60;
export const ALERT_HOUR = 9;

export type Alert = { id: string; title: string; body: string; date: string };

/** One alert at 9 in the morning on the day each bold title comes out, soonest first. */
export function planReleases(entries: Entry[], now: Date): Alert[] {
  const day = addDays(`${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`, now.getHours() >= ALERT_HOUR ? 1 : 0);
  return entries
    .filter((e) => e.list === 'watch' && e.priority && e.release && e.release >= day)
    .sort((a, b) => a.release!.localeCompare(b.release!))
    .slice(0, MOST)
    .map((e) => ({
      id: `release-${e.id}`,
      title: `${fullTitle(e)} is out today`,
      body: servicesOf(e).length ? `Streaming on ${servicesOf(e).join(', ')}` : 'It is on your to watch list.',
      date: e.release!,
    }));
}

/** Bold titles worth asking about: already out, but not streaming as far as we know. */
export const awaitingService = (entries: Entry[], today: string) =>
  entries.filter((e) => e.list === 'watch' && e.priority && e.tmdb && shelfOf(e, today) === 'out');
