import express from 'express';
import { repo as crearRepo, validarCliente } from './clientes.js';
import { crearToken, verificarToken, claveCorrecta, limitadorLogin } from './auth.js';
import { clientesACsv } from './csv.js';

function patronOrigen(p) {
  const re = p.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[a-z0-9-]+');
  return new RegExp(`^${re}$`, 'i');
}

export function crearApp({ db, password, secret, origenes = [], webDir, trustProxy = 1 }) {
  const repo = crearRepo(db);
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
    if (!claveCorrecta(req.body?.password, password)) {
      limitador.fallo(req.ip);
      return res.status(401).json({ error: 'Contraseña incorrecta' });
    }
    limitador.exito(req.ip);
    res.json({ token: crearToken(secret, Date.now()) });
  });

  const exigirToken = (req, res, next) => {
    const token = (req.get('Authorization') ?? '').replace(/^Bearer /, '');
    if (!verificarToken(token, secret, Date.now())) return res.status(401).json({ error: 'Sesión vencida. Ingresa de nuevo.' });
    next();
  };

  const guardar = (res, fn) => {
    try {
      return fn();
    } catch (e) {
      if (e.code === 'DUPLICADO') return res.status(409).json({ error: e.message });
      throw e;
    }
  };

  app.get('/api/clientes', exigirToken, (req, res) => res.json(repo.listar()));

  app.get('/api/clientes/export.csv', exigirToken, (req, res) => {
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', 'attachment; filename="clientes-salma.csv"');
    res.send(clientesACsv(repo.listar()));
  });

  app.post('/api/clientes', exigirToken, (req, res) => {
    const v = validarCliente(req.body);
    if (!v.ok) return res.status(400).json({ error: v.error });
    guardar(res, () => res.status(201).json(repo.crear(v.valor)));
  });

  app.put('/api/clientes/:id', exigirToken, (req, res) => {
    const v = validarCliente(req.body);
    if (!v.ok) return res.status(400).json({ error: v.error });
    guardar(res, () => {
      const c = repo.actualizar(req.params.id, v.valor);
      return c ? res.json(c) : res.status(404).json({ error: 'Cliente no encontrado' });
    });
  });

  app.delete('/api/clientes/:id', exigirToken, (req, res) => {
    if (!repo.borrar(req.params.id)) return res.status(404).json({ error: 'Cliente no encontrado' });
    res.sendStatus(204);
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
