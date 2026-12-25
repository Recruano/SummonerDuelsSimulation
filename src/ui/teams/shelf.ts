/**
 * Una lista de cosas guardadas con nombre en el navegador, sin DOM: la usan "Mis
 * equipos" (savedTeams.ts) y "Mis héroes" (savedHeroes.ts). Se prueba en
 * tests/ui/teams.test.ts y tests/ui/heroes.test.ts.
 *
 * En el navegador va así: { version: 1, <field>: [{ id, name, rev, ...contenido }] }.
 *
 * Para no perder nada, cada cambio vuelve a leer lo guardado (puede haberlo
 * cambiado otra pestaña), toca solo lo suyo y copia lo demás tal cual está, se
 * entienda o no.
 */
import type { CalcContext } from '../calculator/model';
import { t } from '../i18n';
import { isObj, plainText, type Read } from './readTeam';

const VERSION = 1;
export const MAX_NAME_LENGTH = 40;

/** Qué se guarda en la lista: `C` es su contenido ya comprobado. */
interface ShelfKind<C extends object> {
  readonly key: string;
  /** Donde se aparta la lista entera si un día no se puede leer. */
  readonly brokenKey: string;
  readonly field: string;
  /** Cómo se llama lo que no tiene nombre. */
  readonly unnamed: () => string;
  /** Comprueba algo que viene de fuera; null si no se entiende. */
  readonly read: (raw: unknown, ctx: CalcContext) => Read<C> | null;
  /** Solo lo que se guarda, siempre en el mismo orden. */
  readonly content: (item: C) => C;
  /** No tiene nada dentro: al cargar una copia no se añade. */
  readonly isEmpty?: (item: C) => boolean;
}

/** Algo de la lista, ya comprobado. */
export type Stored<C> = Read<C> & {
  readonly id: string;
  readonly name: string;
  /** Sube cada vez que cambia su contenido: así se sabe si lo cambió otra pestaña. */
  readonly rev: number;
};

/** De cuál de la lista viene algo, y cómo estaba entonces. */
export type StoredLink = Pick<Stored<unknown>, 'id' | 'rev'>;

/** Algo como está guardado: sin comprobar. */
type Entry = unknown;
export type Entries = readonly Entry[];

export type Opened =
  | { readonly status: 'ready'; readonly entries: Entries }
  /** No se entiende la lista entera. */
  | { readonly status: 'broken'; readonly text: string }
  /** La guardó una versión posterior de la página. */
  | { readonly status: 'newer' };

export interface Listed<C> {
  readonly items: readonly Stored<C>[];
  /** Los que no se entienden: siguen guardados y se pueden borrar. */
  readonly unreadable: readonly { readonly key: string; readonly name: string }[];
}

/** La lista después del cambio y lo que interesa de él; null si eso ya no está. */
export type Change<T> = { readonly entries: Entries; readonly value: T } | null;
type Done<T> = NonNullable<Change<T>>;

export interface Saved {
  readonly link: StoredLink;
  readonly name: string;
}

/** Algo borrado, tal como estaba, para poder deshacerlo. */
export interface Removed {
  readonly name: string;
  readonly entry: Entry;
  readonly index: number;
}

/** Lo que pasó al cargar una copia. */
export interface Merged {
  readonly added: number;
  /** Los que ya estaban, quizá con otro nombre: no se repiten. */
  readonly known: number;
  /** Los que no se entienden: se quedan fuera. */
  readonly unreadable: number;
  /** Lo que se quitó de los añadidos porque ya no vale. */
  readonly lost: readonly string[];
}

/** Donde se guarda (el del navegador está en storage.ts). `write` dice si se pudo. */
export interface TextStorage {
  readonly read: (key: string) => string | null;
  readonly write: (key: string, value: unknown) => boolean;
}

export type SaveError = 'not-saved' | 'newer' | 'missing';
export type Outcome<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: SaveError };

const cut = (text: string, length: number) => [...text].slice(0, length).join('').trim();

/** Sin saltos de línea ni espacios de más, y con un largo máximo. */
export const cleanName = (name: string): string => plainText(name, MAX_NAME_LENGTH);

const idOf = (entry: Entry): string | null => (isObj(entry) && typeof entry.id === 'string' && entry.id !== '' ? entry.id : null);
const revOf = (entry: Entry): number => (isObj(entry) && Number.isInteger(entry.rev) ? (entry.rev as number) : 0);
/** Cómo se señala algo de la lista, aunque no se entienda. */
const keyOf = (entry: Entry): string => idOf(entry) ?? JSON.stringify(entry);
const find = (entries: Entries, key: string): Entry | undefined => entries.find((e) => keyOf(e) === key);
const swap = (entries: Entries, old: Entry, next: Entry): Entries => entries.map((e) => (e === old ? next : e));

/** Al azar y no por orden: un número libre podría ser el de algo recién borrado. */
function newId(entries: Entries, used: Set<unknown> = new Set(entries.map(idOf))): string {
  for (;;) {
    const id = Math.random().toString(36).slice(2, 12);
    if (id === '' || used.has(id)) continue;
    used.add(id);
    return id;
  }
}

export type Shelf<C extends object, Input = C> = ReturnType<typeof createShelf<C, Input>>;

/** `Input` es lo que se le da para guardar, si no hace falta que venga tan completo como `C`. */
export function createShelf<C extends object, Input = C>(kind: ShelfKind<C>) {
  const { key, brokenKey, field, unnamed, read, content } = kind;

  // ── Leer ───────────────────────────────────────────────────────────────

  function open(json: string | null): Opened {
    if (json === null) return { status: 'ready', entries: [] };
    let saved: unknown;
    try {
      saved = JSON.parse(json);
    } catch {
      return { status: 'broken', text: json };
    }
    if (isObj(saved) && typeof saved.version === 'number' && saved.version > VERSION) return { status: 'newer' };
    const entries = isObj(saved) && saved.version === VERSION ? saved[field] : null;
    return Array.isArray(entries) ? { status: 'ready', entries } : { status: 'broken', text: json };
  }

  const nameOf = (entry: Entry): string => (isObj(entry) && typeof entry.name === 'string' && cleanName(entry.name)) || unnamed();
  const names = (entries: Entries, except?: Entry): string[] => entries.filter((e) => e !== except).map(nameOf);

  /** Lee uno por uno: uno dañado no afecta a los demás. */
  function list(entries: Entries, ctx: CalcContext): Listed<C> {
    const items: Stored<C>[] = [];
    const unreadable: { key: string; name: string }[] = [];
    for (const entry of entries) {
      const id = idOf(entry);
      const item = id && read(entry, ctx);
      if (item) items.push({ id, name: nameOf(entry), rev: revOf(entry), ...item });
      else unreadable.push({ key: keyOf(entry), name: nameOf(entry) });
    }
    return { items, unreadable };
  }

  /** Lo que lleva dentro algo ya leído, en un texto: dos iguales dan el mismo. */
  const contentKey = (item: C): string => JSON.stringify(content(item));

  /** El que ya lleva lo mismo, se llame como se llame. */
  function findSame(items: readonly Stored<C>[], item: C): Stored<C> | undefined {
    const wanted = contentKey(item);
    return items.find((i) => contentKey(i) === wanted);
  }

  // ── Nombres ────────────────────────────────────────────────────────────

  /** Da nombres sin repetir ninguno, tampoco los que ya ha dado. */
  function namer(taken: readonly string[]): (name: string) => string {
    const used = new Set(taken.map((t) => t.toLowerCase()));
    /** Por qué número va cada nombre: con miles iguales, volver a empezar por el 2 no acabaría nunca. */
    const reached = new Map<string, number>();
    return (name) => {
      let next = cleanName(name) || unnamed();
      const base = next.replace(/ \(\d+\)$/, '');
      for (let n = reached.get(base) ?? 2; used.has(next.toLowerCase()); n++) {
        const suffix = ` (${n})`;
        next = cut(base, MAX_NAME_LENGTH - suffix.length) + suffix;
        reached.set(base, n + 1);
      }
      used.add(next.toLowerCase());
      return next;
    };
  }

  /** Ese nombre o, si ya hay algo que se llama así, con un número detrás. */
  const freeName = (name: string, taken: readonly string[]): string => namer(taken)(name);

  // ── Cambiar ────────────────────────────────────────────────────────────

  /** Lo que se guarda: comprobado, y siempre igual escrito. */
  function checked(item: Input, ctx: CalcContext): C {
    const found = read(item, ctx);
    if (!found) throw new Error(t(`It cannot be saved in ${key}`, `No se puede guardar en ${key}`));
    return content(found);
  }

  /** Guarda algo nuevo, lo primero de la lista. */
  function add(entries: Entries, name: string, item: Input, ctx: CalcContext): Done<Saved> {
    const link = { id: newId(entries), rev: 1 };
    const saved = { ...link, name: freeName(name, names(entries)), ...checked(item, ctx) };
    return { entries: [saved, ...entries], value: { link, name: saved.name } };
  }

  /**
   * Guarda los cambios en aquello de lo que viene. Si mientras tanto se guardó con
   * otros o se borró (en otra pestaña), no lo pisa: se guarda aparte (`aside`).
   */
  function saveChanges(entries: Entries, from: StoredLink & { readonly name: string }, item: Input, ctx: CalcContext): Done<Saved & { readonly aside: boolean }> {
    const entry = find(entries, from.id);
    const next = checked(item, ctx);
    const stored = read(entry, ctx);
    const untouched = isObj(entry) && (revOf(entry) === from.rev || (stored !== null && contentKey(stored) === contentKey(next)));
    if (!untouched) {
      const { entries: added, value } = add(entries, from.name, item, ctx);
      return { entries: added, value: { ...value, aside: true } };
    }
    const link = { id: from.id, rev: revOf(entry) + 1 };
    return { entries: swap(entries, entry, { ...entry, ...link, ...next }), value: { link, name: nameOf(entry), aside: false } };
  }

  function rename(entries: Entries, id: string, name: string): Change<string> {
    const entry = find(entries, id);
    if (!isObj(entry)) return null;
    const next = cleanName(name) === '' ? nameOf(entry) : freeName(name, names(entries, entry));
    return { entries: swap(entries, entry, { ...entry, name: next }), value: next };
  }

  /** La copia va justo detrás del original. */
  function duplicate(entries: Entries, id: string): Change<string> {
    const entry = find(entries, id);
    if (!isObj(entry)) return null;
    const copy = { ...entry, id: newId(entries), rev: 1, name: freeName(nameOf(entry), names(entries)) };
    return { entries: entries.flatMap((e) => (e === entry ? [e, copy] : [e])), value: copy.name };
  }

  function remove(entries: Entries, wanted: string): Change<Removed> {
    const index = entries.findIndex((e) => keyOf(e) === wanted);
    if (index < 0) return null;
    const entry = entries[index];
    return { entries: entries.filter((_, i) => i !== index), value: { name: nameOf(entry), entry, index } };
  }

  /** Lo devuelve a su sitio; si ya estaba (otra pestaña), no lo repite. */
  function restore(entries: Entries, { entry, index }: Removed): Done<null> {
    if (find(entries, keyOf(entry)) !== undefined) return { entries, value: null };
    return { entries: [...entries.slice(0, index), entry, ...entries.slice(index)], value: null };
  }

  /** Añade lo de una copia delante de lo que hay, en su orden. No cambia ni borra nada. */
  function merge(entries: Entries, incoming: Entries, ctx: CalcContext): Done<Merged> {
    const here = new Set(list(entries, ctx).items.map(contentKey));
    const ids = new Set<unknown>(entries.map(idOf));
    const nameFor = namer(names(entries));
    const added: Entry[] = [];
    const lost: string[] = [];
    let known = 0;
    for (const entry of incoming) {
      const item = read(entry, ctx);
      if (!item || kind.isEmpty?.(item)) continue;
      if (here.has(contentKey(item))) {
        known++;
        continue;
      }
      const name = nameFor(nameOf(entry));
      added.push({ id: newId(entries, ids), rev: 1, name, ...content(item) });
      lost.push(...item.lost.map((text) => `${name}: ${text}`));
    }
    return { entries: [...added, ...entries], value: { added: added.length, known, unreadable: incoming.length - added.length - known, lost } };
  }

  // ── Guardar ────────────────────────────────────────────────────────────

  /** Relee lo guardado, hace el cambio y lo escribe. Si algo falla, lo guardado queda como estaba. */
  function change<T>(storage: TextStorage, next: (entries: Entries) => Change<T>): Outcome<T> {
    const opened = open(storage.read(key));
    if (opened.status === 'newer') return { ok: false, error: 'newer' };
    // La lista que no se entiende se aparta antes de empezar otra.
    if (opened.status === 'broken' && !storage.write(brokenKey, opened.text)) return { ok: false, error: 'not-saved' };
    const changed = next(opened.status === 'broken' ? [] : opened.entries);
    if (!changed) return { ok: false, error: 'missing' };
    if (!storage.write(key, { version: VERSION, [field]: changed.entries })) return { ok: false, error: 'not-saved' };
    return { ok: true, value: changed.value };
  }

  return { key, brokenKey, open, list, findSame, freeName, add, saveChanges, rename, duplicate, remove, restore, merge, change };
}
