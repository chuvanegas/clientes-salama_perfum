import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { abrirDb } from '../src/db.js';
import { repo, validarCliente } from '../src/clientes.js';
import { hacerRespaldo, rotarRespaldos } from '../src/backup.js';

test('hace respaldo legible con la fecha', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'resp-'));
  const db = abrirDb(path.join(dir, 'clientes.db'));
  repo(db).crear(validarCliente({ nombre: 'Ana', telefono: '3001234567', dia: 1, mes: 1 }).valor);
  const ruta = hacerRespaldo(db, path.join(dir, 'backups'), new Date(2026, 11, 19, 10));
  assert.equal(path.basename(ruta), 'clientes-2026-12-19.db');
  assert.equal(repo(abrirDb(ruta)).listar()[0].nombre, 'Ana');
  // repetir el mismo dia reemplaza el archivo sin fallar
  assert.equal(hacerRespaldo(db, path.join(dir, 'backups'), new Date(2026, 11, 19, 18)), ruta);
});

test('rotacion conserva los 14 mas recientes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rot-'));
  for (let d = 1; d <= 20; d++) fs.writeFileSync(path.join(dir, `clientes-2026-01-${String(d).padStart(2, '0')}.db`), '');
  fs.writeFileSync(path.join(dir, 'otro-archivo.txt'), '');
  rotarRespaldos(dir, 14);
  const quedan = fs.readdirSync(dir).sort();
  assert.equal(quedan.length, 15);
  assert.ok(quedan.includes('otro-archivo.txt'));
  assert.ok(!quedan.includes('clientes-2026-01-06.db'));
  assert.ok(quedan.includes('clientes-2026-01-07.db'));
});
