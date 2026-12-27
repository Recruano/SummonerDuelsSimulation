import { useEffect, useMemo, useState } from 'preact/hooks';
import { loadGameData } from '../data';
import { loadCatalog } from '../data/catalog';
import { loadAllSkills } from '../data/effects';
import { Calculator, type SentHero } from './calculator/Calculator';
import type { CalcContext } from './calculator/model';
import { withSquadAceNames } from './calculator/squadAce';
import { Disclaimer } from './components/Disclaimer';
import { LanguageSwitch } from './components/LanguageSwitch';
import { loadTexts } from './dataText';
import { errorText } from './engineText';
import { lang, onLangChange, t, table } from './i18n';
import { MapScreen } from './map/MapScreen';
import { codeInHash } from './teams/share';

type Loading = { status: 'loading' } | { status: 'ready'; data: CalcContext } | { status: 'error'; message: string };

/** Lo que va detrás de la almohadilla no se traduce: los enlaces de siempre tienen que seguir abriéndose. */
const SCREENS = ['calculadora', 'mapa'] as const;
type Screen = (typeof SCREENS)[number];
const SCREEN_NAME = table<Screen>({ calculadora: 'Calculator', mapa: 'Summoner Duels Simulation' }, { calculadora: 'Calculadora', mapa: 'Simulación de Summoner Duels' });

/** La pantalla va en la dirección (#mapa): se puede recargar y volver atrás. Un enlace compartido se abre en el mapa. */
function readHash(): { readonly screen: Screen; readonly shared: string | null } {
  const shared = codeInHash(location.hash);
  return { shared, screen: shared !== null ? 'mapa' : (SCREENS.find((id) => `#${id}` === location.hash) ?? 'calculadora') };
}

export function App() {
  const [{ screen, shared }, setPlace] = useState(readHash);
  /** El héroe de un enlace, camino de la calculadora. */
  const [sent, setSent] = useState<SentHero | null>(null);
  const [loading, setLoading] = useState<Loading>({ status: 'loading' });
  const [language, setLanguage] = useState(lang);
  useEffect(() => onLangChange(() => setLanguage(lang())), []);
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  // Los mismos datos en un objeto nuevo: lo que se calculó con ellos (listas, avisos…) se vuelve a escribir en el otro idioma.
  const ctx = useMemo(() => (loading.status === 'ready' ? { ...loading.data } : null), [loading, language]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const game = loadGameData();
        const texts = loadTexts(lang()).catch(() => undefined);
        const { skills, descriptions } = await loadCatalog();
        const catalog = new Map(skills.map((s) => [s.id, s]));
        const data: CalcContext = withSquadAceNames({ game: await loadAllSkills(game, catalog, descriptions), catalog, descriptions });
        await texts;
        if (!cancelled) setLoading({ status: 'ready', data });
      } catch (e) {
        if (!cancelled) setLoading({ status: 'error', message: errorText(e) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const update = () => setPlace(readHash());
    addEventListener('hashchange', update);
    return () => removeEventListener('hashchange', update);
  }, []);

  return (
    <div class="layout">
      <header class="header">
        <LanguageSwitch />
        <h1>FEH PvP Simulator</h1>
        <p class="subtitle">{t('Summoner Duels battles and maps, made by fans for practice', 'Combates y mapas de Summoner Duels, hecho por fans para practicar')}</p>
        <nav class="tabs" aria-label={t('Screens', 'Pantallas')}>
          {SCREENS.map((id) => (
            <a key={id} href={`#${id}`} aria-current={screen === id ? 'page' : undefined}>
              {SCREEN_NAME[id]}
            </a>
          ))}
        </nav>
      </header>

      <main class="main">
        {loading.status === 'loading' && <p class="muted">{t('Loading units and skills…', 'Cargando unidades y skills…')}</p>}
        {loading.status === 'error' && (
          <p class="error" role="alert">
            {t(`The data could not be loaded: ${loading.message}`, `No se pudieron cargar los datos: ${loading.message}`)}
          </p>
        )}
        {ctx &&
          (screen === 'mapa' ? (
            <MapScreen
              ctx={ctx}
              shared={shared}
              onCalculator={(role, hero) => {
                setSent({ role, hero });
                // Sin dejar el enlace en el historial: volver atrás no lo abre otra vez.
                location.replace('#calculadora');
                scrollTo(0, 0);
              }}
            />
          ) : (
            <Calculator ctx={ctx} sent={sent} onTaken={() => setSent(null)} />
          ))}
      </main>

      <Disclaimer />
    </div>
  );
}
