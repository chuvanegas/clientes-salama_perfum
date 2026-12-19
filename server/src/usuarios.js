import crypto from 'node:crypto';

export function hashPassword(password) {
  const sal = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), sal, 64);
  return `scrypt$${sal.toString('hex')}$${hash.toString('hex')}`;
}

export function verificarPassword(password, guardado) {
  const [tipo, salHex, hashHex] = String(guardado ?? '').split('$');
  if (tipo !== 'scrypt' || !salHex || !hashHex) return false;
  const esperado = Buffer.from(hashHex, 'hex');
  const calculado = crypto.scryptSync(String(password ?? ''), Buffer.from(salHex, 'hex'), esperado.length);
  return crypto.timingSafeEqual(esperado, calculado);
}

export const normalizarUsuario = (u) => String(u ?? '').trim().toLowerCase();
const limpiarNombre = (n) => String(n ?? '').trim().replace(/\s+/g, ' ');

export const ERR_USUARIO = 'El usuario debe tener entre 3 y 30 caracteres: letras, números, punto, guion o guion bajo';
export const ERR_PASSWORD = 'La contraseña debe tener al menos 8 caracteres';

function validarNombre(n) {
  const nombre = limpiarNombre(n);
  if (!nombre) return { error: 'El nombre es obligatorio' };
  if (nombre.length > 100) return { error: 'El nombre es demasiado largo' };
  return { nombre };
}

export function validarUsuarioNuevo(input = {}) {
  const n = validarNombre(input.nombre);
  if (n.error) return { ok: false, error: n.error };
  const usuario = normalizarUsuario(input.usuario);
  if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) return { ok: false, error: ERR_USUARIO };
  const password = String(input.password ?? '');
  if (password.length < 8) return { ok: false, error: ERR_PASSWORD };
  return { ok: true, valor: { nombre: n.nombre, usuario, password } };
}

/** Valida cambios parciales: nombre, password y/o activo. */
export function validarCambiosUsuario(input = {}) {
  const valor = {};
  if (input.nombre !== undefined) {
    const n = validarNombre(input.nombre);
    if (n.error) return { ok: false, error: n.error };
    valor.nombre = n.nombre;
  }
  if (input.password !== undefined) {
    valor.password = String(input.password);
    if (valor.password.length < 8) return { ok: false, error: ERR_PASSWORD };
  }
  if (input.activo !== undefined) valor.activo = Boolean(input.activo);
  return { ok: true, valor };
}

const publico = (r) => (r ? { id: r.id, nombre: r.nombre, usuario: r.usuario, rol: r.rol, activo: r.activo, creado: r.creado } : null);

export function repoUsuarios(db) {
  const q = {
    listar: db.prepare(`SELECT * FROM usuarios ORDER BY CASE rol WHEN 'admin' THEN 0 ELSE 1 END, nombre COLLATE NOCASE`),
    obtener: db.prepare('SELECT * FROM usuarios WHERE id = ?'),
    porUsuario: db.prepare('SELECT * FROM usuarios WHERE usuario = ?'),
    crear: db.prepare(`INSERT INTO usuarios (nombre, usuario, hash, rol, activo, creado) VALUES (?, ?, ?, 'vendedor', 1, ?)`),
    nombre: db.prepare('UPDATE usuarios SET nombre = ? WHERE id = ?'),
    hash: db.prepare('UPDATE usuarios SET hash = ? WHERE id = ?'),
    activo: db.prepare('UPDATE usuarios SET activo = ? WHERE id = ?'),
  };
  const r = {
    listar: () => q.listar.all().map(publico),
    obtener: (id) => publico(q.obtener.get(Number(id))),
    autenticar(usuario, password) {
      const u = q.porUsuario.get(normalizarUsuario(usuario));
      if (!u || !u.activo || !verificarPassword(password, u.hash)) return null;
      return publico(u);
    },
    crear({ nombre, usuario, password }) {
      try {
        const res = q.crear.run(nombre, normalizarUsuario(usuario), hashPassword(password), new Date().toISOString());
        return r.obtener(Number(res.lastInsertRowid));
      } catch (e) {
        if (String(e?.message).includes('UNIQUE')) {
          const err = new Error('Ya existe ese usuario');
          err.code = 'DUPLICADO';
          throw err;
        }
        throw e;
      }
    },
    actualizar(id, { nombre, password, activo } = {}) {
      if (!r.obtener(id)) return null;
      if (nombre !== undefined) q.nombre.run(nombre, Number(id));
      if (password !== undefined) q.hash.run(hashPassword(password), Number(id));
      if (activo !== undefined) q.activo.run(activo ? 1 : 0, Number(id));
      return r.obtener(id);
    },
  };
  return r;
}

/** Pone una contraseña nueva al usuario "admin" (lo crea si no existe). Para quien olvidó su clave. */
export function restablecerAdmin(db, password) {
  if (String(password ?? '').length < 8) throw new Error(ERR_PASSWORD);
  const hash = hashPassword(password);
  const admin = db.prepare(`SELECT id FROM usuarios WHERE usuario = 'admin'`).get();
  if (admin) {
    db.prepare(`UPDATE usuarios SET hash = ?, rol = 'admin', activo = 1 WHERE id = ?`).run(hash, admin.id);
  } else {
    db.prepare(`INSERT INTO usuarios (nombre, usuario, hash, rol, activo, creado)
      VALUES ('Administrador', 'admin', ?, 'admin', 1, ?)`).run(hash, new Date().toISOString());
  }
}
