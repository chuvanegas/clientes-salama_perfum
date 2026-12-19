const dos = (n) => String(n).padStart(2, '0');

function celda(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[;"\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function clientesACsv(clientes) {
  const filas = [['Nombre', 'Teléfono', 'Cumpleaños', 'Año', 'Notas', 'Registrado por']];
  for (const c of clientes) filas.push([c.nombre, c.telefono, `${dos(c.dia)}/${dos(c.mes)}`, c.anio ?? '', c.notas, c.registrado_por ?? '']);
  return '\uFEFF' + filas.map((f) => f.map(celda).join(';')).join('\r\n') + '\r\n';
}
