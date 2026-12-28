import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abrirDb } from '../src/db.js';
import { validarCliente, repo } from '../src/clientes.js';
import { repoUsuarios } from '../src/usuarios.js';

const base = { nombre: 'Ana Pérez', telefono: '3001234567', dia: 15, mes: 3 };

test('cliente valido pasa y normaliza campos', () => {
  const r = validarCliente({ ...base, nombre: '  Ana Pérez  ', telefono: '+57 300 123-4567', anio: '1990', notas: 'Le gusta Chanel' });
  assert.equal(r.ok, true);
  assert.deepEqual(r.valor, { nombre: 'Ana Pérez', telefono: '3001234567', dia: 15, mes: 3, anio: 1990, notas: 'Le gusta Chanel', autoriza: null });
});

test('anio y notas son opcionales', () => {
  const r = validarCliente({ ...base, anio: '' });
  assert.equal(r.ok, true);
  assert.equal(r.valor.anio, null);
  assert.equal(r.valor.notas, '');
});

test('errores de validacion en español', () => {
  const casos = [
    [{ ...base, nombre: '   ' }, 'El nombre es obligatorio'],
    [{ ...base, nombre: 'x'.repeat(101) }, 'El nombre es demasiado largo'],
    [{ ...base, telefono: '' }, 'El teléfono debe tener entre 7 y 15 dígitos'],
    [{ ...base, telefono: '123' }, 'El teléfono debe tener entre 7 y 15 dígitos'],
    [{ ...base, mes: 13 }, 'El mes no es válido'],
    [{ ...base, mes: undefined }, 'El mes no es válido'],
    [{ ...base, dia: 0 }, 'El día no es válido para ese mes'],
    [{ ...base, dia: 31, mes: 4 }, 'El día no es válido para ese mes'],
    [{ ...base, dia: 30, mes: 2 }, 'El día no es válido para ese mes'],
    [{ ...base, anio: 1899 }, 'El año no es válido'],
    [{ ...base, anio: new Date().getFullYear() + 1 }, 'El año no es válido'],
    [{ ...base, notas: 'n'.repeat(501) }, 'Las notas son demasiado largas'],
  ];
  for (const [input, error] of casos) {
    assert.deepEqual(validarCliente(input), { ok: false, error }, JSON.stringify(input));
  }
});

test('29 de febrero es valido', () => {
  assert.equal(validarCliente({ ...base, dia: 29, mes: 2 }).ok, true);
});

test('29 de febrero con año no bisiesto no es valido', () => {
  assert.deepEqual(validarCliente({ ...base, dia: 29, mes: 2, anio: 1991 }), { ok: false, error: 'El día no es válido para ese mes' });
});

test('normaliza telefono y detecta duplicado con formato distinto', () => {
  const r = repo(abrirDb(':memory:'));
  r.crear(validarCliente({ ...base, telefono: '300 123-4567' }).valor);
  assert.throws(() => r.crear(validarCliente({ ...base, telefono: '3001234567' }).valor),
    (e) => e.code === 'DUPLICADO' && e.message === 'Ya existe un cliente con ese nombre y teléfono');
});

test('hasta 3 clientes con nombres distintos comparten el mismo telefono', () => {
  const r = repo(abrirDb(':memory:'));
  for (const nombre of ['Ana Pérez', 'Beatriz Pérez', 'Carla Pérez']) r.crear(validarCliente({ ...base, nombre }).valor);
  assert.equal(r.listar().filter((c) => c.telefono === '3001234567').length, 3);
  assert.throws(() => r.crear(validarCliente({ ...base, nombre: 'Diana Pérez' }).valor),
    (e) => e.code === 'LIMITE' && e.message === 'Ese teléfono ya tiene 3 clientes registrados');
});

test('mismo nombre con otras mayusculas, tildes o espacios sigue siendo duplicado', () => {
  const r = repo(abrirDb(':memory:'));
  r.crear(validarCliente(base).valor);
  assert.throws(() => r.crear(validarCliente({ ...base, nombre: '  ana   PEREZ ' }).valor), (e) => e.code === 'DUPLICADO');
});

test('editar un cliente sin cambiar su telefono no lo cuenta dos veces', () => {
  const r = repo(abrirDb(':memory:'));
  const [a] = ['Ana Pérez', 'Beatriz Pérez', 'Carla Pérez'].map((nombre) => r.crear(validarCliente({ ...base, nombre }).valor));
  const act = r.actualizar(a.id, validarCliente({ ...base, nombre: 'Ana María Pérez', notas: 'nueva' }).valor);
  assert.equal(act.nombre, 'Ana María Pérez');
  assert.throws(() => r.actualizar(a.id, validarCliente({ ...base, nombre: 'Beatriz Pérez' }).valor), (e) => e.code === 'DUPLICADO');
});

test('cambiar a un telefono que ya tiene 3 clientes no se permite', () => {
  const r = repo(abrirDb(':memory:'));
  for (const nombre of ['Ana Pérez', 'Beatriz Pérez', 'Carla Pérez']) r.crear(validarCliente({ ...base, nombre }).valor);
  const d = r.crear(validarCliente({ ...base, nombre: 'Diana Pérez', telefono: '3110000000' }).valor);
  assert.throws(() => r.actualizar(d.id, validarCliente({ ...base, nombre: 'Diana Pérez' }).valor), (e) => e.code === 'LIMITE');
  assert.equal(r.obtener(d.id).telefono, '3110000000');
});

test('crud del repositorio', () => {
  const r = repo(abrirDb(':memory:'));
  const c = r.crear(validarCliente(base).valor);
  assert.equal(typeof c.id, 'number');
  assert.equal(c.nombre, 'Ana Pérez');
  assert.ok(c.creado);
  const b = r.crear(validarCliente({ ...base, nombre: 'Beatriz', telefono: '3110000000' }).valor);
  r.crear(validarCliente({ ...base, nombre: 'ángela', telefono: '3120000000' }).valor);
  assert.deepEqual(r.listar().map((x) => x.nombre), ['Ana Pérez', 'ángela', 'Beatriz']);
  const act = r.actualizar(b.id, validarCliente({ ...base, nombre: 'Beatriz Gómez', telefono: '3110000000' }).valor);
  assert.equal(act.nombre, 'Beatriz Gómez');
  assert.equal(r.obtener(b.id).nombre, 'Beatriz Gómez');
  assert.equal(r.actualizar(9999, validarCliente(base).valor), null);
  assert.equal(r.borrar(b.id), true);
  assert.equal(r.borrar(b.id), false);
  assert.equal(r.obtener(b.id), null);
});

test('actualizar a un telefono de otro cliente es duplicado', () => {
  const r = repo(abrirDb(':memory:'));
  r.crear(validarCliente(base).valor);
  const b = r.crear(validarCliente({ ...base, telefono: '3110000000' }).valor);
  assert.throws(() => r.actualizar(b.id, validarCliente(base).valor), (e) => e.code === 'DUPLICADO');
});

test('el mismo celular con y sin +57 es duplicado', () => {
  const r = repo(abrirDb(':memory:'));
  r.crear(validarCliente({ ...base, telefono: '+57 300 123 4567' }).valor);
  assert.throws(() => r.crear(validarCliente({ ...base, telefono: '300 123 4567' }).valor), (e) => e.code === 'DUPLICADO');
});

test('numeros de otros paises se guardan completos', () => {
  assert.equal(validarCliente({ ...base, telefono: '+1 305 555 1234' }).valor.telefono, '13055551234');
});

test('autorizacion se normaliza', () => {
  const v = (autoriza) => validarCliente({ ...base, autoriza }).valor.autoriza;
  assert.equal(v('si'), true);
  assert.equal(v('no'), false);
  assert.equal(v(true), true);
  assert.equal(v(false), false);
  assert.equal(v(1), true);
  assert.equal(v(0), false);
  assert.equal(v(undefined), null);
  assert.equal(v(''), null);
  assert.equal(v('quizas'), null);
});

test('la fecha solo cambia si cambia la respuesta', () => {
  const db = abrirDb(':memory:', { passwordAdmin: 'admin-clave' });
  const usuarios = repoUsuarios(db);
  const admin = usuarios.autenticar('admin', 'admin-clave');
  const laura = usuarios.crear({ nombre: 'Laura Gómez', usuario: 'laura', password: 'laura1234' });
  const r = repo(db);
  const c = r.crear(validarCliente({ ...base, autoriza: 'si' }).valor, admin.id);
  assert.equal(c.autoriza, 1);
  assert.equal(c.autoriza_por, admin.id);
  assert.equal(c.autoriza_por_nombre, 'Administrador');
  assert.ok(c.autoriza_fecha);
  db.prepare('UPDATE clientes SET autoriza_fecha = ? WHERE id = ?').run('2020-01-01T00:00:00.000Z', c.id);
  const igual = r.actualizar(c.id, validarCliente({ ...base, nombre: 'Ana María', autoriza: 'si' }).valor, laura.id);
  assert.equal(igual.nombre, 'Ana María');
  assert.equal(igual.autoriza_fecha, '2020-01-01T00:00:00.000Z');
  assert.equal(igual.autoriza_por, admin.id);
  const cambio = r.actualizar(c.id, validarCliente({ ...base, autoriza: 'no' }).valor, laura.id);
  assert.equal(cambio.autoriza, 0);
  assert.equal(cambio.autoriza_por, laura.id);
  assert.equal(cambio.autoriza_por_nombre, 'Laura Gómez');
  assert.notEqual(cambio.autoriza_fecha, '2020-01-01T00:00:00.000Z');
});

test('editar sin respuesta conserva el estado', () => {
  const r = repo(abrirDb(':memory:'));
  const no = r.crear(validarCliente({ ...base, autoriza: 'no' }).valor);
  assert.equal(r.actualizar(no.id, validarCliente(base).valor).autoriza, 0);
  const sin = r.crear(validarCliente({ ...base, telefono: '3110000000' }).valor);
  assert.equal(sin.autoriza, null);
  const sigue = r.actualizar(sin.id, validarCliente({ ...base, telefono: '3110000000' }).valor);
  assert.equal(sigue.autoriza, null);
  assert.equal(sigue.autoriza_fecha, null);
});
