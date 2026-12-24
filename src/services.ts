type Service = { code: string; name: string; match: RegExp };

/** In order of preference when something streams in several places. */
export const SERVICES: Service[] = [
  { code: 'N', name: 'Netflix', match: /^netflix/i },
  { code: 'H', name: 'Hulu', match: /^hulu/i },
  { code: 'M', name: 'HBO Max', match: /^(hbo )?max\b/i },
  { code: 'A', name: 'Apple TV', match: /^apple tv/i },
  { code: 'D', name: 'Disney+', match: /^disney ?(\+|plus)/i },
  { code: 'P', name: 'Prime', match: /^(amazon )?prime/i },
  { code: 'PC', name: 'Peacock', match: /^peacock/i },
  { code: 'P+', name: 'Paramount+', match: /^paramount ?(\+|plus)/i },
  { code: 'Mubi', name: 'Mubi', match: /^mubi/i },
  { code: 'Shudder', name: 'Shudder', match: /^shudder/i },
  { code: 'Crunchyroll', name: 'Crunchyroll', match: /^crunchyroll/i },
  { code: 'Criterion', name: 'Criterion', match: /^criterion/i },
  { code: 'AMC+', name: 'AMC+', match: /^amc ?(\+|plus)/i },
  { code: 'Starz', name: 'Starz', match: /^starz/i },
  { code: 'MGM+', name: 'MGM+', match: /^mgm ?(\+|plus)/i },
  { code: 'Tubi', name: 'Tubi', match: /^tubi/i },
  { code: 'Kanopy', name: 'Kanopy', match: /^kanopy/i },
  { code: 'Hoopla', name: 'Hoopla', match: /^hoopla/i },
  { code: 'BritBox', name: 'BritBox', match: /^britbox/i },
  { code: 'YouTube TV', name: 'YouTube TV', match: /^youtube tv/i },
  { code: 'Fubo', name: 'Fubo', match: /^fubo/i },
  { code: 'Philo', name: 'Philo', match: /^philo/i },
  { code: 'Pluto TV', name: 'Pluto TV', match: /^pluto/i },
  { code: 'Roku', name: 'Roku', match: /^(the )?roku/i },
];

export const serviceFromCode = (code: string) =>
  SERVICES.find((s) => s.code.toLowerCase() === code.toLowerCase())?.name;

export const codeForService = (name: string) => SERVICES.find((s) => s.name === name)?.code;

/** These cost nothing, so they are worth turning on, not subscribing to. */
export const FREE = ['Tubi', 'Kanopy', 'Hoopla', 'Pluto TV', 'Roku'];

/** Short names for the providers TMDB lists, without repeats such as a plan with ads. */
export function shortServices(names: string[]): string[] {
  const known = SERVICES.filter((s) => names.some((n) => s.match.test(n))).map((s) => s.name);
  const others = names
    .filter((n) => !SERVICES.some((s) => s.match.test(n)))
    .map((n) => n.replace(/ (amazon|apple tv|roku premium) channel$/i, '').trim());
  return [...new Set([...known, ...others])];
}
