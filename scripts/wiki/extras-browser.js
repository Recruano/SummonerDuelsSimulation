// Cuatro datos que la tabla Skills no trae. Ejecutar en una página de la wiki
// abierta en el navegador (ver README.md); devuelve texto JSON.
//  - noStaff: páginas cuya plantilla dice canUseWeapon = {{WeaponList|exclude=Staff}}
//    (la tabla las deja en blanco, igual que las que valen para todas las armas).
//  - assists: clase de cada asistencia, por página (categorías de la wiki).
//  - seals: skills que se pueden forjar como Sacred Seal (tabla SacredSealCosts).
//  - owners: qué unidades llevan cada skill exclusiva (tabla UnitSkills), por sus páginas.
//    La clave es "página|nombre": una página puede tener varios niveles de la skill.
(async () => {
  const cargo = async (o) => {
    const out = [];
    for (let offset = 0; ; offset += 1000) {
      const page = await fetch('/index.php?' + new URLSearchParams({ title: 'Special:CargoExport', format: 'json', limit: '1000', offset: String(offset), ...o })).then((r) => r.json());
      out.push(...page);
      if (page.length < 1000) return out;
    }
  };
  const seals = [...new Set((await cargo({ tables: 'SacredSealCosts', fields: 'Skill', order_by: 'Skill' })).map((r) => r.Skill))].filter((s) => !/^Squad Ace/.test(s));
  const blank = await cargo({ tables: 'Skills', fields: '_pageName=Page', where: 'CanUseWeapon__full IS NULL AND RefinePath IS NULL', order_by: '_pageName' });
  const pages = [...new Set(blank.map((r) => r.Page))];
  const noStaff = [];
  for (let i = 0; i < pages.length; i += 50) {
    const d = await fetch('/api.php?' + new URLSearchParams({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', format: 'json', formatversion: '2', titles: pages.slice(i, i + 50).join('|') })).then((r) => r.json());
    for (const p of d.query?.pages ?? []) {
      const text = p.revisions?.[0]?.slots?.main?.content ?? '';
      // canUseWeapon4 = solo el nivel 4 (Warding Stance): "página#4".
      for (const m of text.matchAll(/^\|\s*canUseWeapon(\d?)\s*=\s*\{\{WeaponList\|exclude=staff\}\}/gim)) noStaff.push(p.title + (m[1] ? `#${m[1]}` : ''));
    }
  }
  const KINDS = { 'Category:Rally Assists': 'rally', 'Category:Movement Assists': 'movement', 'Category:Sing or Dance Assists': 'refresh', 'Category:Staff Assists': 'staff' };
  const assists = {};
  for (const [category, kind] of Object.entries(KINDS)) {
    const d = await fetch('/api.php?' + new URLSearchParams({ action: 'query', list: 'categorymembers', cmtitle: category, cmlimit: '500', format: 'json' })).then((r) => r.json());
    for (const m of d.query.categorymembers) if (!m.title.startsWith('Category:')) (assists[m.title] ??= []).push(kind);
  }
  const decode = (s) => {
    const t = document.createElement('textarea');
    t.innerHTML = s;
    return t.value;
  };
  const kits = await cargo({
    tables: 'UnitSkills,Skills',
    'join on': 'UnitSkills.skill=Skills.WikiName',
    fields: 'Skills._pageName=Page,Skills.Name=Name,UnitSkills._pageName=Unit',
    where: 'Skills.Exclusive=1 AND Skills.RefinePath IS NULL',
    'order by': 'Skills._pageName,Skills.Name,UnitSkills._pageName',
  });
  const owners = {};
  for (const row of kits) {
    const units = (owners[decode(`${row.Page}|${row.Name}`)] ??= []);
    const unit = decode(row.Unit);
    if (!units.includes(unit)) units.push(unit);
  }
  return JSON.stringify({ noStaff: noStaff.sort(), seals, assists, owners });
})();
