import express from 'express';
import { repo as crearRepo, validarCliente } from './clientes.js';
import { crearToken, leerToken, limitadorLogin } from './auth.js';
import { repoUsuarios, validarUsuarioNuevo, validarCambiosUsuario } from './usuarios.js';
import { clientesACsv } from './csv.js';

function patronOrigen(p) {
  const re = p.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[a-z0-9-]+');
  return new RegExp(`^${re}$`, 'i');
}

export function crearApp({ db, secret, origenes = [], webDir, trustProxy = 1 }) {
  const repo = crearRepo(db);
  const usuarios = repoUsuarios(db);
  const limitador = limitadorLogin();
  const permitidos = origenes.filter(Boolean).map(patronOrigen);
  const app = express();
  app.set('trust proxy', trustProxy);
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'no-referrer');
    const origen = req.get('Origin');
    if (origen && permitidos.some((re) => re.test(origen))) {
      res.set('Access-Control-Allow-Origin', origen);
      res.set('Vary', 'Origin');
      res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.set('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });
  app.use(express.json({ limit: '20kb' }));

  app.get('/api/salud', (req, res) => res.json({ ok: true }));

  app.post('/api/login', (req, res) => {
    if (limitador.bloqueado(req.ip)) {
      return res.status(429).json({ error: 'Demasiados intentos. Espera 15 minutos e inténtalo de nuevo.' });
    }
    const usuario = usuarios.autenticar(req.body?.usuario, req.body?.password);
    if (!usuario) {
      limitador.fallo(req.ip);
      return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
    }
    limitador.exito(req.ip);
    res.json({ token: crearToken(secret, Date.now(), usuario.id), usuario });
  });

  /** Exige sesión válida de un usuario activo; deja el usuario en req.usuario. */
  const exigirToken = (req, res, next) => {
    const token = (req.get('Authorization') ?? '').replace(/^Bearer /, '');
    const uid = leerToken(token, secret, Date.now());
    const usuario = uid === null ? null : usuarios.obtener(uid);
    if (!usuario?.activo) return res.status(401).json({ error: 'Sesión vencida. Ingresa de nuevo.' });
    req.usuario = usuario;
    next();
  };

  const soloAdmin = (req, res, next) => {
    if (req.usuario.rol !== 'admin') return res.status(403).json({ error: 'Solo el administrador puede hacer esto' });
    next();
  };

  app.get('/api/yo', exigirToken, (req, res) => res.json(req.usuario));

  const guardar = (res, fn) => {
    try {
      return fn();
    } catch (e) {
      if (e.code === 'DUPLICADO' || e.code === 'LIMITE') return res.status(409).json({ error: e.message });
      throw e;
    }
  };

  app.get('/api/clientes', exigirToken, (req, res) => res.json(repo.listar()));

  app.get('/api/clientes/export.csv', exigirToken, soloAdmin, (req, res) => {
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', 'attachment; filename="clientes-salma.csv"');
    res.send(clientesACsv(repo.listar()));
  });

  app.post('/api/clientes', exigirToken, (req, res) => {
    const v = validarCliente(req.body);
    if (!v.ok) return res.status(400).json({ error: v.error });
    if (v.valor.autoriza === null) return res.status(400).json({ error: 'Indica si el cliente autoriza el tratamiento de datos' });
    guardar(res, () => res.status(201).json(repo.crear(v.valor, req.usuario.id)));
  });

  app.put('/api/clientes/:id', exigirToken, (req, res) => {
    const v = validarCliente(req.body);
    if (!v.ok) return res.status(400).json({ error: v.error });
    guardar(res, () => {
      const c = repo.actualizar(req.params.id, v.valor, req.usuario.id);
      return c ? res.json(c) : res.status(404).json({ error: 'Cliente no encontrado' });
    });
  });

  app.delete('/api/clientes/:id', exigirToken, soloAdmin, (req, res) => {
    if (!repo.borrar(req.params.id)) return res.status(404).json({ error: 'Cliente no encontrado' });
    res.sendStatus(204);
  });

  app.get('/api/usuarios', exigirToken, soloAdmin, (req, res) => res.json(usuarios.listar()));

  app.post('/api/usuarios', exigirToken, soloAdmin, (req, res) => {
    const v = validarUsuarioNuevo(req.body);
    if (!v.ok) return res.status(400).json({ error: v.error });
    guardar(res, () => res.status(201).json(usuarios.crear(v.valor)));
  });

  app.put('/api/usuarios/:id', exigirToken, soloAdmin, (req, res) => {
    const actual = usuarios.obtener(req.params.id);
    if (!actual) return res.status(404).json({ error: 'Usuario no encontrado' });
    const v = validarCambiosUsuario(req.body);
    if (!v.ok) return res.status(400).json({ error: v.error });
    if (v.valor.activo === false && (actual.rol === 'admin' || actual.id === req.usuario.id)) {
      return res.status(400).json({ error: 'No puedes desactivar al administrador' });
    }
    res.json(usuarios.actualizar(actual.id, v.valor));
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'No encontrado' }));
  if (webDir) app.use(express.static(webDir, { index: 'index.html' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Datos inválidos' });
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor' });
  });
  return app;
}
