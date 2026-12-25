/**
 * Skills de serie de cada unidad (data/catalog/kits.json): las últimas que aprende en
 * cada ranura, según la wiki. Las escribe scripts/wiki/build-kits.mjs. Como el catálogo,
 * se descargan aparte y solo cuando se piden.
 */
export const KIT_SLOTS = ['weapon', 'assist', 'special', 'a', 'b', 'c', 'x'] as const;

/** Ids de sus skills; sin el campo, no trae ninguna de esa ranura. */
export type Kit = Readonly<Partial<Record<(typeof KIT_SLOTS)[number], string>>>;

/** Por id de unidad. */
export type Kits = Readonly<Record<string, Kit>>;

export async function loadKits(): Promise<Kits> {
  return (await import('../../data/catalog/kits.json')).default as Kits;
}
