// Restablece la contraseña del usuario "admin". Lee la contraseña nueva de la entrada estándar.
// Uso en el servidor: bash /opt/clientes-salama/deploy/install.sh --nueva-clave
import path from 'node:path';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { restablecerAdmin } from './usuarios.js';

const password = fs.readFileSync(0, 'utf8').replace(/\r?\n$/, '');
const db = new DatabaseSync(path.join(process.env.DATA_DIR ?? '.', 'clientes.db'));
try {
  restablecerAdmin(db, password);
  console.log('Listo: la contraseña del usuario "admin" fue cambiada.');
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
