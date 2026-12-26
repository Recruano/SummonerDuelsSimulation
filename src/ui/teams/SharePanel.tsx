/** El enlace y el código de un equipo, de un héroe o de un duelo, con sus botones de copiar. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { copyText } from '../browser';
import { hashOf, writeCode, type Share } from './share';
import { t, table } from '../i18n';

const WHAT = table<Share['kind']>({
  team: 'It carries the whole team',
  hero: 'It carries the Hero with its full build',
  duel: 'It carries both teams, the map, the season and the rules',
}, {
  team: 'Lleva el equipo entero',
  hero: 'Lleva el héroe con toda su build',
  duel: 'Lleva los dos equipos, el mapa, la temporada y las reglas',
});

const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

export function SharePanel({ id, share }: { readonly id: string; readonly share: Share }) {
  // El código se prepara antes de pulsar «Copiar»: algunos navegadores solo dejan copiar en el momento del clic.
  const [code, setCode] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const content = JSON.stringify(share);
  useEffect(() => {
    let current = true;
    setCode(null);
    setFailed(false);
    writeCode(share).then(
      (next) => current && setCode(next),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [content]);

  if (failed) return <p class="small error">{t('This browser is too old to make links. Please update it.', 'Este navegador es demasiado antiguo para hacer enlaces. Actualízalo.')}</p>;
  return (
    <div class="share-panel">
      <CopyField id={`${id}-link`} label={t('Link', 'Enlace')} button={t('Copy link', 'Copiar enlace')} value={code && location.href.split('#')[0] + hashOf(code)} />
      <CopyField id={`${id}-code`} label={t('Code, to paste in Summoner Duels Simulation, under “Links and backup”', 'Código, para pegarlo en Simulación de Summoner Duels, en «Enlaces y copia de seguridad»')} button={t('Copy code', 'Copiar código')} value={code} />
      <p class="small muted">
        {t(<>{WHAT[share.kind]}, as it is now: if you change it later, make a new one.{isLocal ? ' While the page is only on this computer, the link only opens here.' : ''}</>, <>{WHAT[share.kind]}, tal como está ahora: si después lo cambias, haz otro.
        {isLocal && ' Mientras la página esté solo en este ordenador, el enlace solo se abre aquí.'}</>)}
      </p>
    </div>
  );
}

interface CopyFieldProps {
  readonly id: string;
  readonly label: string;
  readonly button: string;
  readonly value: string | null;
}

function CopyField({ id, label, button, value }: CopyFieldProps) {
  const [result, setResult] = useState<'ok' | 'error' | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => setResult(null), [value]);
  return (
    <div class="row">
      <label class="field wide" for={id}>
        <span>{label}</span>
        <input id={id} ref={input} type="text" readOnly value={value ?? ''} onFocus={(e) => e.currentTarget.select()} />
      </label>
      <button type="button" disabled={value === null} onClick={async () => value !== null && setResult((await copyText(value, () => input.current)) ? 'ok' : 'error')}>
        {button}
      </button>
      <span role="status" class="small copy-result">
        {result === 'ok' && t('Copied.', 'Copiado.')}
        {result === 'error' && t('It could not be copied automatically: it is already selected, copy it by hand.', 'No se pudo copiar solo: ya está seleccionado, cópialo a mano.')}
      </span>
    </div>
  );
}
