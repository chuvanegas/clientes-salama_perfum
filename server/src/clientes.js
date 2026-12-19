const DIAS_POR_MES = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const esBisiesto = (a) => (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0;

function entero(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) ? n : NaN;
}

export function validarCliente(input = {}) {
  const error = (e) => ({ ok: false, error: e });
  const nombre = String(input.nombre ?? '').trim().replace(/\s+/g, ' ');
  if (!nombre) return error('El nombre es obligatorio');
  if (nombre.length > 100) return error('El nombre es demasiado largo');

  let telefono = String(input.telefono ?? '').replace(/\D/g, '');
  // Colombia: "+57 300 123 4567" y "300 123 4567" son el mismo número.
  if (telefono.length === 12 && telefono.startsWith('57')) telefono = telefono.slice(2);
  if (telefono.length < 7 || telefono.length > 15) return error('El teléfono debe tener entre 7 y 15 dígitos');

  const mes = entero(input.mes);
  if (!(mes >= 1 && mes <= 12)) return error('El mes no es válido');

  const anio = entero(input.anio);
  if (anio !== null && !(anio >= 1900 && anio <= new Date().getFullYear())) return error('El año no es válido');

  const dia = entero(input.dia);
  let maxDia = DIAS_POR_MES[mes - 1];
  if (mes === 2 && anio !== null && !esBisiesto(anio)) maxDia = 28;
  if (!(dia >= 1 && dia <= maxDia)) return error('El día no es válido para ese mes');

  const notas = String(input.notas ?? '').trim();
  if (notas.length > 500) return error('Las notas son demasiado largas');

  return { ok: true, valor: { nombre, telefono, dia, mes, anio, notas } };
}

function errorDuplicado(e) {
  if (String(e?.message).includes('UNIQUE')) {
    const err = new Error('Ya existe un cliente con ese teléfono');
    err.code = 'DUPLICADO';
    return err;
  }
  return e;
}

const fila = (r) => (r ? { ...r } : null);
const SELECCION = 'SELECT c.*, u.nombre AS registrado_por FROM clientes c LEFT JOIN usuarios u ON u.id = c.creado_por';

export function repo(db) {
  const q = {
    listar: db.prepare(SELECCION),
    obtener: db.prepare(`${SELECCION} WHERE c.id = ?`),
    crear: db.prepare(`INSERT INTO clientes (nombre, telefono, dia, mes, anio, notas, creado, actualizado, creado_por)
      VALUES (:nombre, :telefono, :dia, :mes, :anio, :notas, :ahora, :ahora, :creadoPor)`),
    actualizar: db.prepare(`UPDATE clientes SET nombre = :nombre, telefono = :telefono, dia = :dia, mes = :mes,
      anio = :anio, notas = :notas, actualizado = :ahora WHERE id = :id`),
    borrar: db.prepare('DELETE FROM clientes WHERE id = ?'),
  };
  const ahora = () => new Date().toISOString();
  const r = {
    listar: () => q.listar.all().map(fila).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' })),
    obtener: (id) => fila(q.obtener.get(Number(id))),
    crear(valor, creadoPor = null) {
      try {
        const res = q.crear.run({ ...valor, ahora: ahora(), creadoPor });
        return r.obtener(Number(res.lastInsertRowid));
      } catch (e) {
        throw errorDuplicado(e);
      }
    },
    actualizar(id, valor) {
      try {
        const res = q.actualizar.run({ ...valor, id: Number(id), ahora: ahora() });
        return res.changes ? r.obtener(id) : null;
      } catch (e) {
        throw errorDuplicado(e);
      }
    },
    borrar: (id) => q.borrar.run(Number(id)).changes > 0,
  };
  return r;
}
