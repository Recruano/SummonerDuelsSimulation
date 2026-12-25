/**
 * Textos en inglés de los datos (data/en/): los mismos que llevan en español el catálogo,
 * los estados y los botones, con las mismas claves. Solo se descargan al leer la página en
 * inglés; al motor no le hacen falta.
 */
type Texts = Readonly<Record<string, string>>;

export interface EnglishTexts {
  /** Por id de skill, o `id#ruta` para un refinado, como en data/catalog/descriptions/. */
  readonly skills: Texts;
  readonly statuses: Texts;
  /** Por id de la unidad que lleva el botón. */
  readonly buttons: Texts;
  /** Lo que hace una skill en otros modos (`otherModes`), por id de skill. */
  readonly otherModes: Texts;
}

export async function loadEnglishTexts(): Promise<EnglishTexts> {
  const [skills, statuses, buttons, otherModes] = await Promise.all([
    import('../../data/en/skills.json'),
    import('../../data/en/statuses.json'),
    import('../../data/en/buttons.json'),
    import('../../data/en/other-modes.json'),
  ]);
  return { skills: skills.default, statuses: statuses.default, buttons: buttons.default, otherModes: otherModes.default };
}
