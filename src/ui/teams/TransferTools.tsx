/** Abrir lo que te mandan y la copia de seguridad, en un archivo, de "Mis equipos" y "Mis héroes". */
import type { ComponentChildren } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { downloadText, today } from '../browser';
import type { CalcContext } from '../calculator/model';
import { Lost } from './Lost';
import { MAX_BACKUP_BYTES, readBackup, writeBackup } from './backup';
import { heroShelf } from './savedHeroes';
import { teamShelf } from './savedTeams';
import type { Merged, Outcome } from './shelf';
import { SAVE_ERROR, type SavedHeroes, type SavedTeams } from './useShelf';
import { count, pick, t, table, type Text } from '../i18n';

interface Props {
  readonly ctx: CalcContext;
  /** null en la calculadora, que solo trata con héroes. */
  readonly teams: SavedTeams | null;
  readonly heroes: SavedHeroes;
  /** Abre lo que se pega. Si no puede, dice por qué. */
  readonly onOpen: (text: string) => Promise<ComponentChildren>;
  /** Lo que se ha abierto, si se enseña aquí mismo. */
  readonly children?: ComponentChildren;
}

const NOT_A_BACKUP: Text = {
  en: 'That file is not a backup from this page, or it is damaged. Nothing has changed.',
  es: 'Ese archivo no es una copia de seguridad de esta página, o está dañado. No ha cambiado nada.',
};

const WHAT_NAME = table({ teams: 'Teams', heroes: 'Heroes' }, { teams: 'Equipos', heroes: 'Héroes' });

/** Lo que pasó con los equipos o con los héroes de una copia. */
interface Loaded {
  readonly what: 'teams' | 'heroes';
  readonly outcome: Outcome<Merged>;
}

const summary = ({ added, known, unreadable }: Merged): string =>
  [
    added > 0 && count(added, t('added', 'añadido'), t('added', 'añadidos')),
    known > 0 && count(known, t('you already had', 'que ya tenías'), t('you already had', 'que ya tenías')),
    unreadable > 0 && count(unreadable, t('that could not be understood and was left out', 'que no se entiende y se queda fuera'), t('that could not be understood and were left out', 'que no se entienden y se quedan fuera')),
  ]
    .filter(Boolean)
    .join(', ');

export function TransferTools({ ctx, teams, heroes, onOpen, children }: Props) {
  const [text, setText] = useState('');
  const [linkProblem, setLinkProblem] = useState<ComponentChildren>(null);
  const [loaded, setLoaded] = useState<readonly Loaded[] | null>(null);
  /** Los equipos de una copia que se carga donde solo hay héroes. */
  const [leftOut, setLeftOut] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const isEmpty = [teams, heroes].every((list) => !list || list.items.length + list.unreadable.length === 0);

  const fail = (why: string) => {
    setLoaded(null);
    setLeftOut(0);
    setProblem(why);
  };
  const fileName = teams ? t('feh-backup', 'copia-feh') : t('feh-heroes', 'heroes-feh');
  const download = () => downloadText(writeBackup({ teams: teams?.entries() ?? [], heroes: heroes.entries() }), `${fileName}-${today()}.json`);
  const load = async (picked: File) => {
    if (picked.size > MAX_BACKUP_BYTES) return fail(pick(NOT_A_BACKUP));
    let backup;
    try {
      backup = readBackup(await picked.text());
    } catch {
      return fail(t('The file could not be read.', 'No se ha podido leer el archivo.'));
    }
    if (backup === 'newer') return fail(t('That backup is from a newer version of this page. Reload the page and try again.', 'Esa copia es de una versión más nueva de esta página. Recárgala y vuelve a intentarlo.'));
    if (backup === 'broken') return fail(pick(NOT_A_BACKUP));
    const incoming = backup;
    setProblem(null);
    setLeftOut(teams ? 0 : incoming.teams.length);
    // Lo que la copia no trae no se toca.
    setLoaded([
      ...(teams && incoming.teams.length > 0 ? [{ what: 'teams', outcome: teams.change((entries) => teamShelf.merge(entries, incoming.teams, ctx)) } as const] : []),
      ...(incoming.heroes.length > 0 ? [{ what: 'heroes', outcome: heroes.change((entries) => heroShelf.merge(entries, incoming.heroes, ctx)) } as const] : []),
    ]);
  };

  return (
    <section class="card transfer" aria-labelledby="transfer">
      <h2 id="transfer">{t('Links and backup', 'Enlaces y copia de seguridad')}</h2>
      <form
        class="row"
        onSubmit={async (e) => {
          e.preventDefault();
          const why = await onOpen(text);
          setLinkProblem(why);
          if (!why) setText('');
        }}
      >
        <label class="field wide" for="open-shared">
          <span>{teams ? t('Someone sent you a team, a Hero or a duel', 'Te han mandado un equipo, un héroe o un duelo') : t('Someone sent you a Hero', 'Te han mandado un héroe')}</span>
          <input
            id="open-shared"
            type="text"
            autocomplete="off"
            placeholder={t('Paste the link or the code here', 'Pega aquí el enlace o el código')}
            value={text}
            onInput={(e) => {
              setText(e.currentTarget.value);
              setLinkProblem(null);
            }}
          />
        </label>
        <button type="submit" class="secondary" disabled={text.trim() === ''}>
          {t('View', 'Ver')}
        </button>
      </form>
      {linkProblem && (
        <p class="small error" role="alert">
          {linkProblem}
        </p>
      )}
      {children}
      <div class="row">
        <span class="row-label">{t('Backup', 'Copia de seguridad')}</span>
        <button type="button" class="secondary" disabled={isEmpty} onClick={download}>
          {teams ? t('Download everything', 'Descargar todo') : t('Download my Heroes', 'Descargar mis héroes')}
        </button>
        <button type="button" class="secondary" onClick={() => file.current?.click()}>
          {t('Load a backup', 'Cargar una copia')}
        </button>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          hidden
          aria-label={t('Backup file', 'Archivo de la copia de seguridad')}
          onChange={async (e) => {
            const input = e.currentTarget;
            const picked = input.files?.[0];
            if (picked) await load(picked);
            // Así se puede volver a elegir el mismo archivo.
            input.value = '';
          }}
        />
      </div>
      <p class="small muted">
        {teams
          ? t('Your teams and Heroes are saved only in this browser: if you clear its data, they are deleted too. Loading a backup adds the ones you are missing and does not touch the ones you have.', 'Tus equipos y tus héroes se guardan solo en este navegador: si borras sus datos, se borran también. Cargar una copia añade los que falten y no toca los que tienes.')
          : t('Your Heroes are saved only in this browser: if you clear its data, they are deleted too. Loading a backup adds the ones you are missing and does not touch the ones you have.', 'Tus héroes se guardan solo en este navegador: si borras sus datos, se borran también. Cargar una copia añade los que falten y no toca los que tienes.')}
      </p>
      <div role="status">
        {loaded?.length === 0 && leftOut === 0 && <p class="small">{t('The backup is empty.', 'La copia no tiene nada.')}</p>}
        {loaded?.map(({ what, outcome }) => (
          <div key={what}>
            <p class={outcome.ok ? 'small' : 'small error'}>
              {WHAT_NAME[what]}: {outcome.ok ? summary(outcome.value) : SAVE_ERROR[outcome.error]}
              {outcome.ok && '.'}
            </p>
            {outcome.ok && outcome.value.lost.length > 0 && <Lost title={t('These parts are no longer valid and were removed:', 'Se ha quitado lo que ya no vale:')} items={outcome.value.lost} />}
          </div>
        ))}
        {leftOut > 0 && <p class="small">{t(`${count(leftOut, 'team was', 'teams were')} not loaded: for that, load this backup in “Summoner Duels Simulation”.`, `No se ${leftOut === 1 ? 'ha' : 'han'} cargado ${count(leftOut, 'equipo', 'equipos')}: para eso, carga esta copia en «Simulación de Summoner Duels».`)}</p>}
      </div>
      {problem && (
        <p class="error" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}
