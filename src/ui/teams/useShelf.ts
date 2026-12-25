/** Una lista guardada en este navegador ("Mis equipos" o "Mis héroes"), al día también con lo que haga otra pestaña. */
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { CalcContext } from '../calculator/model';
import { readStorage, writeStorage } from '../storage';
import { heroShelf } from './savedHeroes';
import { teamShelf } from './savedTeams';
import type { Change, Entries, Listed, Opened, Outcome, Removed, SaveError, Shelf, TextStorage } from './shelf';
import { table } from '../i18n';

const browserStorage: TextStorage = { read: readStorage, write: writeStorage };

export interface Library<C> extends Listed<C> {
  readonly status: Opened['status'];
  /** Hace un cambio en lo guardado. Dice si se pudo. */
  readonly change: <T>(change: (entries: Entries) => Change<T>) => Outcome<T>;
  /** Todo lo guardado, tal como está ahora mismo, para la copia de seguridad; sin nada si no se puede leer. */
  readonly entries: () => Entries;
  /** Lo borrado desde que se abrió esta pantalla, para poder deshacerlo. */
  readonly removed: readonly Removed[];
  readonly remove: (key: string) => Outcome<Removed>;
  readonly restore: (gone: Removed) => Outcome<null>;
}

function useShelf<C extends object, Input>(shelf: Shelf<C, Input>, ctx: CalcContext): Library<C> {
  const [text, setText] = useState(() => readStorage(shelf.key));
  const [removed, setRemoved] = useState<readonly Removed[]>([]);
  const reload = () => setText(readStorage(shelf.key));
  useEffect(() => {
    // Solo avisa de lo que escriben las demás pestañas; la clave es null si se borró todo.
    const onStorage = (e: StorageEvent) => {
      if (e.key === shelf.key || e.key === null) reload();
    };
    addEventListener('storage', onStorage);
    return () => removeEventListener('storage', onStorage);
  }, []);
  const list = useMemo(() => {
    const opened = shelf.open(text);
    return { status: opened.status, ...shelf.list(opened.status === 'ready' ? opened.entries : [], ctx) };
  }, [text, ctx]);
  const change: Library<C>['change'] = (next) => {
    const outcome = shelf.change(browserStorage, next);
    reload();
    return outcome;
  };
  return {
    ...list,
    change,
    entries: () => {
      const opened = shelf.open(readStorage(shelf.key));
      return opened.status === 'ready' ? opened.entries : [];
    },
    removed,
    remove: (key) => {
      const outcome = change((entries) => shelf.remove(entries, key));
      if (outcome.ok) setRemoved([...removed, outcome.value]);
      return outcome;
    },
    restore: (gone) => {
      const outcome = change((entries) => shelf.restore(entries, gone));
      if (outcome.ok) setRemoved(removed.filter((r) => r !== gone));
      return outcome;
    },
  };
}

export type SavedTeams = ReturnType<typeof useSavedTeams>;
export const useSavedTeams = (ctx: CalcContext) => useShelf(teamShelf, ctx);

export type SavedHeroes = ReturnType<typeof useSavedHeroes>;
export const useSavedHeroes = (ctx: CalcContext) => useShelf(heroShelf, ctx);

export const SAVE_ERROR = table<SaveError>({
  'not-saved': 'Your browser could not save it: it does not allow saving on this page (some private modes) or it has run out of space. Nothing you had saved has changed.',
  newer: 'What you have saved is from a newer version of this page. Reload the page to be able to change it.',
  missing: 'It is no longer there: it was deleted in another tab.',
}, {
  'not-saved': 'El navegador no ha podido guardarlo: no deja guardar en esta página (algunos modos privados) o no le queda sitio. No ha cambiado nada de lo que tenías guardado.',
  newer: 'Lo que tienes guardado es de una versión más nueva de esta página. Recárgala para poder cambiarlo.',
  missing: 'Ya no está: se borró desde otra pestaña.',
});
