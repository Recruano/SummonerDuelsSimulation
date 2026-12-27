/** Al final de la calculadora: abrir el héroe que te mandan y la copia de seguridad de "Mis héroes". */
import { useState } from 'preact/hooks';
import { loadMaps } from '../../data/maps';
import type { CalcContext, CalcRole } from '../calculator/model';
import { READ_ERROR } from './SharedScreen';
import { SharedHero, SideButtons } from './SharedHero';
import { TransferTools } from './TransferTools';
import type { NamedHero } from './savedHeroes';
import { codeInText, hashOf, readCode } from './share';
import type { SavedHeroes } from './useShelf';
import { t, table } from '../i18n';

const NOT_A_HERO = table(
  { team: 'That is a team, not a Hero.', duel: 'That is a duel, not a Hero.' },
  { team: 'Eso es un equipo, no un héroe.', duel: 'Eso es un duelo, no un héroe.' },
);

interface Props {
  readonly ctx: CalcContext;
  readonly library: SavedHeroes;
  readonly onPut: (role: CalcRole, hero: NamedHero) => void;
}

export function HeroTransfer({ ctx, library, onPut }: Props) {
  const [hero, setHero] = useState<NamedHero | null>(null);
  const open = async (text: string) => {
    setHero(null);
    const code = codeInText(text);
    const read = await readCode(code, ctx, loadMaps());
    if (!read.ok) return READ_ERROR[read.error];
    if (read.value.kind !== 'hero') {
      return (
        <>
          {NOT_A_HERO[read.value.kind]} <a href={hashOf(code)}>{t('Open it in “Summoner Duels Simulation”', 'Abrirlo en «Simulación de Summoner Duels»')}</a>
        </>
      );
    }
    setHero(read.value.hero);
    return null;
  };
  return (
    <TransferTools ctx={ctx} teams={null} heroes={library} onOpen={open}>
      {hero && (
        <div class="shared-screen">
          <SharedHero hero={hero} ctx={ctx} library={library}>
            <div class="row">
              <SideButtons
                onPick={(role) => {
                  setHero(null);
                  onPut(role, hero);
                }}
              />
              <button type="button" class="secondary" onClick={() => setHero(null)}>
                {t('Close', 'Cerrar')}
              </button>
            </div>
          </SharedHero>
        </div>
      )}
    </TransferTools>
  );
}
