import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { abrirDb } from '../src/db.js';
import { crearApp } from '../src/app.js';
import { crearToken, leerToken } from '../src/auth.js';

const SECRET = 's'.repeat(64);
const nueva = () => crearApp({ db: abrirDb(':memory:', { passwordAdmin: 'clave-salma' }), secret: SECRET, origenes: ['https://*.vercel.app', 'https://207-180-243-127.sslip.io'] });

async function login(app, usuario = 'admin', password = 'clave-salma') {
  const r = await request(app).post('/api/login').send({ usuario, password });
  return { Authorization: `Bearer ${r.body.token}` };
}
async function conVendedor(app) {
  const admin = await login(app);
  const v = await request(app).post('/api/usuarios').set(admin).send({ nombre: 'Laura', usuario: 'laura', password: 'laura1234' });
  return { admin, vendedor: await login(app, 'laura', 'laura1234'), laura: v.body };
}
const cliente = { nombre: 'Ana', telefono: '3001234567', dia: 5, mes: 6, autoriza: 'si' };
const hoyCsv = () => new Date().toLocaleDateString('es-CO', { timeZone: 'America/Bogota', day: '2-digit', month: '2-digit', year: 'numeric' });

test('salud responde sin login', async () => {
  const r = await request(nueva()).get('/api/salud');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true });
});

test('login correcto, incorrecto y normaliza el usuario', async () => {
  const app = nueva();
  const ok = await request(app).post('/api/login').send({ usuario: '  Admin ', password: 'clave-salma' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.usuario.rol, 'admin');
  assert.equal(ok.body.usuario.usuario, 'admin');
  assert.equal(typeof leerToken(ok.body.token, SECRET, Date.now()), 'number');
  const mal = await request(app).post('/api/login').send({ usuario: 'admin', password: 'otra' });
  assert.equal(mal.status, 401);
  assert.equal(mal.body.error, 'Usuario o contraseña incorrectos');
});

test('el intento 11 fallido da 429', async () => {
  const app = nueva();
  for (let i = 0; i < 10; i++) {
    assert.equal((await request(app).post('/api/login').send({ usuario: 'admin', password: 'x' })).status, 401);
  }
  const r = await request(app).post('/api/login').send({ usuario: 'admin', password: 'clave-salma' });
  assert.equal(r.status, 429);
});

test('sin token, token alterado o vencido da 401', async () => {
  const app = nueva();
  assert.equal((await request(app).get('/api/clientes')).status, 401);
  const { Authorization } = await login(app);
  const t = Authorization.slice(7);
  const alterado = t.slice(0, -2) + (t.endsWith('AA') ? 'BB' : 'AA');
  assert.equal((await request(app).get('/api/clientes').set('Authorization', `Bearer ${alterado}`)).status, 401);
  const viejo = crearToken(SECRET, Date.now() - 31 * 24 * 3600 * 1000, 1);
  assert.equal(leerToken(viejo, SECRET, Date.now()), null);
  assert.equal((await request(app).get('/api/clientes').set('Authorization', `Bearer ${viejo}`)).status, 401);
  assert.equal(leerToken(crearToken(SECRET, Date.now(), 1), 'otro', Date.now()), null);
  const inexistente = crearToken(SECRET, Date.now(), 999);
  assert.equal((await request(app).get('/api/clientes').set('Authorization', `Bearer ${inexistente}`)).status, 401);
});

test('yo devuelve el usuario de la sesion', async () => {
  const app = nueva();
  const { vendedor } = await conVendedor(app);
  const r = await request(app).get('/api/yo').set(vendedor);
  assert.equal(r.status, 200);
  assert.deepEqual({ nombre: r.body.nombre, usuario: r.body.usuario, rol: r.body.rol }, { nombre: 'Laura', usuario: 'laura', rol: 'vendedor' });
  assert.equal('hash' in r.body, false);
});

test('crud de clientes y quien lo registro', async () => {
  const app = nueva();
  const { admin, vendedor } = await conVendedor(app);
  const c = await request(app).post('/api/clientes').set(vendedor).send(cliente);
  assert.equal(c.status, 201);
  assert.equal(c.body.registrado_por, 'Laura');
  const l = await request(app).get('/api/clientes').set(admin);
  assert.equal(l.body.length, 1);
  assert.equal(l.body[0].registrado_por, 'Laura');
  const u = await request(app).put(`/api/clientes/${c.body.id}`).set(vendedor).send({ ...cliente, nombre: 'Ana María' });
  assert.equal(u.status, 200);
  assert.equal(u.body.nombre, 'Ana María');
  assert.equal(u.body.registrado_por, 'Laura');
  assert.equal((await request(app).delete(`/api/clientes/${c.body.id}`).set(admin)).status, 204);
  assert.equal((await request(app).delete(`/api/clientes/${c.body.id}`).set(admin)).status, 404);
  assert.equal((await request(app).put('/api/clientes/999').set(admin).send(cliente)).status, 404);
});

test('cliente nuevo exige autorizacion', async () => {
  const app = nueva();
  const auth = await login(app);
  const sin = await request(app).post('/api/clientes').set(auth).send({ ...cliente, autoriza: undefined });
  assert.equal(sin.status, 400);
  assert.equal(sin.body.error, 'Indica si el cliente autoriza el tratamiento de datos');
  const si = await request(app).post('/api/clientes').set(auth).send(cliente);
  assert.equal(si.status, 201);
  assert.equal(si.body.autoriza, 1);
  assert.equal(si.body.autoriza_por_nombre, 'Administrador');
  const edit = await request(app).put(`/api/clientes/${si.body.id}`).set(auth).send({ ...cliente, autoriza: undefined, nombre: 'Ana B' });
  assert.equal(edit.status, 200);
  assert.equal(edit.body.autoriza, 1);
});

test('vendedor no puede acciones de admin', async () => {
  const app = nueva();
  const { admin, vendedor, laura } = await conVendedor(app);
  const c = await request(app).post('/api/clientes').set(admin).send(cliente);
  const prohibidos = [
    request(app).delete(`/api/clientes/${c.body.id}`).set(vendedor),
    request(app).get('/api/clientes/export.csv').set(vendedor),
    request(app).get('/api/usuarios').set(vendedor),
    request(app).post('/api/usuarios').set(vendedor).send({ nombre: 'X', usuario: 'xxx', password: 'xxxx1234' }),
    request(app).put(`/api/usuarios/${laura.id}`).set(vendedor).send({ password: 'otra12345' }),
  ];
  for (const r of await Promise.all(prohibidos)) {
    assert.equal(r.status, 403);
    assert.equal(r.body.error, 'Solo el administrador puede hacer esto');
  }
  assert.equal((await request(app).get('/api/clientes').set(admin)).body.length, 1);
});

test('administrar vendedores', async () => {
  const app = nueva();
  const admin = await login(app);
  const v = await request(app).post('/api/usuarios').set(admin).send({ nombre: 'Laura', usuario: 'Laura', password: 'laura1234' });
  assert.equal(v.status, 201);
  assert.equal(v.body.usuario, 'laura');
  assert.equal(v.body.rol, 'vendedor');
  assert.equal('hash' in v.body, false);
  const dup = await request(app).post('/api/usuarios').set(admin).send({ nombre: 'Otra', usuario: 'laura', password: 'laura1234' });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error, 'Ya existe ese usuario');
  const bad = await request(app).post('/api/usuarios').set(admin).send({ nombre: 'Otra', usuario: 'otra', password: 'corta' });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error, 'La contraseña debe tener al menos 8 caracteres');
  const lista = await request(app).get('/api/usuarios').set(admin);
  assert.deepEqual(lista.body.map((u) => u.usuario), ['admin', 'laura']);
  const pw = await request(app).put(`/api/usuarios/${v.body.id}`).set(admin).send({ password: 'nueva-clave' });
  assert.equal(pw.status, 200);
  assert.equal((await request(app).post('/api/login').send({ usuario: 'laura', password: 'nueva-clave' })).status, 200);
  assert.equal((await request(app).put('/api/usuarios/999').set(admin).send({ activo: false })).status, 404);
  assert.equal((await request(app).put(`/api/usuarios/${v.body.id}`).set(admin).send({ password: 'x' })).status, 400);
});

test('no se puede desactivar al administrador', async () => {
  const app = nueva();
  const admin = await login(app);
  const yo = (await request(app).get('/api/yo').set(admin)).body;
  const r = await request(app).put(`/api/usuarios/${yo.id}`).set(admin).send({ activo: false });
  assert.equal(r.status, 400);
  assert.equal(r.body.error, 'No puedes desactivar al administrador');
  assert.equal((await request(app).get('/api/yo').set(admin)).status, 200);
});

test('vendedor desactivado pierde acceso', async () => {
  const app = nueva();
  const { admin, vendedor, laura } = await conVendedor(app);
  assert.equal((await request(app).get('/api/clientes').set(vendedor)).status, 200);
  const r = await request(app).put(`/api/usuarios/${laura.id}`).set(admin).send({ activo: false });
  assert.equal(r.body.activo, 0);
  assert.equal((await request(app).get('/api/clientes').set(vendedor)).status, 401);
  assert.equal((await request(app).post('/api/login').send({ usuario: 'laura', password: 'laura1234' })).status, 401);
  await request(app).put(`/api/usuarios/${laura.id}`).set(admin).send({ activo: true });
  assert.equal((await request(app).post('/api/login').send({ usuario: 'laura', password: 'laura1234' })).status, 200);
});

test('errores 400 y 409 de clientes', async () => {
  const app = nueva();
  const auth = await login(app);
  const bad = await request(app).post('/api/clientes').set(auth).send({ ...cliente, mes: 13 });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error, 'El mes no es válido');
  await request(app).post('/api/clientes').set(auth).send(cliente);
  const dup = await request(app).post('/api/clientes').set(auth).send({ ...cliente, telefono: '300-123-4567' });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error, 'Ya existe un cliente con ese nombre y teléfono');
  for (const nombre of ['Hermana', 'Mamá']) {
    assert.equal((await request(app).post('/api/clientes').set(auth).send({ ...cliente, nombre })).status, 201);
  }
  const cuarto = await request(app).post('/api/clientes').set(auth).send({ ...cliente, nombre: 'Prima' });
  assert.equal(cuarto.status, 409);
  assert.equal(cuarto.body.error, 'Ese teléfono ya tiene 3 clientes registrados');
});

test('export csv', async () => {
  const app = nueva();
  const { admin, vendedor } = await conVendedor(app);
  await request(app).post('/api/clientes').set(vendedor).send({ nombre: 'Ñandú "el ave"', telefono: '3001112233', dia: 3, mes: 1, anio: 1990, notas: 'Prefiere; floral', autoriza: 'si' });
  await request(app).post('/api/clientes').set(admin).send({ nombre: '=cmd', telefono: '3004445566', dia: 25, mes: 12, autoriza: 'no' });
  const r = await request(app).get('/api/clientes/export.csv').set(admin).buffer(true).parse((res, cb) => {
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
  assert.equal(lineas[0], 'Nombre;Teléfono;Cumpleaños;Año;Notas;Registrado por;Autoriza mensajes;Fecha autorización');
  assert.equal(lineas[1], `'=cmd;3004445566;25/12;;;Administrador;No;${hoyCsv()}`);
  assert.equal(lineas[2], `"Ñandú ""el ave""";3001112233;03/01;1990;"Prefiere; floral";Laura;Sí;${hoyCsv()}`);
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
