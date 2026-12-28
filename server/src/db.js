import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './usuarios.js';

// Un mismo teléfono puede ser de hasta 3 clientes (familia que comparte celular),
// por eso la columna ya no es única; el límite lo revisa clientes.js.
const TABLA_CLIENTES = `(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL,
      telefono TEXT NOT NULL,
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
    )`;
const COLUMNAS = 'id, nombre, telefono, dia, mes, anio, notas, creado, actualizado, creado_por, autoriza, autoriza_fecha, autoriza_por';

/** Bases de antes: quita la regla de teléfono único, con copia previa en backups/. */
function permitirTelefonoCompartido(db, ruta) {
  const { sql } = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'clientes'").get();
  if (!/telefono\s+TEXT\s+NOT\s+NULL\s+UNIQUE/i.test(sql)) return;
  if (ruta !== ':memory:') {
    const dir = path.join(path.dirname(ruta), 'backups');
    fs.mkdirSync(dir, { recursive: true });
    const copia = path.join(dir, 'antes-telefono-compartido.db');
    fs.rmSync(copia, { force: true });
    db.prepare('VACUUM INTO ?').run(copia);
  }
  const secuencia = db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'clientes'").get()?.seq;
  db.exec('BEGIN');
  try {
    db.exec(`CREATE TABLE clientes_nueva ${TABLA_CLIENTES};
      INSERT INTO clientes_nueva (${COLUMNAS}) SELECT ${COLUMNAS} FROM clientes;
      DROP TABLE clientes;
      ALTER TABLE clientes_nueva RENAME TO clientes;`);
    // Los clientes borrados no devuelven su número de id
    if (secuencia != null) db.prepare("UPDATE sqlite_sequence SET seq = MAX(seq, ?) WHERE name = 'clientes'").run(secuencia);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export function abrirDb(ruta, { passwordAdmin } = {}) {
  const db = new DatabaseSync(ruta);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS clientes ${TABLA_CLIENTES};
    CREATE TABLE IF NOT EXISTS usuarios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL,
      usuario TEXT NOT NULL UNIQUE,
      hash TEXT NOT NULL,
      rol TEXT NOT NULL CHECK (rol IN ('admin', 'vendedor')),
      activo INTEGER NOT NULL DEFAULT 1,
      creado TEXT NOT NULL
    );
  `);

  // Migración: bases creadas antes de existir los vendedores.
  const columnas = db.prepare('PRAGMA table_info(clientes)').all().map((c) => c.name);
  for (const [col, tipo] of [['creado_por', 'INTEGER'], ['autoriza', 'INTEGER'], ['autoriza_fecha', 'TEXT'], ['autoriza_por', 'INTEGER']]) {
    if (!columnas.includes(col)) db.exec(`ALTER TABLE clientes ADD COLUMN ${col} ${tipo}`);
  }
  permitirTelefonoCompartido(db, ruta);
  db.exec('CREATE INDEX IF NOT EXISTS clientes_telefono ON clientes (telefono)');

  // Primer arranque: crea el administrador con la contraseña de siempre.
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM usuarios').get();
  if (n === 0 && passwordAdmin) {
    const res = db.prepare(`INSERT INTO usuarios (nombre, usuario, hash, rol, activo, creado)
      VALUES ('Administrador', 'admin', ?, 'admin', 1, ?)`).run(hashPassword(passwordAdmin), new Date().toISOString());
    db.prepare('UPDATE clientes SET creado_por = ? WHERE creado_por IS NULL').run(Number(res.lastInsertRowid));
  }
  return db;
}
