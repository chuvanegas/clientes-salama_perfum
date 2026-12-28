import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { abrirDb } from '../src/db.js';
import { repo, validarCliente } from '../src/clientes.js';

// Base creada con la versión anterior: el teléfono era único.
function baseVieja(dir) {
  const ruta = path.join(dir, 'clientes.db');
  const db = new DatabaseSync(ruta);
  db.exec(`
    CREATE TABLE clientes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL,
      telefono TEXT NOT NULL UNIQUE,
      dia INTEGER NOT NULL,
      mes INTEGER NOT NULL,
      anio INTEGER,
      notas TEXT NOT NULL DEFAULT '',
      creado TEXT NOT NULL,
      actualizado TEXT NOT NULL,
      creado_por INTEGER,
      autoriza INTEGER,
      autoriza_fecha TEXT,
      autoriza_por INTEGER
    );
    INSERT INTO clientes (nombre, telefono, dia, mes, anio, notas, creado, actualizado, creado_por, autoriza, autoriza_fecha, autoriza_por)
      VALUES ('Ana Pérez', '3001234567', 15, 3, 1990, 'Le gusta Chanel', '2026-12-01T10:00:00.000Z', '2026-12-02T10:00:00.000Z', 1, 1, '2026-12-01T10:00:00.000Z', 1);
    INSERT INTO clientes (nombre, telefono, dia, mes, anio, notas, creado, actualizado)
      VALUES ('Borrada', '3119999999', 1, 1, NULL, '', '2026-12-01T10:00:00.000Z', '2026-12-01T10:00:00.000Z');
    DELETE FROM clientes WHERE nombre = 'Borrada';
  `);
  db.close();
  return ruta;
}

test('una base vieja se migra sin perder clientes y acepta el telefono compartido', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tel-'));
  const ruta = baseVieja(dir);
  const antes = new DatabaseSync(ruta).prepare('SELECT * FROM clientes').all();

  const db = abrirDb(ruta);
  assert.deepEqual(db.prepare('SELECT * FROM clientes').all().map((c) => ({ ...c })), antes.map((c) => ({ ...c })));
  const r = repo(db);
  const hermana = r.crear(validarCliente({ nombre: 'Laura Pérez', telefono: '3001234567', dia: 2, mes: 8 }).valor);
  // El id no reutiliza el del cliente borrado
  assert.equal(hermana.id, 3);
  assert.equal(r.listar().filter((c) => c.telefono === '3001234567').length, 2);
  assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = 'clientes_telefono'").get());

  // Copia de la base tal como estaba antes del cambio, fuera de la rotación diaria
  const copia = path.join(dir, 'backups', 'antes-telefono-compartido.db');
  assert.equal(new DatabaseSync(copia).prepare('SELECT COUNT(*) AS n FROM clientes').get().n, 1);
});

test('abrir la base otra vez no vuelve a migrar ni falla', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tel-'));
  const ruta = baseVieja(dir);
  abrirDb(ruta).close();
  const copia = path.join(dir, 'backups', 'antes-telefono-compartido.db');
  const fecha = fs.statSync(copia).mtimeMs;
  const db = abrirDb(ruta);
  assert.equal(repo(db).listar().length, 1);
  assert.equal(fs.statSync(copia).mtimeMs, fecha);
});

test('una base nueva nace sin el telefono unico', () => {
  const db = abrirDb(':memory:');
  const sql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'clientes'").get().sql;
  assert.doesNotMatch(sql, /UNIQUE/i);
});
