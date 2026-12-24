export type Shelf = 'available' | 'soon' | 'out';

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
  service?: string;
  priority?: boolean;
  /** Where the notes had it. Release date and service take over when known. */
  shelf?: Shelf;
  tmdb?: number;
  /** When TMDB was last asked about it, in epoch milliseconds. */
  checked?: number;
};

export type NewEntry = Omit<Entry, 'id' | 'seq'>;
