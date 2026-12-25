import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseSync } from 'vite';
import { loadGameData } from '../../src/data';
import { loadCatalog } from '../../src/data/catalog';
import { loadAllSkills } from '../../src/data/effects';
import { loadEnglishTexts } from '../../src/data/english';
import { buttonText, loadTexts, otherModesText, skillText, statusText, styleName } from '../../src/ui/dataText';
import { engineMessageInEnglish, engineText } from '../../src/ui/engineText';
import { count, lang, listed, onLangChange, percent, pick, setLang, t, table } from '../../src/ui/i18n';

afterAll(() => setLang('es'));

describe('Idioma de la página', () => {
  const storage = new Map<string, string>();
  const fresh = async () => {
    vi.resetModules();
    return import('../../src/ui/i18n');
  };
  beforeEach(() => {
    storage.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => void storage.set(k, v) });
  });
  afterAll(() => void vi.unstubAllGlobals());

  it('sin nada elegido, se abre en inglés', async () => {
    expect((await fresh()).lang()).toBe('en');
  });

  it('recuerda el idioma elegido', async () => {
    (await fresh()).setLang('es');
    expect((await fresh()).lang()).toBe('es');
  });

  it('si lo guardado no es un idioma, inglés', async () => {
    for (const raw of ['"fr"', 'es', '{', 'null']) {
      storage.set('feh-pvp-sim:idioma', raw);
      expect((await fresh()).lang(), raw).toBe('en');
    }
  });

  it('avisa de cada cambio, y solo si cambia', () => {
    setLang('es');
    const seen: string[] = [];
    const stop = onLangChange(() => seen.push(lang()));
    setLang('es');
    setLang('en');
    stop();
    setLang('es');
    expect(seen).toEqual(['en']);
  });

  it('textos, tablas, listas y plurales salen en el idioma del momento', () => {
    const names = table({ a: 'Sword', b: 'Axe' }, { a: 'Espada', b: 'Hacha' });
    const all = () => [t('Yes', 'Sí'), names.a, Object.values(names).join(), pick({ en: 'Map', es: 'Mapa' }), listed(['1', '2', '3']), percent(40)];
    setLang('en');
    expect(all()).toEqual(['Yes', 'Sword', 'Sword,Axe', 'Map', '1, 2, and 3', '40%']);
    expect([count(1, 'space'), count(2, 'space'), count(0, 'Hero', 'Heroes')]).toEqual(['1 space', '2 spaces', '0 Heroes']);
    setLang('es');
    expect(all()).toEqual(['Sí', 'Espada', 'Espada,Hacha', 'Mapa', '1, 2 y 3', '40 %']);
  });
});

// ── Leer el código ───────────────────────────────────────────────────────

interface Node {
  readonly type: string;
  readonly [key: string]: unknown;
}
const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && typeof (v as Node).type === 'string';
const children = (node: Node): Node[] => Object.values(node).flatMap((v) => (Array.isArray(v) ? v.filter(isNode) : isNode(v) ? [v] : []));

function sources(dir: string): { file: string; program: Node }[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => {
      const { program, errors } = parseSync(f, readFileSync(join(dir, f), 'utf8'));
      if (errors.length > 0) throw new Error(`${f}: ${errors[0]!.message}`);
      return { file: f.replaceAll('\\', '/'), program: program as unknown as Node };
    });
}

/** El texto de una expresión, con todas sus variantes; lo que no se sabe hasta que se calcula es una X. */
function variants(node: Node): string[] {
  if (node.type === 'Literal') return [String(node.value)];
  if (node.type === 'ConditionalExpression') return [node.consequent, node.alternate].flatMap((n) => variants(n as Node));
  if (node.type !== 'TemplateLiteral') return ['X'];
  const quasis = node.quasis as { value: { cooked: string } }[];
  const values = (node.expressions as Node[]).map(variants);
  return quasis.reduce<string[]>((all, q, i) => all.flatMap((s) => (i === 0 ? [''] : values[i - 1]!).map((v) => s + v + q.value.cooked)), ['']);
}

/** Letras y palabras que no hay en un texto en inglés. */
const SPANISH = /[áéíóúüñ¿¡«»]|(?<![\w-])(?:el|la|los|las|un|una|del|al|con|sin|por|para|que|se|su|sus|es|son|está|hay|si|y|o|ni|más|menos|unidad|rival(?! Domains)|rivales|aliados?|casillas?|equipos?|héroes?|turno|guardar|poner|quitar|borrar|ninguno|ninguna|mapa|espada|daño|combate)(?![\w-])/i;

/** En las descripciones, `Y` es una cantidad y `(O)`, el dibujo de una casilla: no son la «y» ni la «o». */
const VARIABLE = /(?<![\w-])Y(?![\w-])|\(O\)/g;

/** Lo que parece español y no se enseña: idiomas, direcciones, claves de guardado y problemas de las parejas. */
const CODE = /^(?:es|#?mapa|feh-pvp-sim:\w+|supports\b.*)$/;

describe('Nada se queda sin traducir', () => {
  it('se reconocen los mensajes del motor, y su traducción no tiene español', () => {
    // En el motor, un texto con espacios es un mensaje: lo demás son identificadores.
    const messages: string[] = [];
    const visit = (node: Node): void => {
      if (node.type.startsWith('TS') && 'typeAnnotation' in node && node.type !== 'TSAsExpression') return;
      if ((node.type === 'Literal' && typeof node.value === 'string') || node.type === 'TemplateLiteral') {
        const found = variants(node).filter((s) => /[a-záéíóúñ]{2,} \S|\S [a-záéíóúñ]{2,}/i.test(s));
        messages.push(...found);
        if (found.length > 0) return;
      }
      children(node).forEach(visit);
    };
    for (const { program } of sources('src/engine')) visit(program);
    expect(messages.length).toBeGreaterThan(80);
    // Dos trozos sueltos: el nombre de la ventaja va en un bucle (la frase entera, en la prueba de abajo).
    const whole = messages.filter((m) => !['ventaja ascendida', 'X no válida: X'].includes(m));
    expect(whole.filter((m) => engineMessageInEnglish(m) === null)).toEqual([]);
    expect(whole.map((m) => engineMessageInEnglish(m)!).filter((m) => SPANISH.test(m) || m.includes('undefined'))).toEqual([]);
  });

  it('un mensaje con otros dentro se traduce entero', () => {
    setLang('en');
    expect(engineText('Build no válida: ventaja no válida: hp; los merges deben ser un entero de 0 a 10 (son 11)')).toBe('Invalid build: invalid asset: hp; merges must be a whole number from 0 to 10 (there are 11)');
    expect(engineText('Ike no puede usar ahora un botón Duo o Harmonized: Ike ya usó su botón')).toBe('Ike cannot use a Duo or Harmonized button now: Ike already used its button');
    expect(['ventaja', 'desventaja', 'ventaja ascendida'].map((k) => engineText(`${k} no válida: x`))).toEqual(['invalid asset: x', 'invalid flaw: x', 'invalid Ascended Asset: x']);
    setLang('es');
    expect(engineText('La partida ya terminó')).toBe('La partida ya terminó');
  });

  it('en la interfaz no hay español suelto, ni en el texto en inglés', () => {
    const loose: string[] = [];
    for (const { file, program } of sources('src/ui')) {
      // Las de engineText.ts son las del motor (prueba de arriba); la de main.tsx no llega a verse.
      if (file === 'engineText.ts' || file === 'main.tsx') continue;
      const visit = (node: Node): void => {
        if (node.type === 'ImportDeclaration' || node.type === 'TSLiteralType') return;
        // t(en, es) y table(en, es): lo segundo es el español. `{ en, es }`: lo mismo.
        if (node.type === 'CallExpression' && ['t', 'table'].includes(String((node.callee as Node).name))) return visit((node.arguments as Node[])[0]!);
        if (node.type === 'Property' && (node.key as Node).name === 'es') return;
        const text = node.type === 'JSXText' || (node.type === 'Literal' && typeof node.value === 'string') ? String(node.value) : node.type === 'TemplateElement' ? (node.value as { cooked: string }).cooked : '';
        // Una llave dentro de un texto normal es un dato que se enseñaría sin calcular.
        const unfilled = node.type !== 'TemplateElement' && /\{\w/.test(text);
        if ((SPANISH.test(text) && !CODE.test(text)) || unfilled) loose.push(`${file}: ${text.trim()}`);
        children(node).forEach(visit);
      };
      visit(program);
    }
    expect(loose).toEqual([]);
  });
});

describe('Textos en inglés de los datos (data/en/)', async () => {
  const { skills, descriptions } = await loadCatalog();
  const game = await loadAllSkills(loadGameData(), new Map(skills.map((s) => [s.id, s])), descriptions);
  const texts = await loadEnglishTexts();
  const spanish = {
    statuses: new Map(game.statuses.map((s) => [s.id, s.description])),
    buttons: new Map([...game.buttonsByUnit.values()].map((b) => [b.unitId, b.description])),
    otherModes: new Map(game.skills.flatMap((s) => (s.otherModes ? [[s.id, s.otherModes] as const] : []))),
  };

  it.each(['statuses', 'buttons', 'otherModes'] as const)('están todos: %s', (group) => {
    expect(Object.keys(texts[group]).sort()).toEqual([...spanish[group].keys()].sort());
  });

  it('están todas las descripciones de skills, y ninguna de más', () => {
    // Las del catálogo y las que lleva la propia skill (Captain Skills, anillos…).
    const expected = new Set([...descriptions.keys(), ...game.skills.filter((s) => s.description).map((s) => s.id)]);
    expect([...expected].filter((k) => !(k in texts.skills))).toEqual([]);
    expect(Object.keys(texts.skills).filter((k) => !expected.has(k))).toEqual([]);
  });

  it('los números de cada descripción son los mismos que en español', () => {
    const numbers = (text: string) => new Set(text.replace(/(\d),(\d)/g, '$1.$2').match(/\d+(?:\.\d+)?/g) ?? []);
    const spanishText = (k: string) => descriptions.get(k) ?? game.skillsById.get(k)?.description ?? '';
    const wrong = Object.entries(texts.skills).filter(([k, en]) => {
      const [a, b] = [numbers(spanishText(k)), numbers(en)];
      return [...a].some((n) => !b.has(n)) || [...b].some((n) => !a.has(n));
    });
    expect(wrong.map(([k]) => k)).toEqual([]);
  });

  it('ninguno está vacío ni tiene español', () => {
    const wrong = Object.values(texts).flatMap((group: Readonly<Record<string, string>>) => Object.entries(group).filter(([, text]) => text.trim() === '' || SPANISH.test(text.replace(VARIABLE, ''))));
    expect(wrong).toEqual([]);
  });

  it('los nombres de los Styles no tienen español', () => {
    const names = new Set<string>();
    const visit = (v: unknown): void => {
      if (typeof v !== 'object' || v === null) return;
      const { type, name } = v as { type?: unknown; name?: unknown };
      if (type === 'style' && typeof name === 'string') names.add(name);
      Object.values(v).forEach(visit);
    };
    visit([game.skills, game.statuses, [...game.buttonsByUnit.values()]]);
    expect(names).toContain('Alcance 2');
    setLang('en');
    expect([...names].map(styleName).filter((name) => SPANISH.test(name) || name.includes('Alcance'))).toEqual([]);
    expect(styleName('Alcance 2')).toBe('Range 2');
    setLang('es');
    expect(styleName('Alcance 2')).toBe('Alcance 2');
  });

  it('se leen en el idioma de la página, y en español si falta la traducción', async () => {
    await loadTexts('en');
    const ctx = { descriptions, game };
    const canto = { id: 'canto-1', description: 'español' };
    setLang('en');
    expect(statusText(canto)).toBe(texts.statuses['canto-1']);
    expect(statusText({ id: 'nueva', description: 'español' })).toBe('español');
    expect(buttonText('mia-harmonic-blades', 'español')).toBe(texts.buttons['mia-harmonic-blades']);
    expect(otherModesText({ id: 'full-disarm', otherModes: 'español' })).toBe(texts.otherModes['full-disarm']);
    expect(skillText({ descriptions: new Map([['nueva', 'español']]), game }, 'nueva')).toEqual({ text: 'español', lang: 'es' });
    setLang('es');
    expect(statusText(canto)).toBe('español');
    expect(skillText(ctx, 'fury-3')?.lang).toBe('es');
  });
});
