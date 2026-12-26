import { describe, expect, it } from 'vitest';
import { CATALOG_CATEGORIES, loadCatalog, validateCatalog } from '../../src/data/catalog';
import type { CatalogCategory, CatalogSkill } from '../../src/data/catalog';
import { loadGameData } from '../../src/data';

const { skills, descriptions } = await loadCatalog();
const byId = new Map(skills.map((s) => [s.id, s]));
// Los anillos de Engage no son skills del catálogo (la wiki no los tiene en su tabla).
const implemented = loadGameData().skills.filter((s) => s.slot !== 'emblem');

describe('catálogo de skills (data/catalog/)', () => {
  it('es válido y tiene todas las categorías', () => {
    expect(skills.length).toBeGreaterThan(4000);
    for (const category of CATALOG_CATEGORIES) {
      expect(skills.some((s) => s.category === category), category).toBe(true);
    }
  });

  it('las skills implementadas están en el catálogo con los mismos datos', () => {
    const problems = implemented.flatMap((skill) => {
      const entry = byId.get(skill.id);
      if (!entry) return [`${skill.id}: no está en el catálogo`];
      const p: string[] = [];
      const same = (what: string, ours: unknown, wiki: unknown) => {
        if (JSON.stringify(ours) !== JSON.stringify(wiki)) p.push(`${skill.id}.${what}: ${JSON.stringify(ours)} ≠ wiki ${JSON.stringify(wiki)}`);
      };
      same('name', skill.name, entry.name);
      same('wikiPage', skill.wikiPage, entry.wikiPage);
      same('category', skill.slot, entry.category);
      same('exclusive', skill.exclusive, entry.exclusive);
      same('statModifiers', skill.statModifiers ?? {}, entry.statModifiers ?? {});
      if ('might' in skill) same('might', skill.might, entry.might);
      if ('range' in skill) same('range', skill.range, entry.range);
      if ('cooldown' in skill) same('cooldown', skill.cooldown, entry.cooldown);
      same('specialCooldownChange', skill.specialCooldownChange, entry.specialCooldownChange);
      if ('sacredSeal' in skill || entry.sacredSeal) same('sacredSeal', 'sacredSeal' in skill ? skill.sacredSeal : undefined, entry.sacredSeal);
      same('canUseWeapon', [...(skill.canUseWeapon ?? [])].sort(), [...(entry.canUseWeapon ?? [])].sort());
      same('canUseMove', [...(skill.canUseMove ?? [])].sort(), [...(entry.canUseMove ?? [])].sort());
      return p;
    });
    expect(problems).toEqual([]);
  });

  it('las skills implementadas tienen la misma descripción propia en el catálogo', () => {
    for (const skill of implemented) {
      expect(descriptions.get(skill.id), skill.id).toBe(skill.description);
    }
  });

  it('de todas se sabe con qué armas se pueden usar', () => {
    expect(skills.filter((s) => s.canUseWeapon === null).map((s) => s.id)).toEqual([]);
  });

  it('de cada skill exclusiva se sabe quién la lleva, y puede llevarla', () => {
    expect(skills.filter((s) => s.exclusive !== (s.owners !== undefined)).map((s) => s.id)).toEqual([]);
    const { unitsById } = loadGameData();
    const wrong = skills.flatMap((s) =>
      (s.owners ?? []).flatMap((id) => {
        const unit = unitsById.get(id);
        const can = unit && (s.canUseWeapon?.includes(unit.weaponType) ?? true) && (s.canUseMove?.includes(unit.moveType) ?? true);
        return can ? [] : [`${s.id}: ${id}`];
      }),
    );
    expect(wrong).toEqual([]);
  });

  it('las exclusivas sin dueño son solo las de enemigos y las de Kiran', () => {
    // Si al importar aparece otra, su héroe no está en data/units.json: importar antes las unidades.
    const expected = 'apex-maw bat-fang elivagar glitnir golden-curse scalding-breath valaskjalf veiled-valaskjalf'.split(' ');
    const breidabliks = ['axe', 'azure', 'dire', 'jade', 'lance', 'scarlet', 'sword'].map((kind) => `${kind}-breidablik`);
    expect(skills.filter((s) => s.owners?.length === 0).map((s) => s.id).sort()).toEqual([...expected, ...breidabliks].sort());
  });

  it('quien puede llevar Sing o Dance es lo mismo que dicen las unidades (`dancer`)', () => {
    const owners = new Set(['sing', 'dance'].flatMap((id) => byId.get(id)!.owners!));
    expect([...owners].sort()).toEqual(loadGameData().units.filter((u) => u.dancer).map((u) => u.id).sort());
  });

  it('las armas con refinados los tienen dentro (p. ej. Fólkvangr)', () => {
    const folkvangr = byId.get('folkvangr')!;
    expect(folkvangr.refines?.map((r) => r.path)).toEqual(['atk', 'spd', 'def', 'res', 'skill1']);
  });

  it('ninguna arma repite una opción de refinado', () => {
    const repeated = skills.filter((s) => new Set(s.refines?.map((r) => r.path)).size !== (s.refines?.length ?? 0)).map((s) => s.id);
    expect(repeated).toEqual([]);
  });

  it('todas las skills tienen descripción propia', () => {
    // Un refinado sin descripción propia usa la de su arma (su texto en la
    // wiki es el mismo); las skills, en cambio, deben tenerla todas.
    // Al reimportar el catálogo, las skills nuevas aparecen aquí.
    const missing = skills.filter((s) => !descriptions.has(s.id)).map((s) => s.id);
    expect(missing).toEqual([]);
  });
  it('el cooldown −1 o +1 que dice cada arma, refinada o no, está en sus datos', () => {
    const wrong = skills
      .filter((s) => s.category === 'weapon')
      .flatMap((s) =>
        [null, ...(s.refines ?? []).map((r) => r.path)].flatMap((path) => {
          const text = (path && descriptions.get(`${s.id}#${path}`)) ?? descriptions.get(s.id) ?? '';
          const said = /(?:Cooldown del Special|\(cooldown) ([−+])(\d)/.exec(text);
          const expected = said ? Number(said[2]) * (said[1] === '−' ? -1 : 1) : 0;
          const found = s.refines?.find((r) => r.path === path)?.specialCooldownChange ?? s.specialCooldownChange ?? 0;
          return expected === found ? [] : [`${s.id}#${path}: dice ${expected} y tiene ${found}`];
        }),
      );
    expect(wrong).toEqual([]);
  });

  it('los refinados de efecto tienen descripción propia, distinta de la del arma', () => {
    // En la wiki, el texto de un refinado de efecto (skill1, skill2 y sus
    // variantes con stat) es siempre el del arma, o el de su refinado de Atk,
    // más un efecto nuevo. Si la descripción propia falta o es igual a esas,
    // falta escribir el efecto (pasó con 163 refinados; corregidos el
    // 2026-12-19).
    const bad: string[] = [];
    for (const s of skills) {
      for (const r of s.refines ?? []) {
        if (!r.path.startsWith('skill')) continue;
        const own = descriptions.get(`${s.id}#${r.path}`);
        if (own === undefined || own === descriptions.get(s.id) || own === descriptions.get(`${s.id}#atk`)) {
          bad.push(`${s.id}#${r.path}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('validación del catálogo', () => {
  const valid: CatalogSkill = { id: 'x-skill', name: 'X Skill', wikiPage: 'X Skill', category: 'a', exclusive: false };
  const files = (a: unknown[]): Record<CatalogCategory, unknown> =>
    ({ ...Object.fromEntries(CATALOG_CATEGORIES.map((c) => [c, []])), a }) as Record<CatalogCategory, unknown>;

  it('acepta una skill correcta y su descripción', () => {
    const r = validateCatalog(files([valid]), { a: { 'x-skill': 'Texto propio.' } });
    expect(r.problems).toEqual([]);
    expect(r.descriptions.get('x-skill')).toBe('Texto propio.');
  });

  it.each([
    ['categoría de otro archivo', { category: 'b' }],
    ['tipo de arma inexistente', { canUseWeapon: ['red-lance'] }],
    ['movimiento no válido', { canUseMove: ['swimming'] }],
    ['cooldown fuera de un Special', { cooldown: 3 }],
    ['refinados fuera de un arma', { refines: [] }],
    ['dueños de una skill que no es exclusiva', { owners: ['ike-vanguard-legend'] }],
    ['dueños repetidos', { exclusive: true, owners: ['ike', 'ike'] }],
    ['campo desconocido', { descripcion: 'x' }],
  ])('rechaza: %s', (_desc, patch) => {
    expect(validateCatalog(files([{ ...valid, ...patch }]), {}).problems).not.toEqual([]);
  });

  it('rechaza descripciones de skills que no existen o vacías', () => {
    expect(validateCatalog(files([valid]), { a: { 'otra-skill': 'x' } }).problems).not.toEqual([]);
    expect(validateCatalog(files([valid]), { a: { 'x-skill': ' ' } }).problems).not.toEqual([]);
    expect(validateCatalog(files([valid, valid]), {}).problems).not.toEqual([]);
  });
});
