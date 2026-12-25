/** Una tarjeta con lo guardado ("Mis equipos" o "Mis héroes"): cambiar el nombre, duplicar, compartir, borrar y deshacer. */
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { Lost } from './Lost';
import { NameForm } from './NameForm';
import { SharePanel } from './SharePanel';
import type { Share } from './share';
import type { Change, Entries, Outcome, Stored } from './shelf';
import { SAVE_ERROR, type Library } from './useShelf';
import { t } from '../i18n';

interface Props<C> {
  readonly id: string;
  readonly title: string;
  /** Lo que dice cuando no hay ninguno. */
  readonly empty: string;
  /** Lo que pide al cambiar el nombre. */
  readonly nameLabel: string;
  readonly library: Library<C>;
  readonly shelf: {
    readonly rename: (entries: Entries, id: string, name: string) => Change<string>;
    readonly duplicate: (entries: Entries, id: string) => Change<string>;
  };
  /** Al lado del nombre. */
  readonly badges?: (item: Stored<C>) => ComponentChildren;
  readonly body: (item: Stored<C>) => ComponentChildren;
  /** Los botones de ponerlo en algún sitio. */
  readonly targets: (item: Stored<C>) => ComponentChildren;
  /** null si no tiene nada que compartir. */
  readonly share: (item: Stored<C>) => Share | null;
  /** Lo último que se puso desde aquí. */
  readonly undo: { readonly text: string; readonly onUndo: () => void } | null;
}

export function SavedList<C>({ id, title, empty, nameLabel, library, shelf, badges, body, targets, share, undo }: Props<C>) {
  const { items, unreadable, status, change, removed, remove, restore } = library;
  const [renaming, setRenaming] = useState<string | null>(null);
  const [sharing, setSharing] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  /** Si no se pudo, lo avisa. */
  const done = (outcome: Outcome<unknown>) => setProblem(outcome.ok ? null : SAVE_ERROR[outcome.error]);

  return (
    <section class="card" aria-labelledby={id}>
      <h2 id={id}>
        {title}
        {items.length > 0 && <span class="muted"> ({items.length})</span>}
      </h2>
      {status === 'newer' && <p class="error">{SAVE_ERROR.newer}</p>}
      {status === 'broken' && (
        <p class="error">{t(`The “${title}” list cannot be read. Saving something starts a new one, and the current one is set aside in this browser without deleting it.`, `No se puede leer la lista de «${title}». Al guardar algo se empieza otra, y la de ahora se aparta en este navegador sin borrarla.`)}</p>
      )}
      {status === 'ready' && items.length === 0 && <p class="small muted">{empty}</p>}
      {items.length > 0 && (
        <ul class="saved-list">
          {items.map((item) => {
            const shared = share(item);
            return (
              <li key={item.id}>
                {renaming === item.id ? (
                  <NameForm
                    id={`${id}-rename`}
                    label={nameLabel}
                    initial={item.name}
                    onSave={(name) => {
                      done(change((entries) => shelf.rename(entries, item.id, name)));
                      setRenaming(null);
                    }}
                    onCancel={() => setRenaming(null)}
                  />
                ) : (
                  <p class="saved-name">
                    <strong>{item.name}</strong>
                    {badges?.(item)}
                  </p>
                )}
                {body(item)}
                {item.lost.length > 0 && <Lost title={t('No longer valid; it will be used without it:', 'Ya no vale, y se pondrá sin ello:')} items={item.lost} />}
                <div class="row">
                  {targets(item)}
                  <button type="button" class="secondary" onClick={() => setRenaming(item.id)}>
                    {t('Rename', 'Cambiar nombre')}
                  </button>
                  <button type="button" class="secondary" onClick={() => done(change((entries) => shelf.duplicate(entries, item.id)))}>
                    {t('Duplicate', 'Duplicar')}
                  </button>
                  {shared && (
                    <button type="button" class="secondary" aria-expanded={sharing === item.id} onClick={() => setSharing(sharing === item.id ? null : item.id)}>
                      {t('Share', 'Compartir')}
                    </button>
                  )}
                  <button type="button" class="secondary" onClick={() => done(remove(item.id))}>
                    {t('Delete', 'Borrar')}
                  </button>
                </div>
                {sharing === item.id && shared && <SharePanel id={`${id}-share`} share={shared} />}
              </li>
            );
          })}
        </ul>
      )}
      {unreadable.map(({ key, name }) => (
        <p key={key} class="small">
          <span class="error">{t(`“${name}” is damaged and cannot be read.`, `«${name}» está dañado y no se puede leer.`)}</span>{t(' It is still saved.', ' Sigue guardado.')}{' '}
          <button type="button" class="link" onClick={() => done(remove(key))}>
            {t('Delete it', 'Borrarlo')}
          </button>
        </p>
      ))}
      <div role="status">
        {undo && (
          <p class="small">
            {undo.text}{' '}
            <button type="button" class="link" onClick={undo.onUndo}>
              {t('Undo', 'Deshacer')}
            </button>
          </p>
        )}
        {removed.map((gone, i) => (
          <p key={i} class="small">
            {t(`You deleted “${gone.name}”.`, `Has borrado «${gone.name}».`)}{' '}
            <button type="button" class="link" onClick={() => done(restore(gone))}>
              {t('Undo', 'Deshacer')}
            </button>
          </p>
        ))}
      </div>
      {problem && (
        <p class="error" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}
