// Consulta de skills para pegar en la consola del navegador (o en la
// herramienta javascript_tool) con una página de https://feheroes.fandom.com
// abierta. Devuelve un JSON con una fila por skill (y por refinado), SIN la
// descripción oficial: el catálogo solo guarda descripciones propias.
// Guardar el resultado en un archivo y pasarlo a build-skills.mjs.
// Datos de la wiki: CC BY-NC-SA (ver data/README.md).
(async () => {
  const get = async (params) =>
    fetch('/wiki/Special:CargoExport?' + new URLSearchParams({ ...params, format: 'json' })).then((r) => r.json());
  const decode = (s) => {
    if (typeof s !== 'string') return s;
    const t = document.createElement('textarea');
    t.innerHTML = s;
    return t.value;
  };
  const fields = [
    '_pageName=page', 'Name=name', 'WikiName=wn', 'Scategory=c', 'RefinePath=r', 'Exclusive=x', 'Might=mt',
    'StatModifiers=sm', 'Cooldown=cd', 'UseRange=rng', 'CanUseWeapon=cw', 'CanUseMove=cm', 'WeaponEffectiveness=eff',
  ].join(',');
  let rows = [];
  for (let offset = 0; ; offset += 5000) {
    const part = await get({ tables: 'Skills', fields, limit: '5000', offset: String(offset), 'order by': '_pageName,WikiName' });
    rows = rows.concat(part);
    if (part.length < 5000) break;
  }
  const list = (v) => [].concat(v ?? []).map((x) => decode(String(x)).trim()).filter(Boolean);
  return JSON.stringify(
    rows.map((s) => ({
      page: decode(s.page),
      name: decode(s.name),
      wn: decode(s.wn),
      c: s.c,
      r: s.r || undefined,
      x: s.x == 1 ? 1 : undefined,
      mt: s.mt ?? undefined,
      sm: s.sm && s.sm !== '0,0,0,0,0' ? s.sm : undefined,
      cd: s.cd ?? undefined,
      rng: s.rng ?? undefined,
      cw: list(s.cw),
      cm: list(s.cm),
      eff: s.eff ? decode(s.eff) : undefined,
    })),
  );
})();
