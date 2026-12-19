import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './usuarios.js';

export function abrirDb(ruta, { passwordAdmin } = {}) {
  const db = new DatabaseSync(ruta);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS clientes (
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

  // Primer arranque: crea el administrador con la contraseña de siempre.
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM usuarios').get();
  if (n === 0 && passwordAdmin) {
    const res = db.prepare(`INSERT INTO usuarios (nombre, usuario, hash, rol, activo, creado)
      VALUES ('Administrador', 'admin', ?, 'admin', 1, ?)`).run(hashPassword(passwordAdmin), new Date().toISOString());
    db.prepare('UPDATE clientes SET creado_por = ? WHERE creado_por IS NULL').run(Number(res.lastInsertRowid));
  }
  return db;
}
