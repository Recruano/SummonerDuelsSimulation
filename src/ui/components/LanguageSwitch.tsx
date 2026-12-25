/** Botones para leer la página en inglés o en español. */
import { useState } from 'preact/hooks';
import { loadTexts } from '../dataText';
import { LANGS, lang, setLang, t, type Lang } from '../i18n';

/** Cada idioma se llama igual en los dos: quien lo busca lo lee en el suyo. */
const LANG_NAME: Readonly<Record<Lang, string>> = { en: 'English', es: 'Español' };

export function LanguageSwitch() {
  const [loading, setLoading] = useState(false);
  const change = async (next: Lang) => {
    setLoading(true);
    // Si no se pueden descargar, la página cambia igual y las descripciones se quedan en español.
    await loadTexts(next).catch(() => undefined);
    setLoading(false);
    setLang(next);
  };
  return (
    <div class="languages" role="group" aria-label={t('Language', 'Idioma')}>
      {LANGS.map((l) => (
        <button key={l} type="button" class="secondary" lang={l} aria-pressed={l === lang()} disabled={loading} onClick={() => change(l)}>
          {LANG_NAME[l]}
        </button>
      ))}
    </div>
  );
}
