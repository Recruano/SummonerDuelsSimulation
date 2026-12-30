// Consulta de unidades para pegar en la consola del navegador (o en la
// herramienta javascript_tool) con una página de https://feheroes.fandom.com
// abierta. Devuelve un JSON con una línea por unidad jugable:
//   página|arma|movimiento (I/A/C/F)|fecha de salida|Resplendent (0/1)|
//   stats de nivel 1 a 5★|crecimientos|nivel 40 neutral (tabla de la wiki)|
//   flores máximas / 5 (diferencia con la tabla "with Dragonflowers")|
//   duo, harmonized o -|puede llevar Sing o Dance (0/1)|juegos de origen, separados por ";"|
//   legendario: "elemento HP Atk Spd Def Res" (lo que da a sus aliados);
//   mítico: "elemento"; los demás, -|Aided Hero (0/1)
// Guardar el resultado en un archivo y pasarlo a build-units.mjs.
// Datos de la wiki: CC BY-NC-SA (ver data/README.md).
(async () => {
  const get = async (params) =>
    fetch('/wiki/Special:CargoExport?' + new URLSearchParams({ ...params, format: 'json' })).then((r) => r.json());
  const decode = (s) => {
    const t = document.createElement('textarea');
    t.innerHTML = s;
    return t.value;
  };
  const fields = [
    'Units._pageName=page', 'Units.WeaponType=w', 'Units.MoveType=m', 'Units.ReleaseDate=rel', 'Units.Properties=props', 'Units.Entries=games',
    'UnitStats.Lv1HP5=hp', 'UnitStats.Lv1Atk5=atk', 'UnitStats.Lv1Spd5=spd', 'UnitStats.Lv1Def5=def', 'UnitStats.Lv1Res5=res',
    'UnitStats.HPGR3=ghp', 'UnitStats.AtkGR3=gatk', 'UnitStats.SpdGR3=gspd', 'UnitStats.DefGR3=gdef', 'UnitStats.ResGR3=gres',
  ].join(',');
  // Se une por WikiName (no por página): las unidades que también existen como
  // enemigas tienen otra fila con otros stats y la misma página.
  const units = await get({
    tables: 'Units,UnitStats',
    'join on': 'Units.WikiName=UnitStats.WikiName',
    fields,
    where: 'Units.Properties HOLDS NOT "enemy" AND Units.Properties HOLDS NOT "generic"',
    limit: '5000',
  });
  const pages = new Set(units.map((u) => decode(u.page)));
  const button = new Map();
  for (const [kind, tables] of [['duo', 'DuoHero'], ['harmonized', 'HarmonizedHero']]) {
    const rows = await get({ tables, fields: `${tables}._pageName=page`, limit: '500' });
    for (const row of rows) button.set(decode(row.page), kind);
  }
  const dancers = new Set(
    (await get({
      tables: 'UnitSkills,Skills',
      'join on': 'UnitSkills.skill=Skills.WikiName',
      fields: 'UnitSkills._pageName=page',
      where: 'Skills.Name IN ("Sing","Dance")',
      limit: '500',
    })).map((row) => decode(row.page)),
  );
  const blessing = new Map();
  const boosts = ['HP', 'Atk', 'Spd', 'Def', 'Res'].map((k) => `AllyBoost${k}=${k}`).join(',');
  for (const row of await get({ tables: 'LegendaryHero', fields: `_pageName=page,LegendaryEffect=e,${boosts}`, limit: '500' })) {
    blessing.set(decode(row.page), [row.e.toLowerCase(), row.HP, row.Atk, row.Spd, row.Def, row.Res].map((v) => v || 0).join(' '));
  }
  for (const row of await get({ tables: 'MythicHero', fields: '_pageName=page,MythicEffect=e', limit: '500' })) {
    blessing.set(decode(row.page), row.e.toLowerCase());
  }
  const table = async (page) => {
    const html = await fetch(`/wiki/${page}?action=render`).then((r) => r.text());
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const rows = new Map();
    for (const tr of doc.querySelectorAll('tr')) {
      const cells = [...tr.querySelectorAll('td,th')].map((c) => c.textContent.trim());
      const name = cells.find((c) => pages.has(c));
      const nums = cells.slice(-6, -1).map(Number);
      if (name && cells.length >= 9 && nums.every(Number.isInteger)) rows.set(name, nums);
    }
    return rows;
  };
  const plain = await table('Level_40_stats_table');
  const flowers = await table('Level_40_stats_table/with_Dragonflowers');
  return JSON.stringify(
    units.map((u) => {
      const page = decode(u.page);
      const p = plain.get(page);
      const f = flowers.get(page);
      const diff = p && f ? f.map((v, i) => v - p[i]) : null;
      const offset = diff && diff.every((x) => x === diff[0]) ? diff[0] : '-';
      const resplendent = [].concat(u.props || []).includes('resplendent') ? 1 : 0;
      return [
        page, u.w.toLowerCase().replace(' ', '-'), u.m[0], u.rel, resplendent,
        [u.hp, u.atk, u.spd, u.def, u.res].join(' '),
        [u.ghp, u.gatk, u.gspd, u.gdef, u.gres].join(' '),
        p ? p.join(' ') : '-', offset, button.get(page) ?? '-', dancers.has(page) ? 1 : 0,
        [].concat(u.games || []).map(decode).join(';'), blessing.get(page) ?? '-',
        [].concat(u.props || []).includes('aided') ? 1 : 0,
        [].concat(u.props || []).includes('vista') ? 1 : 0,
      ].join('|');
    }),
  );
})();
