// Skills de serie de cada unidad (tabla UnitSkills). Ejecutar en una página de
// la wiki abierta en el navegador (ver README.md); devuelve texto JSON:
//   { "página de la unidad": ["ranura|página de la skill|nombre", ...] }
// De cada ranura, la última que aprende (la de mayor `skillPos`). Si hay dos con
// esa misma posición salen las dos, y build-kits.mjs decide o avisa.
// Guardar el resultado en un archivo y pasarlo a build-kits.mjs.
// Datos de la wiki: CC BY-NC-SA (ver data/README.md).
(async () => {
  const get = async (params) =>
    fetch('/wiki/Special:CargoExport?' + new URLSearchParams({ ...params, format: 'json' })).then((r) => r.json());
  const decode = (s) => {
    const t = document.createElement('textarea');
    t.innerHTML = s;
    return t.value;
  };
  let rows = [];
  for (let offset = 0; ; offset += 5000) {
    // Por WikiName, como en units-browser.js: las versiones de enemigo tienen la misma página.
    const part = await get({
      tables: 'UnitSkills,Skills,Units',
      'join on': 'UnitSkills.skill=Skills.WikiName,UnitSkills.WikiName=Units.WikiName',
      fields: 'Units._pageName=unit,Skills.Scategory=c,UnitSkills.skillPos=pos,Skills._pageName=page,Skills.Name=name',
      where: 'Units.Properties HOLDS NOT "enemy" AND Units.Properties HOLDS NOT "generic"',
      limit: '5000',
      offset: String(offset),
      'order by': 'Units._pageName,Skills.Scategory,UnitSkills.skillPos,Skills.WikiName',
    });
    rows = rows.concat(part);
    if (part.length < 5000) break;
  }
  const last = {};
  for (const r of rows) {
    const slots = (last[decode(r.unit)] ??= {});
    const best = (slots[r.c] ??= { pos: -1, skills: [] });
    if (Number(r.pos) > best.pos) slots[r.c] = { pos: Number(r.pos), skills: [r] };
    else if (Number(r.pos) === best.pos) best.skills.push(r);
  }
  return JSON.stringify(
    Object.fromEntries(
      Object.entries(last).map(([unit, slots]) => [
        unit,
        Object.entries(slots).flatMap(([c, { skills }]) => skills.map((s) => `${c}|${decode(s.page)}|${decode(s.name)}`)),
      ]),
    ),
  );
})();
