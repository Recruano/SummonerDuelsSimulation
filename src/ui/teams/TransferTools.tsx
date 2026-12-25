/** Abrir lo que te mandan y la copia de seguridad, en un archivo, de "Mis equipos" y "Mis héroes". */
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
  readonly teams: SavedTeams;
  readonly heroes: SavedHeroes;
  readonly onOpen: (text: string) => Promise<string | null>;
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

export function TransferTools({ ctx, teams, heroes, onOpen }: Props) {
  const [text, setText] = useState('');
  const [linkProblem, setLinkProblem] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<readonly Loaded[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const isEmpty = [teams, heroes].every(({ items, unreadable }) => items.length + unreadable.length === 0);

  const fail = (why: string) => {
    setLoaded(null);
    setProblem(why);
  };
  const download = () => downloadText(writeBackup({ teams: teams.entries(), heroes: heroes.entries() }), t(`feh-backup-${today()}.json`, `copia-feh-${today()}.json`));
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
    // Lo que la copia no trae no se toca.
    setLoaded([
      ...(incoming.teams.length > 0 ? [{ what: 'teams', outcome: teams.change((entries) => teamShelf.merge(entries, incoming.teams, ctx)) } as const] : []),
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
          setLinkProblem(await onOpen(text));
        }}
      >
        <label class="field wide" for="open-shared">
          <span>{t('Someone sent you a team, a Hero or a duel', 'Te han mandado un equipo, un héroe o un duelo')}</span>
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
      <div class="row">
        <span class="row-label">{t('Backup', 'Copia de seguridad')}</span>
        <button type="button" class="secondary" disabled={isEmpty} onClick={download}>
          {t('Download everything', 'Descargar todo')}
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
      <p class="small muted">{t('Your teams and Heroes are saved only in this browser: if you clear its data, they are deleted too. Loading a backup adds the ones you are missing and does not touch the ones you have.', 'Tus equipos y tus héroes se guardan solo en este navegador: si borras sus datos, se borran también. Cargar una copia añade los que falten y no toca los que tienes.')}</p>
      <div role="status">
        {loaded?.length === 0 && <p class="small">{t('The backup is empty.', 'La copia no tiene nada.')}</p>}
        {loaded?.map(({ what, outcome }) => (
          <div key={what}>
            <p class={outcome.ok ? 'small' : 'small error'}>
              {WHAT_NAME[what]}: {outcome.ok ? summary(outcome.value) : SAVE_ERROR[outcome.error]}
              {outcome.ok && '.'}
            </p>
            {outcome.ok && outcome.value.lost.length > 0 && <Lost title={t('These parts are no longer valid and were removed:', 'Se ha quitado lo que ya no vale:')} items={outcome.value.lost} />}
          </div>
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
