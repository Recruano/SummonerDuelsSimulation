/** El nombre que va escrito en la ficha: de qué tamaño cabe y cuándo lleva un número. */

/** Lo que ocupa cada letra en negrita, en partes de su tamaño; aproximado, para no tener que medir en pantalla. */
const NARROW = /[\s.,:;'’|!iíîïljI]/;
const SLIM = /[-frt]/;
const WIDE = /[mwMWÆ]/;
const letterWidth = (c: string) => (NARROW.test(c) ? 0.31 : SLIM.test(c) ? 0.42 : WIDE.test(c) ? 0.92 : c !== c.toLowerCase() ? 0.69 : 0.59);

const BIGGEST = 13;
const SMALLEST = 9.5;

/** Tamaño de letra para que quepa en ese ancho. `squeeze`: ni con la más pequeña cabe, y hay que estrecharla. */
export function fitName(name: string, width: number): { readonly size: number; readonly squeeze: boolean } {
  const natural = [...name].reduce((sum, c) => sum + letterWidth(c), 0);
  const size = Math.min(BIGGEST, width / natural);
  return size < SMALLEST ? { size: SMALLEST, squeeze: true } : { size: Math.round(size * 10) / 10, squeeze: false };
}

interface Named {
  readonly key: string;
  readonly side: string;
  readonly unit: { readonly name: string };
}

/** El nombre de cada ficha. Dos versiones del mismo héroe en un equipo llevan un número; en equipos distintos ya las separa el color. */
export function tokenNames(tokens: readonly Named[]): ReadonlyMap<string, string> {
  const twins = new Map<string, string[]>();
  for (const { key, side, unit } of tokens) {
    const id = `${side} ${unit.name}`;
    twins.set(id, [...(twins.get(id) ?? []), key].sort());
  }
  return new Map(
    tokens.map(({ key, side, unit }) => {
      const same = twins.get(`${side} ${unit.name}`)!;
      return [key, same.length > 1 ? `${unit.name} ${same.indexOf(key) + 1}` : unit.name];
    }),
  );
}
