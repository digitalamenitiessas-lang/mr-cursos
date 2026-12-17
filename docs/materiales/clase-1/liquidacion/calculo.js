// Motor de la calculadora de respaldo. Caso ficticio, despido sin causa, sin preaviso.
// Reglas: LCT 245 (t. Ley 27.802), 231 b (t. Ley 27.802), 232, 233, 123, 150, 155 a, 156. Leídas en InfoLEG el 17/12/2026.
function diasMes(a, m) { return new Date(Date.UTC(a, m, 0)).getUTCDate(); } // m 1..12
function parse(s) { const [a, m, d] = s.split('-').map(Number); return { a, m, d }; }
function antiguedad(ing, egr) {
  let a = egr.a - ing.a, m = egr.m - ing.m, d = egr.d - ing.d + 1;
  if (d >= diasMes(egr.a, egr.m)) { d -= diasMes(egr.a, egr.m); m += 1; }
  if (d < 0) { m -= 1; d += diasMes(egr.a, egr.m - 1 || 12); }
  if (m < 0) { a -= 1; m += 12; }
  if (m >= 12) { a += 1; m -= 12; }
  return { anios: a, meses: m, dias: d };
}
function diaDelAnio(f) { return (Date.UTC(f.a, f.m - 1, f.d) - Date.UTC(f.a, 0, 1)) / 864e5 + 1; }
const r2 = x => Math.round(x * 100) / 100;
function liquidar(c) {
  const ing = parse(c.ingreso), egr = parse(c.egreso);
  const ant = antiguedad(ing, egr);
  const periodos = ant.anios + ((ant.meses > 3 || (ant.meses === 3 && ant.dias > 0)) ? 1 : 0);
  const R = c.remuneracion; // mejor remuneración mensual, normal y habitual
  const tope = c.tope ? Math.max(c.tope, 0.67 * R) : Infinity;
  const base245 = Math.min(R, tope);
  const antig = Math.max(periodos, 1) * base245;
  const mesesPreaviso = (ant.anios >= 5 && !(ant.anios === 5 && ant.meses === 0 && ant.dias === 0)) ? 2 : 1;
  const preaviso = mesesPreaviso * R;
  const dm = diasMes(egr.a, egr.m);
  const faltan = dm - egr.d;
  const sueldoMes = c.sueldoMes ?? R;
  const integracion = faltan > 0 ? sueldoMes * faltan / dm : 0;
  const haberesMes = sueldoMes * egr.d / dm + (c.variableMes ?? 0);
  // SAC proporcional (art. 123): doceava parte de lo devengado en la fracción del semestre.
  const devengadoSemestre = (c.devengadoSemestre ?? 0) + haberesMes;
  const sac = devengadoSemestre / 12;
  // Vacaciones no gozadas (156): días según antigüedad al 31/12 (150), proporcionales a lo trabajado en el año; día = sueldo/25 (155 a).
  const ant3112 = antiguedad(ing, { a: egr.a, m: 12, d: 31 });
  const exc = (n) => ant3112.anios > n || (ant3112.anios === n && (ant3112.meses > 0 || ant3112.dias > 0));
  const licencia = exc(20) ? 35 : exc(10) ? 28 : exc(5) ? 21 : 14;
  const desde = ing.a === egr.a ? diaDelAnio(ing) : 1;
  const trabajadosAnio = diaDelAnio(egr) - desde + 1;
  const diasVac = licencia * trabajadosAnio / 365;
  const vacaciones = diasVac * R / 25;
  const rubros = [
    ['Indemnización por antigüedad (art. 245)', antig, `${Math.max(periodos,1)} × ${base245.toFixed(2)}`],
    ['Preaviso (arts. 231 b y 232)', preaviso, `${mesesPreaviso} mes(es) × ${R.toFixed(2)}`],
    ['Integración del mes de despido (art. 233)', integracion, `${faltan} de ${dm} días`],
    ['Haberes del mes de despido', haberesMes, `${egr.d} de ${dm} días`],
    ['SAC proporcional (art. 123)', sac, `${devengadoSemestre.toFixed(2)} / 12`],
    ['Vacaciones no gozadas (arts. 150, 155 y 156)', vacaciones, `${licencia} × ${trabajadosAnio}/365 = ${diasVac.toFixed(2)} días × R/25`],
  ].map(([n, v, d]) => [n, r2(v), d]);
  return { ant, periodos, base245: r2(base245), tope: c.tope ?? null, licencia, rubros, total: r2(rubros.reduce((s, x) => s + x[1], 0)) };
}
if (typeof module !== 'undefined') module.exports = { liquidar };
