import path from 'node:path';
import { abrirDb } from './db.js';
import { crearApp } from './app.js';
import { hacerRespaldo, rotarRespaldos } from './backup.js';

const { APP_PASSWORD, APP_SECRET, ALLOWED_ORIGINS = '', DATA_DIR = '/data', PORT = '3000', WEB_DIR } = process.env;
if (!APP_PASSWORD || !APP_SECRET || APP_SECRET.length < 32) {
  console.error('Faltan APP_PASSWORD o APP_SECRET (mínimo 32 caracteres).');
  process.exit(1);
}

// APP_PASSWORD solo se usa para crear la cuenta "admin" la primera vez.
const db = abrirDb(path.join(DATA_DIR, 'clientes.db'), { passwordAdmin: APP_PASSWORD });
const app = crearApp({ db, secret: APP_SECRET, origenes: ALLOWED_ORIGINS.split(','), webDir: WEB_DIR });

const dirRespaldos = path.join(DATA_DIR, 'backups');
function respaldar() {
  try {
    console.log('Respaldo creado:', hacerRespaldo(db, dirRespaldos));
    rotarRespaldos(dirRespaldos, 14);
  } catch (e) {
    console.error('Error al respaldar:', e);
  }
}
respaldar();
setInterval(respaldar, 24 * 3600 * 1000).unref();

app.listen(Number(PORT), () => console.log(`Clientes Salma escuchando en el puerto ${PORT}`));
