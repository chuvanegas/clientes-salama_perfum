const dos = (n) => String(n).padStart(2, '0');

function celda(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[;"\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

const AUTORIZA = { 1: 'Sí', 0: 'No' };
// La perfumería está en Colombia: la fecha se escribe en su hora, no en la del servidor (UTC).
const formatoFecha = new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', day: '2-digit', month: '2-digit', year: 'numeric' });
const fechaCorta = (iso) => (iso ? formatoFecha.format(new Date(iso)) : '');

export function clientesACsv(clientes) {
  const filas = [['Nombre', 'Teléfono', 'Cumpleaños', 'Año', 'Notas', 'Registrado por', 'Autoriza mensajes', 'Fecha autorización']];
  for (const c of clientes) {
    filas.push([c.nombre, c.telefono, `${dos(c.dia)}/${dos(c.mes)}`, c.anio ?? '', c.notas, c.registrado_por ?? '',
      AUTORIZA[c.autoriza] ?? 'Sin preguntar', fechaCorta(c.autoriza_fecha)]);
  }
  return '\uFEFF' + filas.map((f) => f.map(celda).join(';')).join('\r\n') + '\r\n';
}
