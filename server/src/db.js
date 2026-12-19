import { DatabaseSync } from 'node:sqlite';

export function abrirDb(ruta) {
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
      actualizado TEXT NOT NULL
    );
  `);
  return db;
}
