/** Los botones de un héroe, en un equipo o en la calculadora: guardarlo en "Mis héroes", poner uno guardado y compartirlo. */
import { useState } from 'preact/hooks';
import type { UnitBuild } from '../../engine';
import type { CalcContext } from '../calculator/model';
import { ConfirmButton } from '../components/ConfirmButton';
import { SearchSelect } from '../components/SearchSelect';
import { NameForm } from './NameForm';
import { SharePanel } from './SharePanel';
import { readHero } from './readTeam';
import { heroShelf, suggestedHeroName, type NamedHero } from './savedHeroes';
import type { Outcome } from './shelf';
import { SAVE_ERROR, type SavedHeroes } from './useShelf';
import { t } from '../i18n';

/** Un puesto de un equipo o un lado de la calculadora. */
export interface HeroPlace {
  readonly onPut: (hero: NamedHero) => void;
  /** Lo último que se puso en él, en palabras; `onUndo` vuelve a lo de antes. */
  readonly undo: { readonly text: string } | null;
  readonly onUndo: () => void;
}

interface Props {
  readonly id: string;
  readonly ctx: CalcContext;
  readonly library: SavedHeroes;
  /** El héroe que hay puesto, si hay alguno. */
  readonly build: UnitBuild | null;
  readonly place: HeroPlace;
}

export function HeroTools({ id, ctx, library, build, place }: Props) {
  const { items, change } = library;
  const [open, setOpen] = useState<'save' | 'load' | 'share' | null>(null);
  const [message, setMessage] = useState<{ readonly text: string; readonly isError: boolean } | null>(null);
  // Lo que es del duelo o del combate (la temporada, "No Support") no es del héroe.
  const hero = build && readHero({ build }, ctx);
  const same = hero && heroShelf.findSame(items, hero);
  const versions = hero ? items.filter((h) => h.build.unitId === hero.build.unitId) : [];

  const show = (panel: typeof open) => {
    setOpen(panel);
    setMessage(null);
  };
  const saved = <T,>(outcome: Outcome<T>, text: (value: T) => string | null) => {
    const said = outcome.ok ? text(outcome.value) : SAVE_ERROR[outcome.error];
    setMessage(said ? { text: said, isError: !outcome.ok } : null);
    // Si no se pudo guardar, el nombre escrito se queda para volver a intentarlo.
    if (outcome.ok) setOpen(null);
  };
  const picker = (
    <label class="field wide" for={`${id}-load`}>
      <span>{t('One from “My Heroes”', 'Uno de «Mis héroes»')}</span>
      <SearchSelect
        id={`${id}-load`}
        value={null}
        placeholder={t('Type its name…', 'Escribe su nombre…')}
        options={items.map((h) => {
          const unit = ctx.game.unitsById.get(h.build.unitId)!;
          return { value: h.id, label: h.name, tag: h.name.includes(unit.name) ? unit.title : `${unit.name}: ${unit.title}`, keywords: `${unit.name} ${unit.title}` };
        })}
        onChange={(chosen) => {
          const found = items.find((h) => h.id === chosen);
          if (!found) return;
          show(null);
          place.onPut(found);
        }}
      />
    </label>
  );

  return (
    <div class="team-tools">
      {hero ? (
        <div class="row">
          {same ? (
            <span class="small muted">{t(`It is in “My Heroes”, as “${same.name}”.`, `Está en «Mis héroes», como «${same.name}».`)}</span>
          ) : (
            <button type="button" class="secondary" aria-expanded={open === 'save'} onClick={() => show(open === 'save' ? null : 'save')}>
              {t('Save Hero', 'Guardar héroe')}
            </button>
          )}
          {items.length > 0 && (
            <button type="button" class="secondary" aria-expanded={open === 'load'} onClick={() => show(open === 'load' ? null : 'load')}>
              {t('Use a saved one', 'Poner uno guardado')}
            </button>
          )}
          <button type="button" class="secondary" aria-expanded={open === 'share'} onClick={() => show(open === 'share' ? null : 'share')}>
            {t('Share Hero', 'Compartir héroe')}
          </button>
        </div>
      ) : (
        items.length > 0 && picker
      )}
      {hero && open === 'save' && !same && (
        <>
          <NameForm
            id={`${id}-name`}
            label={t('Hero name', 'Nombre del héroe')}
            initial={heroShelf.freeName(suggestedHeroName(hero.build, ctx), items.map((h) => h.name))}
            onSave={(name) => saved(change((entries) => heroShelf.add(entries, name, hero, ctx)), () => null)}
            onCancel={() => show(null)}
          />
          {versions.length > 0 && (
            <div class="row">
              <span class="row-label">{t('Or save it in place of one you already have:', 'O guárdalo en lugar de uno que ya tienes:')}</span>
              {versions.map(({ id: savedId, rev, name }) => (
                <ConfirmButton
                  key={savedId}
                  label={t(`“${name}”`, `«${name}»`)}
                  question={t(`Replace “${name}” with this one?`, `¿Cambiar «${name}» por este?`)}
                  onConfirm={() =>
                    saved(
                      change((entries) => heroShelf.saveChanges(entries, { id: savedId, rev, name }, hero, ctx)),
                      (done) => (done.aside ? t(`“${name}” had been changed in another tab: this one is saved separately, as “${done.name}”.`, `«${name}» se había cambiado desde otra pestaña: este está guardado aparte, como «${done.name}».`) : null),
                    )
                  }
                />
              ))}
            </div>
          )}
        </>
      )}
      {hero && open === 'load' && <div class="row">{picker}</div>}
      {hero && open === 'share' && <SharePanel id={`${id}-share`} share={{ kind: 'hero', hero: { name: same?.name ?? '', build: hero.build } }} />}
      {place.undo && (
        <p class="small muted" role="status">
          {place.undo.text}{' '}
          <button type="button" class="link" onClick={place.onUndo}>
            {t('Undo', 'Deshacer')}
          </button>
        </p>
      )}
      {message && (
        <p class={message.isError ? 'small error' : 'small'} role={message.isError ? 'alert' : 'status'}>
          {message.text}
        </p>
      )}
    </div>
  );
}
