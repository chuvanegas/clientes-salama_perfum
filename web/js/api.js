import { urlApi } from './config.js';

const CLAVE_TOKEN = 'token';
export const token = () => localStorage.getItem(CLAVE_TOKEN);
export const cerrarSesion = () => localStorage.removeItem(CLAVE_TOKEN);

export class ErrorApi extends Error {
  constructor(mensaje, estado) {
    super(mensaje);
    this.estado = estado;
  }
}

async function pedir(ruta, { metodo = 'GET', cuerpo } = {}) {
  let res;
  try {
    res = await fetch(urlApi() + ruta, {
      method: metodo,
      headers: {
        ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
        ...(token() ? { Authorization: `Bearer ${token()}` } : {}),
      },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
  } catch {
    throw new ErrorApi('No hay conexión con el servidor. Revisa tu internet o la dirección del servidor en Ajustes.', 0);
  }
  if (res.status === 401 && ruta !== '/api/login') {
    cerrarSesion();
    window.dispatchEvent(new Event('sesion-vencida'));
  }
  if (!res.ok) {
    const datos = await res.json().catch(() => ({}));
    throw new ErrorApi(datos.error ?? `Error del servidor (${res.status})`, res.status);
  }
  return res;
}

export async function entrar(password) {
  const { token: t } = await (await pedir('/api/login', { metodo: 'POST', cuerpo: { password } })).json();
  localStorage.setItem(CLAVE_TOKEN, t);
}
export const listarClientes = async () => (await pedir('/api/clientes')).json();
export const crearCliente = async (c) => (await pedir('/api/clientes', { metodo: 'POST', cuerpo: c })).json();
export const actualizarCliente = async (id, c) => (await pedir(`/api/clientes/${id}`, { metodo: 'PUT', cuerpo: c })).json();
export const borrarCliente = (id) => pedir(`/api/clientes/${id}`, { metodo: 'DELETE' });
export const descargarCsv = async () => (await pedir('/api/clientes/export.csv')).blob();
