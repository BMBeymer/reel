export type Shelf = 'available' | 'soon' | 'out';

/** A service that stopped having a title, and the day that was noticed. */
export type Gone = { service: string; date: string };

export type Entry = {
  id: string;
  /** Position in the order things were added; later entries are higher. */
  seq: number;
  list: 'watched' | 'watch';
  kind: 'movie' | 'tv';
  title: string;
  season?: number;
  episode?: number;
  year?: number;
  /** Country tag from the notes, such as KR or FR. */
  region?: string;
  /** 0 to 5 in steps of .5. Missing means not rated. */
  rating?: number;
  /** ISO date, YYYY-MM-DD. */
  watched?: string;
  /** ISO date, YYYY-MM-DD. */
  release?: string;
  /** The first of `services`, or what the notes said. */
  service?: string;
  /** Everywhere it streams, as TMDB last said. */
  services?: string[];
  gone?: Gone[];
  /** How long it runs. For a show, one episode. 0 when TMDB does not say. */
  minutes?: number;
  /** Particularly interested: shown in yellow. */
  priority?: boolean;
  /** Seen before this. Shown as ↺. */
  rewatch?: boolean;
  /** The person's own words: why, or who recommended it. */
  note?: string;
  /** Place in the hand-made order, if the list was rearranged. */
  pos?: number;
  /** Where the notes had it. Release date and service take over when known. */
  shelf?: Shelf;
  tmdb?: number;
  /** The title was set from TMDB, so a later edit by hand is left alone. */
  titled?: boolean;
  /** The name it had before that, such as HOTD. Searching and importing still know it. */
  was?: string;
  /** When TMDB was last asked about it, in epoch milliseconds. */
  checked?: number;
};

export type NewEntry = Omit<Entry, 'id' | 'seq'>;

/** A movie or a whole show in a custom list. Its rating and date come from the watched log. */
export type ListItem = {
  id: string;
  kind: 'movie' | 'tv';
  title: string;
  year?: number;
  tmdb?: number;
  was?: string;
  rewatch?: boolean;
};
export type NewItem = Omit<ListItem, 'id'>;

export type Profile = { name: string; icon: string; services: string[] };

export type CustomList = { id: string; name: string; ranked: boolean; items: ListItem[] };
export type ImportedList = { name: string; ranked: boolean; items: NewItem[] };
