import fs from 'node:fs';
import path from 'node:path';

const dos = (n) => String(n).padStart(2, '0');

export function hacerRespaldo(db, dir, fecha = new Date()) {
  fs.mkdirSync(dir, { recursive: true });
  const ruta = path.join(dir, `clientes-${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}.db`);
  fs.rmSync(ruta, { force: true });
  db.prepare('VACUUM INTO ?').run(ruta);
  return ruta;
}

export function rotarRespaldos(dir, mantener = 14) {
  const archivos = fs.readdirSync(dir).filter((f) => /^clientes-\d{4}-\d{2}-\d{2}\.db$/.test(f)).sort();
  for (const f of archivos.slice(0, Math.max(0, archivos.length - mantener))) fs.rmSync(path.join(dir, f));
}
