import crypto from 'node:crypto';

export const DURACION_TOKEN_MS = 30 * 24 * 3600 * 1000;

const firmar = (datos, secret) => crypto.createHmac('sha256', secret).update(datos).digest('base64url');

export function crearToken(secret, ahoraMs) {
  const datos = Buffer.from(JSON.stringify({ iat: ahoraMs })).toString('base64url');
  return `${datos}.${firmar(datos, secret)}`;
}

export function verificarToken(token, secret, ahoraMs) {
  if (typeof token !== 'string') return false;
  const [datos, firma, extra] = token.split('.');
  if (!datos || !firma || extra !== undefined) return false;
  const esperada = Buffer.from(firmar(datos, secret));
  const recibida = Buffer.from(firma);
  if (esperada.length !== recibida.length || !crypto.timingSafeEqual(esperada, recibida)) return false;
  try {
    const { iat } = JSON.parse(Buffer.from(datos, 'base64url').toString('utf8'));
    return Number.isFinite(iat) && iat <= ahoraMs + 60_000 && ahoraMs - iat < DURACION_TOKEN_MS;
  } catch {
    return false;
  }
}

export function claveCorrecta(intento, password) {
  const h = (s) => crypto.createHash('sha256').update(String(s ?? '')).digest();
  return crypto.timingSafeEqual(h(intento), h(password));
}

/** Limita intentos fallidos por IP: max fallos en una ventana de tiempo. */
export function limitadorLogin({ max = 10, ventanaMs = 15 * 60 * 1000 } = {}) {
  const fallos = new Map();
  const vigente = (ip, ahora) => {
    const f = fallos.get(ip);
    if (f && ahora - f.inicio > ventanaMs) fallos.delete(ip);
    return fallos.get(ip);
  };
  return {
    bloqueado: (ip, ahora = Date.now()) => (vigente(ip, ahora)?.cuenta ?? 0) >= max,
    fallo(ip, ahora = Date.now()) {
      const f = vigente(ip, ahora) ?? { cuenta: 0, inicio: ahora };
      f.cuenta++;
      fallos.set(ip, f);
    },
    exito: (ip) => fallos.delete(ip),
  };
}
