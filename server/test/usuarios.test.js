import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { abrirDb } from '../src/db.js';
import { repo, validarCliente } from '../src/clientes.js';
import { hashPassword, verificarPassword, validarUsuarioNuevo, repoUsuarios, restablecerAdmin } from '../src/usuarios.js';

const nuevo = { nombre: 'Laura Gómez', usuario: 'laura', password: 'clave1234' };

test('hash y verificacion de contraseña', () => {
  const h = hashPassword('clave1234');
  assert.match(h, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
  assert.notEqual(hashPassword('clave1234'), h);
  assert.equal(verificarPassword('clave1234', h), true);
  assert.equal(verificarPassword('otra-clave', h), false);
  assert.equal(verificarPassword('clave1234', 'basura'), false);
});

test('validacion de usuario nuevo', () => {
  assert.deepEqual(validarUsuarioNuevo({ nombre: '  Laura  Gómez ', usuario: ' Laura ', password: 'clave1234' }),
    { ok: true, valor: { nombre: 'Laura Gómez', usuario: 'laura', password: 'clave1234' } });
  const casos = [
    [{ ...nuevo, nombre: ' ' }, 'El nombre es obligatorio'],
    [{ ...nuevo, usuario: 'la' }, 'El usuario debe tener entre 3 y 30 caracteres: letras, números, punto, guion o guion bajo'],
    [{ ...nuevo, usuario: 'la ura' }, 'El usuario debe tener entre 3 y 30 caracteres: letras, números, punto, guion o guion bajo'],
    [{ ...nuevo, password: 'corta' }, 'La contraseña debe tener al menos 8 caracteres'],
  ];
  for (const [input, error] of casos) assert.deepEqual(validarUsuarioNuevo(input), { ok: false, error });
});

test('crear, duplicar, autenticar y desactivar', () => {
  const db = abrirDb(':memory:', { passwordAdmin: 'admin-clave' });
  const u = repoUsuarios(db);
  const laura = u.crear(validarUsuarioNuevo(nuevo).valor);
  assert.deepEqual({ ...laura, id: 0, creado: '' }, { id: 0, nombre: 'Laura Gómez', usuario: 'laura', rol: 'vendedor', activo: 1, creado: '' });
  assert.equal('hash' in laura, false);
  assert.throws(() => u.crear(validarUsuarioNuevo({ ...nuevo, usuario: 'LAURA' }).valor), (e) => e.code === 'DUPLICADO' && e.message === 'Ya existe ese usuario');
  assert.equal(u.autenticar('laura', 'clave1234').id, laura.id);
  assert.equal(u.autenticar('laura', 'mala-clave'), null);
  assert.equal(u.autenticar('nadie', 'clave1234'), null);
  assert.equal(u.actualizar(laura.id, { activo: false }).activo, 0);
  assert.equal(u.autenticar('laura', 'clave1234'), null);
  u.actualizar(laura.id, { activo: true, password: 'nueva-clave', nombre: 'Laura G.' });
  assert.equal(u.autenticar('laura', 'nueva-clave').nombre, 'Laura G.');
  assert.equal(u.actualizar(999, { activo: true }), null);
  assert.deepEqual(u.listar().map((x) => x.usuario), ['admin', 'laura']);
  assert.ok(u.listar().every((x) => !('hash' in x)));
});

test('admin inicial solo si no hay usuarios', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'usr-'));
  const ruta = path.join(dir, 'c.db');
  let u = repoUsuarios(abrirDb(ruta, { passwordAdmin: 'primera-clave' }));
  assert.equal(u.autenticar('admin', 'primera-clave').rol, 'admin');
  u = repoUsuarios(abrirDb(ruta, { passwordAdmin: 'otra-clave' }));
  assert.equal(u.listar().length, 1);
  assert.equal(u.autenticar('admin', 'primera-clave').nombre, 'Administrador');
  assert.equal(u.autenticar('admin', 'otra-clave'), null);
});

test('migra base existente', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mig-'));
  const ruta = path.join(dir, 'c.db');
  const vieja = new DatabaseSync(ruta);
  vieja.exec(`CREATE TABLE clientes (id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT NOT NULL, telefono TEXT NOT NULL UNIQUE,
    dia INTEGER NOT NULL, mes INTEGER NOT NULL, anio INTEGER, notas TEXT NOT NULL DEFAULT '', creado TEXT NOT NULL, actualizado TEXT NOT NULL);
    INSERT INTO clientes (nombre, telefono, dia, mes, notas, creado, actualizado) VALUES ('Ana', '3001234567', 1, 2, '', 'x', 'x');`);
  vieja.close();
  const db = abrirDb(ruta, { passwordAdmin: 'admin-clave' });
  const [ana] = repo(db).listar();
  assert.equal(ana.nombre, 'Ana');
  assert.equal(ana.registrado_por, 'Administrador');
});

test('cliente nuevo guarda quien lo registro', () => {
  const db = abrirDb(':memory:', { passwordAdmin: 'admin-clave' });
  const laura = repoUsuarios(db).crear(validarUsuarioNuevo(nuevo).valor);
  const c = repo(db).crear(validarCliente({ nombre: 'Bea', telefono: '3110000000', dia: 1, mes: 1 }).valor, laura.id);
  assert.equal(c.registrado_por, 'Laura Gómez');
  assert.equal(repo(db).obtener(c.id).creado_por, laura.id);
});

test('restablecer la contraseña del administrador', () => {
  const db = abrirDb(':memory:', { passwordAdmin: 'clave-vieja' });
  const usuarios = repoUsuarios(db);
  assert.throws(() => restablecerAdmin(db, 'corta'), /al menos 8 caracteres/);
  restablecerAdmin(db, 'clave-nueva');
  assert.equal(usuarios.autenticar('admin', 'clave-vieja'), null);
  assert.equal(usuarios.autenticar('admin', 'clave-nueva').rol, 'admin');
});

test('restablecer crea el administrador si no existe', () => {
  const db = abrirDb(':memory:');
  restablecerAdmin(db, 'clave-nueva');
  assert.equal(repoUsuarios(db).autenticar('admin', 'clave-nueva').rol, 'admin');
});

test('migra columnas de autorizacion', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mig-'));
  const ruta = path.join(dir, 'c.db');
  const vieja = new DatabaseSync(ruta);
  vieja.exec(`CREATE TABLE clientes (id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT NOT NULL, telefono TEXT NOT NULL UNIQUE,
    dia INTEGER NOT NULL, mes INTEGER NOT NULL, anio INTEGER, notas TEXT NOT NULL DEFAULT '', creado TEXT NOT NULL, actualizado TEXT NOT NULL,
    creado_por INTEGER);
    INSERT INTO clientes (nombre, telefono, dia, mes, notas, creado, actualizado) VALUES ('Ana', '3001234567', 1, 2, '', 'x', 'x');`);
  vieja.close();
  const [ana] = repo(abrirDb(ruta, { passwordAdmin: 'admin-clave' })).listar();
  assert.equal(ana.autoriza, null);
  assert.equal(ana.autoriza_fecha, null);
  assert.equal(ana.autoriza_por_nombre, null);
});
