/**
 * Descripciones de los datos (skills, estados y botones) en el idioma de la página. Los
 * datos las llevan en español, y de ese texto depende también si un refinado cambia el
 * efecto de su arma (catalogSkills.ts); las inglesas están aparte, en data/en/, y solo
 * sirven para leerlas.
 */
import type { CatalogDescriptions } from '../data/catalog';
import { descriptionKey } from '../data/catalogSkills';
import { loadEnglishTexts, type EnglishTexts } from '../data/english';
import type { StatusData } from '../engine';
import { lang, t, type Lang } from './i18n';

let english: EnglishTexts | null = null;

/** Descarga lo que haga falta para leer la página en ese idioma. */
export async function loadTexts(language: Lang): Promise<void> {
  if (language === 'en') english ??= await loadEnglishTexts();
}

export const textsReady = (language: Lang): boolean => language === 'es' || english !== null;

/** Un texto y el idioma en el que está: sin traducir, se queda en español. */
export interface DataText {
  readonly text: string;
  readonly lang: Lang;
}

function inEnglish(group: keyof EnglishTexts, key: string, spanish: string | undefined): DataText | undefined {
  const found = lang() === 'en' ? english?.[group][key] : undefined;
  if (found !== undefined) return { text: found, lang: 'en' };
  return spanish === undefined ? undefined : { text: spanish, lang: 'es' };
}

interface Skills {
  readonly descriptions: CatalogDescriptions;
  readonly game: { readonly skillsById: ReadonlyMap<string, { readonly description?: string }> };
}

/** Lo que hace una skill. Un refinado sin descripción propia tiene la de su arma. */
export function skillText({ descriptions, game }: Skills, id: string, refinePath: string | null = null): DataText | undefined {
  const refined = descriptionKey(id, refinePath);
  const key = descriptions.has(refined) ? refined : id;
  return inEnglish('skills', key, descriptions.get(key) ?? game.skillsById.get(id)?.description);
}

export const statusText = (status: Pick<StatusData, 'id' | 'description'>): string => inEnglish('statuses', status.id, status.description)!.text;

/** Lo que hace el botón Duo o Harmonized de esa unidad. */
export const buttonText = (unitId: string, description: string): string => inEnglish('buttons', unitId, description)!.text;

/** Lo que hace una skill en los demás modos del juego. */
export const otherModesText = (skill: { readonly id: string; readonly otherModes?: string }): string =>
  inEnglish('otherModes', skill.id.split('#')[0]!, skill.otherModes)?.text ?? '';

/** Los Styles llevan su nombre del juego, salvo los que solo cambian el alcance ("Alcance 2"). */
export const styleName = (name: string): string => t(name.replace(/^Alcance (?=\d+$)/, 'Range '), name);
