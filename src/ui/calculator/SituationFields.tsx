/**
 * Situación de un lado hasta que exista el mapa: capitán, estados activos,
 * otras cosas del mapa y aliados / rivales cercanos (docs/mecanicas/estados.md).
 */
import { useMemo } from 'preact/hooks';
import { ALLY_SUPPORT_RANKS, MOVE_TYPES, WEAPON_TYPES, type CombatStatKey, type MoveType, type SituationFlag, type StatusData, type WeaponTypeId } from '../../engine';
import { colorName, weaponName } from '../components/icons';
import { NumberField } from '../components/NumberField';
import { SearchSelect, type SearchOption } from '../components/SearchSelect';
import { StatRow, type StatValues } from '../components/StatRow';
import { MAX_NEARBY_DISTANCE, reachesOthers, type CalcContext, type NearbyState, type SideState } from './model';
import { skillText, statusText } from '../dataText';
import { pick, t, table, type Text } from '../i18n';

const MOVE_LABEL = table<MoveType>(
  { infantry: 'Infantry', armored: 'Armored', cavalry: 'Cavalry', flying: 'Flying' },
  { infantry: 'Infantería', armored: 'Acorazado', cavalry: 'Caballería', flying: 'Volador' },
);

const COMBAT_TAG = table({ none: 'map only', implemented: '', pending: 'no effect' }, { none: 'solo mapa', implemented: '', pending: 'sin efecto' });

export const FLAGS: readonly { flag: SituationFlag; label: Text; title: Text }[] = [
  { flag: 'transformed', label: { en: 'Transformed', es: 'Transformada' }, title: { en: 'Transformed beast unit', es: 'Unidad bestia transformada' } },
  { flag: 'acted', label: { en: 'Already acted this turn', es: 'Ya actuó este turno' }, title: { en: 'Some skills check it', es: 'Lo miran algunas skills' } },
  { flag: 'savior', label: { en: 'Savior triggered', es: 'Savior activado' }, title: { en: 'It fights in place of an ally because of its Savior skill', es: 'Combate en lugar de un aliado por su skill de Savior' } },
  { flag: 'second-combat', label: { en: 'Second combat of the turn', es: 'Segundo combate del turno' }, title: { en: 'Its second combat of that kind this turn (Goddess Bearer…)', es: 'Su segundo combate de esa clase en el turno (Goddess Bearer…)' } },
  {
    flag: 'terrain-nearby',
    label: { en: 'Special terrain nearby', es: 'Terreno especial cerca' },
    title: { en: 'There is a space with a Divine Vein, defensive terrain or difficult terrain within 2 spaces of it or of its foe', es: 'Hay una casilla con Divine Vein, defensiva o difícil a 2 casillas o menos de ella o de su rival' },
  },
  { flag: 'own-divine-vein', label: { en: 'On a Divine Vein from its team', es: 'Sobre una Divine Vein de su equipo' }, title: { en: 'The Human Heart', es: 'The Human Heart' } },
  { flag: 'style', label: { en: 'Uses its Style', es: 'Usa su Style' }, title: { en: 'Turns on what its skills say about the Style; if it attacks from farther away, also set the distance above', es: 'Activa lo que sus skills dicen del Style; si ataca desde más lejos, pon también la distancia arriba' } },
  { flag: 'cadenza', label: { en: 'It is its Cadenza', es: 'Es su Cadenza' }, title: { en: 'It attacks again after its combat: its area-of-effect Special does not trigger', es: 'Ataca otra vez después de su combate: no activa su Special de área' } },
  {
    flag: 'out-of-area',
    label: { en: 'Outside the area-of-effect Special', es: 'Fuera del Special de área' },
    title: { en: 'It came in through Savior and was not in the area of the area-of-effect Special: it reaches combat without that damage', es: 'Entró por Savior y no estaba en la zona del Special de área: llega al combate sin ese daño' },
  },
  { flag: 'fought', label: { en: 'Already fought this turn', es: 'Ya combatió este turno' }, title: { en: 'It already took part in another combat this turn', es: 'Ya participó en otro combate en este turno' } },
  { flag: 'team-fought', label: { en: 'Its team already fought this turn', es: 'Su equipo ya combatió este turno' }, title: { en: 'It or an ally already fought this turn', es: 'Ella o un aliado ya combatieron en este turno' } },
  { flag: 'team-fought-twice', label: { en: 'Its team already fought twice', es: 'Su equipo ya hizo dos combates' }, title: { en: 'Its team has already fought two or more times this turn', es: 'En este turno su equipo ya combatió dos veces o más' } },
  { flag: 'foe-in-line', label: { en: 'Foe in a straight line', es: 'Rival en línea recta' }, title: { en: 'Its foe is in the same row or column', es: 'Su rival está en la misma fila o columna' } },
  { flag: 'foe-in-3-lines', label: { en: 'Foe in its 3 rows or columns', es: 'Rival en sus 3 filas o columnas' }, title: { en: 'Its foe is in the 3 rows or the 3 columns centered on it: it only matters 4 or more spaces away', es: 'Su rival está en las 3 filas o las 3 columnas centradas en ella: solo importa a 4 casillas o más' } },
  { flag: 'fought-before', label: { en: 'Already fought in another turn', es: 'Ya combatió en otro turno' }, title: { en: 'It already fought in an earlier turn on this map (Pure Obsession)', es: 'Ya combatió en un turno anterior de este mapa (Pure Obsession)' } },
  {
    flag: 'turn-effect-used',
    label: { en: 'Already used its “once per turn” effect', es: 'Ya gastó su efecto de "una vez por turno"' },
    title: { en: 'Emblem Roy’s survival with 1 HP, the All for One reduction for an ally, the 1-damage cap from Goddess of Fate (this one, for the whole team)…', es: 'Sobrevivir con 1 HP de Emblem Roy, la reducción de All for One a un aliado, el tope de 1 de daño de Goddess of Fate (este, de todo el equipo)…' },
  },
  {
    flag: 'map-effect-used',
    label: { en: 'Used its “once per map” effect', es: 'Gastó su «una vez por mapa»' },
    title: { en: 'Its once-per-map survival with 1 HP was already used on this map (Emblem’s Miracle and similar)', es: "Ya se usó en este mapa su efecto de sobrevivir con 1 HP una vez por mapa (Emblem's Miracle y parecidos)" },
  },
  { flag: 'partner-in-team', label: { en: 'Its support partner is on the team', es: 'Su pareja de apoyo está en el equipo' }, title: { en: 'Even if it has already fallen (Bond Blast)', es: 'Aunque ya haya caído (Bond Blast)' } },
  { flag: 'team-lost', label: { en: 'Someone on its team fell this turn', es: 'Cayó alguien de su equipo este turno' }, title: { en: 'In the current turn (phase) (Fell Barrier)', es: 'En el turno (fase) actual (Fell Barrier)' } },
  { flag: 'team-lost-twice', label: { en: 'Two or more fell this turn', es: 'Cayeron dos o más este turno' }, title: { en: 'On its team, in the current turn (phase); also check “Someone on its team fell…”', es: 'De su equipo, en el turno (fase) actual; marca también «Cayó alguien…»' } },
  { flag: 'team-lost-before', label: { en: 'Someone fell in another turn', es: 'Cayó alguien en otro turno' }, title: { en: 'On its team, in an earlier turn', es: 'De su equipo, en un turno anterior' } },
  {
    flag: 'ally-pair-nearby',
    label: { en: 'Pair of allies nearby', es: 'Pareja de aliados cerca' },
    title: { en: 'Within 3 spaces there are two allies who are support partners with each other', es: 'A 3 casillas o menos hay dos aliados que son pareja de apoyo entre sí' },
  },
  { flag: 'ally-pair', label: { en: 'Pair of allies on the team', es: 'Pareja de aliados en el equipo' }, title: { en: 'On the team there are two allies who are support partners with each other', es: 'En el equipo hay dos aliados que son pareja de apoyo entre sí' } },
  { flag: 's-plus-pair', label: { en: 'S+ rank support pair', es: 'Pareja de apoyo de rango S+' }, title: { en: 'There is an S+ rank support pair on the map', es: 'Hay en el mapa una pareja de apoyo de rango S+' } },
];

interface Props {
  readonly prefix: string;
  readonly side: SideState;
  readonly set: (patch: Partial<SideState>) => void;
  readonly ctx: CalcContext;
}

export function SituationFields({ prefix: p, side, set, ctx }: Props) {
  const check = (label: string, title: string, checked: boolean, onChange: (v: boolean) => void) => (
    <label class="check" title={title} key={label}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange((e.target as HTMLInputElement).checked)} />
      {label}
    </label>
  );
  const more = side.flags.length + Object.keys(side.greatTalent).length;
  return (
    <fieldset class="group">
      <legend>{t('Situation and statuses', 'Situación y estados')}</legend>
      {check(t('It is the captain', 'Es el capitán'), t('Needed for its Captain Skill to work', 'Hace falta para que actúe su Captain Skill'), side.isCaptain, (isCaptain) => set({ isCaptain }))}
      {check(
        t('First combat of the turn', 'Primer combate del turno'),
        t('The first combat it initiates this turn (if it attacks) or the first one in which it is attacked (if it defends). Used by Fallen Star, several rings…', 'El primer combate que inicia en este turno (si ataca) o el primero en que la atacan (si defiende). Lo usan Fallen Star, varios anillos…'),
        side.firstCombatThisTurn,
        (firstCombatThisTurn) => set({ firstCombatThisTurn }),
      )}

      <StatusPicker id={`${p}status-add`} label={t('Statuses', 'Estados')} statuses={side.statuses} onChange={(statuses) => set({ statuses })} ctx={ctx} />

      <details class="more">
        <summary>{t(`More from the map${more > 0 ? ` (${more})` : ''}`, `Más del mapa${more > 0 ? ` (${more})` : ''}`)}</summary>
        <div class="row">
          {FLAGS.map(({ flag, label, title }) =>
            check(pick(label), pick(title), side.flags.includes(flag), (on) =>
              set({ flags: on ? [...side.flags, flag] : side.flags.filter((f) => f !== flag) }),
            ),
          )}
        </div>
        <StatRow id={`${p}talent`} label={t('Accumulated Great Talent', 'Great Talent acumulado')} values={side.greatTalent} onChange={(greatTalent) => set({ greatTalent })} />
      </details>

      <NearbyList id={`${p}allies`} label={t('Allies', 'Aliados')} allies units={side.allies} onChange={(allies) => set({ allies })} ctx={ctx} />
      <NearbyList
        id={`${p}foes`}
        label={t('Other foes (not counting the one in this combat)', 'Otros rivales (sin contar al de este combate)')}
        units={side.foes}
        onChange={(foes) => set({ foes })}
        ctx={ctx}
      />
      <p class="muted small">{t('Distance in spaces (1 = adjacent). The rest is only needed if a skill asks for it.', 'Distancia en casillas (1 = adyacente). Lo demás solo hace falta si alguna skill lo pide.')}</p>
    </fieldset>
  );
}

const STATUS_KIND_LABEL = table<StatusData['kind']>({ bonus: 'Bonus', penalty: 'Penalty', vein: 'terrain' }, { bonus: 'Bonus', penalty: 'Penalty', vein: 'terreno' });

export function StatusPicker({
  id,
  label,
  statuses,
  onChange,
  ctx,
  inMap = false,
}: {
  id: string;
  label: string;
  statuses: readonly string[];
  onChange: (statuses: readonly string[]) => void;
  ctx: CalcContext;
  /** En la partida, las Divine Veins son de la casilla, no de la unidad, y "solo mapa" sobra: ahí todo actúa. */
  inMap?: boolean;
}) {
  const tagOf = (s: StatusData) => (inMap && s.combat === 'none' ? undefined : COMBAT_TAG[s.combat] || undefined);
  const options = useMemo<SearchOption[]>(
    () =>
      [...ctx.game.statuses]
        .filter((s) => !statuses.includes(s.id) && !(inMap && s.kind === 'vein'))
        .sort((a, b) => a.name.localeCompare(b.name, 'en'))
        .map((s) => ({
          value: s.id,
          label: `${s.name} (${STATUS_KIND_LABEL[s.kind]})`,
          tag: tagOf(s),
        })),
    [ctx, statuses, inMap],
  );
  return (
    <>
      <label class="field wide" for={id}>
        <span>{label}</span>
        <SearchSelect
          id={id}
          options={options}
          value={null}
          placeholder={t('Add a status (Guard, Panic, Null Follow-Up…)', 'Añadir estado (Guard, Panic, Null Follow-Up…)')}
          onChange={(v) => v && onChange([...statuses, v])}
        />
      </label>
      <Chips
        ids={statuses}
        onRemove={(v) => onChange(statuses.filter((x) => x !== v))}
        info={(v) => {
          const s = ctx.game.statusesById.get(v);
          return {
            name: s?.name ?? v,
            title: s && statusText(s),
            note: s && tagOf(s),
            kind: s?.kind ?? 'bonus',
          };
        }}
      />
    </>
  );
}

function Chips({
  ids,
  onRemove,
  info,
}: {
  ids: readonly string[];
  onRemove: (id: string) => void;
  info: (id: string) => { name: string; title?: string | undefined; note?: string | undefined; kind: StatusData['kind'] };
}) {
  if (ids.length === 0) return null;
  return (
    <ul class="status-list">
      {ids.map((id) => {
        const { name, title, note, kind } = info(id);
        return (
          <li key={id} class={kind}>
            <span title={title}>
              {name}
              {note && <small class="muted"> · {note}</small>}
            </span>
            <button type="button" class="secondary icon" aria-label={t(`Remove ${name}`, `Quitar ${name}`)} onClick={() => onRemove(id)}>
              ×
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Copia sin un campo, o con su valor nuevo. */
function withField<K extends keyof NearbyState>(u: NearbyState, key: K, value: NearbyState[K] | null | undefined): NearbyState {
  const { [key]: _old, ...rest } = u;
  const empty =
    value === null || value === undefined || value === false || (typeof value === 'object' && Object.keys(value).length === 0);
  return (empty ? rest : { ...rest, [key]: value }) as NearbyState;
}

/** Separación [vertical, horizontal] de una unidad a esa distancia. */
const splitDistance = (distance: number, vertical: number): readonly [number, number] => {
  const v = Math.min(distance, vertical);
  return [v, distance - v];
};

interface NearbyProps {
  readonly id: string;
  readonly label: string;
  readonly allies?: boolean;
  readonly units: readonly NearbyState[];
  readonly onChange: (units: NearbyState[]) => void;
  readonly ctx: CalcContext;
}

function NearbyList({ id, label, allies = false, units, onChange, ctx }: NearbyProps) {
  return (
    <div class="row">
      <span class="row-label">{label}</span>
      {units.map((u, i) => (
        <NearbyRow
          key={i}
          id={`${id}-${i}`}
          name={`${allies ? t('Ally', 'Aliado') : t('Foe', 'Rival')} ${i + 1}`}
          allies={allies}
          unit={u}
          onChange={(next) => onChange(units.map((x, j) => (j === i ? next : x)))}
          onRemove={() => onChange(units.filter((_, j) => j !== i))}
          ctx={ctx}
        />
      ))}
      <button type="button" class="secondary" id={id} onClick={() => onChange([...units, { distance: 1 }])}>
        {t('+ Add', '+ Añadir')}
      </button>
    </div>
  );
}

/** Relación del aliado con la unidad. */
const ALLY_MARKS = [
  { key: 'partner', label: { en: 'It is its support partner', es: 'Es su pareja de apoyo' }, title: { en: 'Ally Support with the unit', es: 'Ally Support con la unidad' } },
  {
    key: 'target',
    label: { en: 'It is the target ally', es: 'Es el aliado objetivo' },
    title: { en: 'With no support partner on the team, the ally the skill picks for having the highest Atk, Spd, Def or Res (Taciturn Axe…)', es: 'Sin pareja de apoyo en el equipo, el aliado que elige la skill por tener más Atk, Spd, Def o Res (Taciturn Axe…)' },
  },
  { key: 'engaged', label: { en: 'Has a ring', es: 'Lleva un anillo' }, title: { en: 'An ally with Engage', es: 'Un aliado con Engage' } },
  { key: 'mythic', label: { en: 'It is a Mythic Hero', es: 'Es un héroe Mythic' }, title: { en: 'For Wings of Light, which counts the Mythic Heroes on the team', es: 'Para Wings of Light, que cuenta los Mythic del equipo' } },
  {
    key: 'marked',
    label: { en: 'Meets what the skill asks for', es: 'Cumple lo que pide la skill' },
    title: { en: 'For what the other details cannot tell: it can use Sing or Dance, it is effective against dragons… (Tome of Favors)', es: 'Para lo que no se puede saber por los demás datos: puede llevar Sing o Dance, es efectivo contra dragones… (Tome of Favors)' },
  },
] as const;

/** Stats que da el ramo (o el héroe Entwined) de una pareja de apoyo. */
export const BOUQUETS: readonly { stats: readonly CombatStatKey[]; label: string }[] = [
  { stats: ['atk', 'spd'], label: 'Atk/Spd' },
  { stats: ['atk', 'def'], label: 'Atk/Def' },
  { stats: ['spd', 'def'], label: 'Spd/Def' },
  { stats: ['spd', 'res'], label: 'Spd/Res' },
  { stats: ['def', 'res'], label: 'Def/Res' },
];

/** Rango de Ally Support con la pareja y su ramo: dan stats en combate. */
function AllySupportFields({ unit: u, onChange }: { unit: NearbyState; onChange: (u: NearbyState) => void }) {
  const bouquet = (u.bouquet ?? []).join('/');
  return (
    <>
      <label class="field" title={t('Grants stats in combat if the partner is within 2 spaces (with S+, at any distance)', 'Da stats en combate si la pareja está a 2 casillas o menos (con S+, a cualquier distancia)')}>
        <span>{t('Ally Support rank', 'Rango de Ally Support')}</span>
        <select
          value={u.allySupport ?? ''}
          onChange={(e) => {
            const rank = ALLY_SUPPORT_RANKS.find((r) => r === (e.target as HTMLSelectElement).value);
            const next = withField(u, 'allySupport', rank);
            onChange(rank ? next : withField(next, 'bouquet', null));
          }}
        >
          <option value="">—</option>
          {ALLY_SUPPORT_RANKS.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </label>
      {u.allySupport && (
        <label class="field" title={t('An Entwined Hero in the pair, or the bouquet it leaves, adds another +2 to two stats (within 2 spaces; with S+, at any distance)', 'Un héroe Entwined en la pareja, o el ramo que deja, suma otros +2 en dos stats (a 2 casillas o menos; con S+, a cualquier distancia)')}>
          <span>{t('Bouquet or Entwined', 'Ramo o Entwined')}</span>
          <select
            value={bouquet}
            onChange={(e) => {
              const picked = BOUQUETS.find((b) => b.stats.join('/') === (e.target as HTMLSelectElement).value);
              onChange(withField(u, 'bouquet', picked?.stats));
            }}
          >
            <option value="">—</option>
            {BOUQUETS.map((b) => (
              <option key={b.label} value={b.stats.join('/')}>
                {b.label} +2
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}

function NearbyRow({
  id,
  name,
  allies,
  unit: u,
  onChange,
  onRemove,
  ctx,
}: {
  id: string;
  name: string;
  allies: boolean;
  unit: NearbyState;
  onChange: (u: NearbyState) => void;
  onRemove: () => void;
  ctx: CalcContext;
}) {
  const set = <K extends keyof NearbyState>(key: K, value: NearbyState[K] | null | undefined) => onChange(withField(u, key, value));
  const skills = u.skills ?? [];
  const skillOptions = useMemo<SearchOption[]>(
    () =>
      allies
        ? ctx.game.skills
            .filter((s) => reachesOthers(s) && !skills.includes(s.id))
            .sort((a, b) => a.name.localeCompare(b.name, 'en'))
            .map((s) => ({ value: s.id, label: s.name, ...(s.slot === 'captain' ? { tag: 'Captain Skill' } : s.slot === 'assist' ? { tag: t('assist', 'asistencia') } : {}) }))
        : [],
    [ctx, allies, u.skills],
  );
  const extra = Object.keys(u).filter((k) => k !== 'distance' && k !== 'moveType').length;
  return (
    <div class="nearby">
      <div class="nearby-main">
        <strong>{name}</strong>
        <select
          aria-label={t(`${name}: distance`, `${name}: distancia`)}
          value={u.distance}
          onChange={(e) => {
            const distance = Number((e.target as HTMLSelectElement).value);
            onChange(withField({ ...u, distance }, 'position', u.position && splitDistance(distance, u.position[0])));
          }}
        >
          {Array.from({ length: MAX_NEARBY_DISTANCE }, (_, d) => (
            <option key={d} value={d + 1}>
              {t(`${d + 1} away`, `a ${d + 1}`)}
            </option>
          ))}
        </select>
        <select
          aria-label={t(`${name}: movement`, `${name}: movimiento`)}
          value={u.moveType ?? ''}
          onChange={(e) => set('moveType', ((e.target as HTMLSelectElement).value || null) as MoveType | null)}
        >
          <option value="">{t('Movement: —', 'Movimiento: —')}</option>
          {MOVE_TYPES.map((m) => (
            <option key={m} value={m}>
              {MOVE_LABEL[m]}
            </option>
          ))}
        </select>
        <button type="button" class="secondary icon" aria-label={t(`Remove ${name}`, `Quitar ${name}`)} onClick={onRemove}>
          ×
        </button>
      </div>
      <details class="more">
        <summary>{allies ? t('Skills, statuses and more details', 'Skills, estados y más datos') : t('Statuses and more details', 'Estados y más datos')}{extra > 0 ? ` (${extra})` : ''}</summary>
        {allies && (
          <>
            <label class="field wide" for={`${id}-skill`}>
              <span>{t('Its skills that help others', 'Skills suyas que ayudan a otros')}</span>
              <SearchSelect
                id={`${id}-skill`}
                options={skillOptions}
                value={null}
                placeholder={t('Add a skill (Dual Support 4, Captain Skills…)', 'Añadir skill (Dual Support 4, Captain Skills…)')}
                onChange={(v) => v && set('skills', [...skills, v])}
              />
            </label>
            <Chips
              ids={skills}
              onRemove={(v) => set('skills', skills.filter((x) => x !== v))}
              info={(v) => ({ name: ctx.game.skillsById.get(v)?.name ?? v, title: skillText(ctx, v)?.text, kind: 'bonus' })}
            />
          </>
        )}
        <StatusPicker id={`${id}-status`} label={t('Its statuses', 'Sus estados')} statuses={u.statuses ?? []} onChange={(v) => set('statuses', v)} ctx={ctx} />
        <div class="row">
          <label class="field">
            <span>{t('Weapon', 'Arma')}</span>
            <select value={u.weaponType ?? ''} onChange={(e) => set('weaponType', ((e.target as HTMLSelectElement).value || null) as WeaponTypeId | null)}>
              <option value="">—</option>
              {WEAPON_TYPES.map((w) => (
                <option key={w.id} value={w.id}>
                  {weaponName(w.family)} ({colorName(w.color)})
                </option>
              ))}
            </select>
          </label>
          <RowsColumns label={t('Rows or columns', 'Filas o columnas')} value={u.rowsColumns} onChange={(v) => set('rowsColumns', v)} />
          <NumberField
            id={`${id}-vertical`}
            label={t('Vertical spaces', 'Casillas en vertical')}
            title={t('Of those spaces of distance, how many are up or down (the rest are to the sides). Only for skills that ask for “5 rows and 5 columns” or similar.', 'De esas casillas de distancia, cuántas son hacia arriba o abajo (el resto, a los lados). Solo para las skills que piden «5 filas y 5 columnas» o parecido.')}
            value={u.position?.[0] ?? null}
            min={0}
            max={u.distance}
            placeholder="—"
            onChange={(v) => set('position', v === null ? null : splitDistance(u.distance, v))}
          />
          <NumberField id={`${id}-hp`} label="HP (%)" value={u.hpPercent ?? null} min={1} max={100} placeholder="100" onChange={(v) => set('hpPercent', v)} />
          <label class="check">
            <input type="checkbox" checked={u.acted ?? false} onChange={(e) => set('acted', (e.target as HTMLInputElement).checked)} />
            {t('Already acted', 'Ya actuó')}
          </label>
          {allies && (
            <NumberField
              id={`${id}-hp-now`}
              label={t('Current HP', 'HP actuales')}
              title={t('Only for skills that use the number of HP an ally has (Ymir, Everliving…)', 'Solo para las skills que usan el número de HP de un aliado (Ymir, Everliving…)')}
              value={u.hp ?? null}
              min={1}
              max={99}
              placeholder="—"
              onChange={(v) => set('hp', v)}
            />
          )}
          {allies && ALLY_MARKS.map(({ key, label, title }) => (
            <label class="check" title={pick(title)} key={key}>
              <input type="checkbox" checked={u[key] ?? false} onChange={(e) => set(key, (e.target as HTMLInputElement).checked)} />
              {pick(label)}
            </label>
          ))}
          {allies && u.partner && <AllySupportFields unit={u} onChange={onChange} />}
          {allies && (
            <label class="field" title={t('Only for skills that count the different titles of origin among allies. If there are two, separate them with commas.', 'Solo para las skills que cuentan los juegos de origen distintos entre los aliados. Si son dos, sepáralos con comas.')}>
              <span>{t('Title of origin', 'Juego de origen')}</span>
              <input
                type="text"
                value={(u.titles ?? []).join(', ')}
                placeholder="—"
                onChange={(e) =>
                  set('titles', (e.target as HTMLInputElement).value.split(',').map((t) => t.trim()).filter((t) => t !== ''))
                }
              />
            </label>
          )}
        </div>
        <StatRow id={`${id}-bonus`} label={t('Its bonuses', 'Sus bonus')} values={u.bonuses ?? {}} onChange={(v: StatValues) => set('bonuses', v)} />
        <StatRow id={`${id}-penalty`} label={t('Its penalties', 'Sus penalizaciones')} values={u.penalties ?? {}} onChange={(v: StatValues) => set('penalties', v)} />
        {allies && (
          <>
            <StatRow id={`${id}-talent`} label={t('Its Great Talent (Instruct)', 'Su Great Talent (Instruct)')} values={u.greatTalent ?? {}} onChange={(v: StatValues) => set('greatTalent', v)} />
            <StatRow
              id={`${id}-stats`}
              label={t('Its stats, if a skill looks at them', 'Sus stats, si alguna skill los mira')}
              values={u.stats ?? {}}
              onChange={(v: StatValues) => set('stats', v)}
              placeholder="—"
            />
            <div class="row">
              <span class="row-label">{t('Relative to the foe in this combat (skills that affect foes)', 'Respecto al rival de este combate (skills que afectan a los rivales)')}</span>
              <NumberField id={`${id}-foe`} label={t('Distance', 'Distancia')} value={u.foeDistance ?? null} min={1} max={20} placeholder="—" onChange={(v) => set('foeDistance', v)} />
              <RowsColumns label={t('Rows or columns', 'Filas o columnas')} value={u.foeRowsColumns} onChange={(v) => set('foeRowsColumns', v)} />
            </div>
          </>
        )}
      </details>
    </div>
  );
}

/** El menor número de filas o columnas centradas en la unidad que lo incluye. */
function RowsColumns({ label, value, onChange }: { label: string; value: number | undefined; onChange: (v: number | null) => void }) {
  return (
    <label class="field" title={t('The fewest rows or columns centered on the unit that contain it. Automatic: worked out from the distance when there is no doubt.', 'Las menos filas o columnas centradas en la unidad en las que está. Automático: se deduce de la distancia cuando no hay duda.')}>
      <span>{label}</span>
      <select value={value ?? ''} onChange={(e) => onChange(Number((e.target as HTMLSelectElement).value) || null)}>
        <option value="">{t('Automatic', 'Automático')}</option>
        <option value={1}>{t('The same one', 'La misma')}</option>
        <option value={3}>3</option>
        <option value={5}>5</option>
        <option value={7}>{t('7 or more', '7 o más')}</option>
      </select>
    </label>
  );
}
