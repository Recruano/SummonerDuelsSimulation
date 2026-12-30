/**
 * Todas las skills del juego, con sus efectos.
 *
 * Hay dos clases de archivos:
 *  - data/skills/: skills completas, hechas y probadas a mano (index.ts).
 *  - data/effects/: solo los efectos de las demás, por id. Lo que ya está en
 *    el catálogo (nombre, stats, armas permitidas…, y la descripción propia) no
 *    se repite: se toma de data/catalog/ al cargarlas. Si un id está en los dos
 *    sitios, es un error.
 *
 * Son archivos grandes: se cargan con import dinámico, como el catálogo.
 */
import type { AllyMark, SaviorData, SkillData, SkillEffectBlock, SkillSlot, SpecialEffect, StatKey } from '../engine/types';
import type { CatalogCategory, CatalogDescriptions, CatalogSkill } from './catalog';
import { passiveFromCatalog, weaponFromCatalog } from './catalogSkills';
import { DataValidationError, type GameData } from './index';
import { allEffectBlocks, referencedStatusIds, validateSkills } from './validate';

/** Lo que guarda data/effects/ de cada skill. Un objeto vacío: solo stats y datos del catálogo. */
export interface SkillEffectsEntry {
  readonly effects?: readonly SkillEffectBlock[];
  readonly refineEffects?: Readonly<Partial<Record<'any' | 'skill1' | 'skill2', readonly SkillEffectBlock[]>>>;
  readonly special?: SpecialEffect;
  readonly savior?: SaviorData;
  readonly refineSavior?: SaviorData & { readonly any?: true };
  readonly targetAlly?: StatKey;
  readonly marks?: AllyMark;
  readonly mapPart?: string;
  readonly otherModes?: string;
  readonly pending?: string;
}

export type SkillEffectsFile = Readonly<Record<string, SkillEffectsEntry>>;
export type EffectsCategory = Exclude<CatalogCategory, 'captain'>;

/** Una skill del motor a partir de sus datos del catálogo, su descripción y sus efectos. */
export function skillFromCatalog(c: CatalogSkill, description: string | undefined, entry: SkillEffectsEntry): SkillData {
  const effects = {
    ...(description !== undefined ? { description } : {}),
    effects: entry.effects ?? [],
    ...(entry.savior ? { savior: entry.savior } : {}),
    ...(entry.targetAlly ? { targetAlly: entry.targetAlly } : {}),
    ...(entry.marks ? { marks: entry.marks } : {}),
    ...(entry.mapPart !== undefined ? { mapPart: entry.mapPart } : {}),
    ...(entry.otherModes !== undefined ? { otherModes: entry.otherModes } : {}),
    ...(entry.pending !== undefined ? { pending: entry.pending } : {}),
  };
  if (c.category === 'weapon') {
    return {
      ...weaponFromCatalog(c, null).skill,
      ...effects,
      ...(entry.refineEffects ? { refineEffects: entry.refineEffects } : {}),
      ...(entry.refineSavior ? { refineSavior: entry.refineSavior } : {}),
    };
  }
  if (c.category === 'assist' || c.category === 'special') {
    const base = {
      id: c.id,
      name: c.name,
      wikiPage: c.wikiPage,
      exclusive: c.exclusive,
      ...(c.canUseWeapon ? { canUseWeapon: c.canUseWeapon } : {}),
      ...(c.canUseMove ? { canUseMove: c.canUseMove } : {}),
      ...(c.statModifiers ? { statModifiers: c.statModifiers } : {}),
      ...effects,
    };
    if (c.category === 'assist') return { ...base, slot: 'assist', assistKind: c.assistKind ?? 'other' };
    // Sin fórmula (falta escribirla), el validador lo rechaza.
    return { ...base, slot: 'special', cooldown: c.cooldown ?? 0, special: entry.special as SpecialEffect };
  }
  return { ...passiveFromCatalog(c), ...effects, ...(c.sacredSeal ? { sacredSeal: true } : {}) };
}

const CATEGORIES: readonly EffectsCategory[] = ['weapon', 'assist', 'special', 'a', 'b', 'c', 'seal', 'x'];

async function loadFiles(): Promise<Readonly<Record<EffectsCategory, SkillEffectsFile>>> {
  const [weapon, assist, special, a, b, c, seal, x] = await Promise.all([
    import('../../data/effects/weapons.json'),
    import('../../data/effects/assists.json'),
    import('../../data/effects/specials.json'),
    import('../../data/effects/a.json'),
    import('../../data/effects/b.json'),
    import('../../data/effects/c.json'),
    import('../../data/effects/seals.json'),
    import('../../data/effects/x.json'),
  ]);
  const files = { weapon, assist, special, a, b, c, seal, x };
  return Object.fromEntries(Object.entries(files).map(([k, m]) => [k, m.default as unknown])) as Record<EffectsCategory, SkillEffectsFile>;
}

/** Une los efectos con el catálogo y devuelve las skills y los problemas encontrados. */
export function composeSkills(
  files: Readonly<Partial<Record<EffectsCategory, SkillEffectsFile>>>,
  catalog: ReadonlyMap<string, CatalogSkill>,
  descriptions: CatalogDescriptions,
  game: Pick<GameData, 'skillsById' | 'statusesById'>,
): { skills: SkillData[]; problems: string[] } {
  const skills: SkillData[] = [];
  const problems: string[] = [];
  for (const category of CATEGORIES) {
    const list: SkillData[] = [];
    for (const [id, entry] of Object.entries(files[category] ?? {})) {
      const c = catalog.get(id);
      if (c?.category !== category) problems.push(`effects: "${id}" no es una skill del catálogo de la categoría "${category}"`);
      else if (game.skillsById.has(id)) problems.push(`effects: "${id}" ya está en data/skills/`);
      else list.push(skillFromCatalog(c, descriptions.get(id), entry));
    }
    const result = validateSkills(list, [category as SkillSlot]);
    problems.push(
      ...result.errors.map((e) => {
        const i = /^\[(\d+)\]/.exec(e)?.[1];
        return i === undefined ? e : `effects: ${list[Number(i)]?.id}${e.slice(i.length + 2)}`;
      }),
    );
    for (const s of result.value) {
      for (const status of referencedStatusIds(allEffectBlocks(s))) {
        if (!game.statusesById.has(status)) problems.push(`effects: ${s.id}: nombra un estado que no existe "${status}"`);
      }
    }
    skills.push(...result.value);
  }
  return { skills, problems };
}

/** Los datos del juego con todas las skills del catálogo. */
export async function loadAllSkills(
  game: GameData,
  catalog: ReadonlyMap<string, CatalogSkill>,
  descriptions: CatalogDescriptions,
): Promise<GameData> {
  const { skills, problems } = composeSkills(await loadFiles(), catalog, descriptions, game);
  if (problems.length > 0) throw new DataValidationError(problems);
  const all = [...game.skills, ...skills];
  return { ...game, skills: all, skillsById: new Map(all.map((s) => [s.id, s])) };
}
