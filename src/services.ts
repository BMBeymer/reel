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
];

export const serviceFromCode = (code: string) =>
  SERVICES.find((s) => s.code.toLowerCase() === code.toLowerCase())?.name;

export const codeForService = (name: string) => SERVICES.find((s) => s.name === name)?.code;

/** Picks one short name from the provider names TMDB lists. */
export const pickService = (names: string[]): string | undefined =>
  SERVICES.find((s) => names.some((n) => s.match.test(n)))?.name ?? names[0];
