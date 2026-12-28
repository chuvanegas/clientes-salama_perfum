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

  return { ok: true, valor: { nombre, telefono, dia, mes, anio, notas, autoriza: leerAutoriza(input.autoriza) } };
}

/** Sí → true, No → false; cualquier otra cosa (sin responder) → null. */
function leerAutoriza(v) {
  if (v === true || v === 1 || v === 'si' || v === 'sí') return true;
  if (v === false || v === 0 || v === 'no') return false;
  return null;
}

// Una familia puede compartir celular: hasta 3 clientes por teléfono, cada uno con su nombre.
export const MAX_POR_TELEFONO = 3;

function errorCodigo(code, mensaje) {
  const err = new Error(mensaje);
  err.code = code;
  return err;
}
/** "  ana   PÉREZ " y "Ana Pérez" son el mismo nombre. */
const mismoNombre = (n) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

const fila = (r) => (r ? { ...r } : null);
const SELECCION = `SELECT c.*, u.nombre AS registrado_por, ua.nombre AS autoriza_por_nombre FROM clientes c
  LEFT JOIN usuarios u ON u.id = c.creado_por LEFT JOIN usuarios ua ON ua.id = c.autoriza_por`;
const aEntero = (b) => (b === null || b === undefined ? null : b ? 1 : 0);

export function repo(db) {
  const q = {
    listar: db.prepare(SELECCION),
    obtener: db.prepare(`${SELECCION} WHERE c.id = ?`),
    crear: db.prepare(`INSERT INTO clientes (nombre, telefono, dia, mes, anio, notas, creado, actualizado, creado_por,
      autoriza, autoriza_fecha, autoriza_por)
      VALUES (:nombre, :telefono, :dia, :mes, :anio, :notas, :ahora, :ahora, :creadoPor, :autoriza, :autorizaFecha, :autorizaPor)`),
    autorizacion: db.prepare('UPDATE clientes SET autoriza = ?, autoriza_fecha = ?, autoriza_por = ? WHERE id = ?'),
    actualizar: db.prepare(`UPDATE clientes SET nombre = :nombre, telefono = :telefono, dia = :dia, mes = :mes,
      anio = :anio, notas = :notas, actualizado = :ahora WHERE id = :id`),
    borrar: db.prepare('DELETE FROM clientes WHERE id = ?'),
    mismoTelefono: db.prepare('SELECT id, nombre FROM clientes WHERE telefono = ? AND id != ?'),
  };
  /** Revisa el teléfono antes de guardar (sin contar al propio cliente si se está editando). */
  const revisarTelefono = (valor, id = 0) => {
    const otros = q.mismoTelefono.all(valor.telefono, Number(id));
    if (otros.some((o) => mismoNombre(o.nombre) === mismoNombre(valor.nombre))) {
      throw errorCodigo('DUPLICADO', 'Ya existe un cliente con ese nombre y teléfono');
    }
    if (otros.length >= MAX_POR_TELEFONO) {
      throw errorCodigo('LIMITE', `Ese teléfono ya tiene ${MAX_POR_TELEFONO} clientes registrados`);
    }
  };
  const ahora = () => new Date().toISOString();
  const r = {
    listar: () => q.listar.all().map(fila).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' })),
    obtener: (id) => fila(q.obtener.get(Number(id))),
    crear(valor, creadoPor = null) {
      revisarTelefono(valor);
      const autoriza = aEntero(valor.autoriza);
      const momento = ahora();
      const res = q.crear.run({
        nombre: valor.nombre, telefono: valor.telefono, dia: valor.dia, mes: valor.mes, anio: valor.anio, notas: valor.notas,
        ahora: momento, creadoPor, autoriza,
        autorizaFecha: autoriza === null ? null : momento,
        autorizaPor: autoriza === null ? null : creadoPor,
      });
      return r.obtener(Number(res.lastInsertRowid));
    },
    actualizar(id, valor, usuarioId = null) {
      const actual = r.obtener(id);
      if (!actual) return null;
      revisarTelefono(valor, id);
      const momento = ahora();
      q.actualizar.run({
        nombre: valor.nombre, telefono: valor.telefono, dia: valor.dia, mes: valor.mes, anio: valor.anio, notas: valor.notas,
        id: Number(id), ahora: momento,
      });
      // Fecha y usuario de la autorización solo cambian si cambia la respuesta.
      const autoriza = aEntero(valor.autoriza);
      if (autoriza !== null && autoriza !== actual.autoriza) q.autorizacion.run(autoriza, momento, usuarioId, Number(id));
      return r.obtener(id);
    },
    borrar: (id) => q.borrar.run(Number(id)).changes > 0,
  };
  return r;
}
