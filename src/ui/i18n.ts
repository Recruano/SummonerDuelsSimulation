/**
 * Idioma de la página: inglés mientras no se elija otro. Cada texto va escrito en los
 * dos idiomas en el sitio donde se usa, así no puede faltar uno. El motor no sabe nada
 * de esto: sus mensajes se traducen al enseñarlos (engineText.ts) y las descripciones
 * de los datos salen de data/en/ (dataText.ts).
 */
import { readStorage, writeStorage } from './storage';

export const LANGS = ['en', 'es'] as const;
export type Lang = (typeof LANGS)[number];

/** Un texto en los dos idiomas, para tablas que se escriben una sola vez. */
export type Text = Readonly<Record<Lang, string>>;

const STORAGE_KEY = 'feh-pvp-sim:idioma';
const DEFAULT_LANG: Lang = 'en';

function savedLang(): Lang {
  const raw = readStorage(STORAGE_KEY);
  return LANGS.find((l) => raw === JSON.stringify(l)) ?? DEFAULT_LANG;
}

let current: Lang = savedLang();
const listeners = new Set<() => void>();

export const lang = (): Lang => current;

/** Cambia el idioma y lo recuerda en este navegador. */
export function setLang(next: Lang): void {
  if (next === current) return;
  current = next;
  writeStorage(STORAGE_KEY, next);
  for (const listener of listeners) listener();
}

/** Avisa de cada cambio de idioma. Devuelve cómo dejar de escuchar. */
export function onLangChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Lo mismo en los dos idiomas, primero en inglés: se queda con el que toca. */
export const t = <T>(en: T, es: T): T => (current === 'en' ? en : es);

export const pick = (text: Text): string => text[current];

/**
 * Tabla de nombres. Se lee en el idioma de cada momento, así que puede estar fuera de una
 * función; copiarla con `{ ...tabla }` la dejaría en el idioma de ese instante.
 */
export function table<K extends string>(en: Readonly<Record<K, string>>, es: Readonly<Record<NoInfer<K>, string>>): Readonly<Record<K, string>> {
  const out = {} as Record<K, string>;
  for (const key of Object.keys(en) as K[]) Object.defineProperty(out, key, { enumerable: true, get: () => t(en[key], es[key]) });
  return out;
}

/** La primera letra en mayúscula, para empezar una frase con un nombre. */
export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** "a, b y c" o "a, b, and c". */
export const listed = (items: readonly string[]): string => new Intl.ListFormat(current, { type: 'conjunction' }).format(items);

/** Plural del inglés: "1 space", "2 spaces". */
export const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** 40% en inglés, 40 % en español. */
export const percent = (n: number): string => t(`${n}%`, `${n} %`);
