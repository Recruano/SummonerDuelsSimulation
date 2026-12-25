/** Aviso legal: debe verse en todas las páginas. */
import { t } from '../i18n';

export function Disclaimer() {
  return (
    <footer class="disclaimer" role="contentinfo">
      <p>
        {t(<>Non-commercial fan project. <strong>It is not affiliated with, sponsored by or endorsed by Nintendo or Intelligent Systems.</strong> <em>Fire Emblem</em> and <em>Fire Emblem Heroes</em> are trademarks of their respective owners. This site does not include any official art, sprites, music or logos.</>, <>Proyecto de fan sin fines comerciales. <strong>No está afiliado, patrocinado ni
        respaldado por Nintendo ni por Intelligent Systems.</strong> <em>Fire Emblem</em> y{' '}
        <em>Fire Emblem Heroes</em> son marcas de sus respectivos dueños. Este sitio no
        incluye arte, sprites, música ni logos oficiales.</>)}
      </p>
      <p>
        <a href="https://github.com/Recruano/SummonerDuelsSimulation" target="_blank" rel="noopener">
          {t('Source code on GitHub', 'Código en GitHub')}
        </a>
      </p>
    </footer>
  );
}
