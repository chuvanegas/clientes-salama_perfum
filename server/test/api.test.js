import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { abrirDb } from '../src/db.js';
import { crearApp } from '../src/app.js';
import { crearToken, verificarToken } from '../src/auth.js';

const SECRET = 's'.repeat(64);
const nueva = () => crearApp({ db: abrirDb(':memory:'), password: 'clave-salma', secret: SECRET, origenes: ['https://*.vercel.app', 'https://207-180-243-127.sslip.io'] });

async function login(app) {
  const r = await request(app).post('/api/login').send({ password: 'clave-salma' });
  return r.body.token;
}
const cliente = { nombre: 'Ana', telefono: '3001234567', dia: 5, mes: 6 };

test('salud responde sin login', async () => {
  const r = await request(nueva()).get('/api/salud');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true });
});

test('login correcto e incorrecto', async () => {
  const app = nueva();
  const ok = await request(app).post('/api/login').send({ password: 'clave-salma' });
  assert.equal(ok.status, 200);
  assert.ok(verificarToken(ok.body.token, SECRET, Date.now()));
  const mal = await request(app).post('/api/login').send({ password: 'otra' });
  assert.equal(mal.status, 401);
  assert.equal(mal.body.error, 'Contraseña incorrecta');
});

test('el intento 11 fallido da 429', async () => {
  const app = nueva();
  for (let i = 0; i < 10; i++) {
    assert.equal((await request(app).post('/api/login').send({ password: 'x' })).status, 401);
  }
  const r = await request(app).post('/api/login').send({ password: 'clave-salma' });
  assert.equal(r.status, 429);
});

test('sin token, token alterado o vencido da 401', async () => {
  const app = nueva();
  assert.equal((await request(app).get('/api/clientes')).status, 401);
  const t = await login(app);
  const alterado = t.slice(0, -2) + (t.endsWith('AA') ? 'BB' : 'AA');
  assert.equal((await request(app).get('/api/clientes').set('Authorization', `Bearer ${alterado}`)).status, 401);
  const viejo = crearToken(SECRET, Date.now() - 31 * 24 * 3600 * 1000);
  assert.equal(verificarToken(viejo, SECRET, Date.now()), false);
  assert.equal((await request(app).get('/api/clientes').set('Authorization', `Bearer ${viejo}`)).status, 401);
  assert.equal(verificarToken(crearToken(SECRET, Date.now()), 'otro', Date.now()), false);
});

test('crud de clientes por la api', async () => {
  const app = nueva();
  const auth = { Authorization: `Bearer ${await login(app)}` };
  const c = await request(app).post('/api/clientes').set(auth).send(cliente);
  assert.equal(c.status, 201);
  assert.equal(c.body.nombre, 'Ana');
  const l = await request(app).get('/api/clientes').set(auth);
  assert.equal(l.body.length, 1);
  const u = await request(app).put(`/api/clientes/${c.body.id}`).set(auth).send({ ...cliente, nombre: 'Ana María' });
  assert.equal(u.status, 200);
  assert.equal(u.body.nombre, 'Ana María');
  assert.equal((await request(app).delete(`/api/clientes/${c.body.id}`).set(auth)).status, 204);
  assert.equal((await request(app).delete(`/api/clientes/${c.body.id}`).set(auth)).status, 404);
  assert.equal((await request(app).put('/api/clientes/999').set(auth).send(cliente)).status, 404);
});

test('errores 400 y 409', async () => {
  const app = nueva();
  const auth = { Authorization: `Bearer ${await login(app)}` };
  const bad = await request(app).post('/api/clientes').set(auth).send({ ...cliente, mes: 13 });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error, 'El mes no es válido');
  await request(app).post('/api/clientes').set(auth).send(cliente);
  const dup = await request(app).post('/api/clientes').set(auth).send({ ...cliente, telefono: '300-123-4567' });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error, 'Ya existe un cliente con ese teléfono');
});

test('export csv', async () => {
  const app = nueva();
  const auth = { Authorization: `Bearer ${await login(app)}` };
  await request(app).post('/api/clientes').set(auth).send({ nombre: 'Ñandú "el ave"', telefono: '3001112233', dia: 3, mes: 1, anio: 1990, notas: 'Prefiere; floral' });
  await request(app).post('/api/clientes').set(auth).send({ nombre: '=cmd', telefono: '3004445566', dia: 25, mes: 12 });
  const r = await request(app).get('/api/clientes/export.csv').set(auth).buffer(true).parse((res, cb) => {
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    res.on('end', () => cb(null, Buffer.concat(chunks)));
  });
  assert.equal(r.status, 200);
  assert.match(r.headers['content-type'], /text\/csv/);
  assert.match(r.headers['content-disposition'], /attachment; filename="clientes-salma\.csv"/);
  const buf = r.body;
  assert.deepEqual([...buf.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  const lineas = buf.subarray(3).toString('utf8').trim().split('\r\n');
  assert.equal(lineas[0], 'Nombre;Teléfono;Cumpleaños;Año;Notas');
  assert.equal(lineas[1], "'=cmd;3004445566;25/12;;");
  assert.equal(lineas[2], '"Ñandú ""el ave""";3001112233;03/01;1990;"Prefiere; floral"');
});

test('cors permite vercel y bloquea otros origenes', async () => {
  const app = nueva();
  const ok = await request(app).options('/api/clientes').set('Origin', 'https://x.vercel.app').set('Access-Control-Request-Method', 'POST');
  assert.equal(ok.headers['access-control-allow-origin'], 'https://x.vercel.app');
  assert.match(ok.headers['access-control-allow-headers'], /Authorization/);
  const no = await request(app).get('/api/salud').set('Origin', 'https://evil.com');
  assert.equal(no.headers['access-control-allow-origin'], undefined);
  const truco = await request(app).get('/api/salud').set('Origin', 'https://evil.com/.vercel.app');
  assert.equal(truco.headers['access-control-allow-origin'], undefined);
});
