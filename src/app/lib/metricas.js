'use client';

/**
 * El embudo de la tienda desde el navegador: cada paso cuenta una vez por
 * navegador al dia (Ciudad de Mexico). Sin cookies ni identificadores; el
 * candado del dia vive en localStorage y solo dice "ya se conto".
 *
 *   medir('visita')   cualquier pagina publica (layout-client.jsx)
 *   medir('carrito')  al agregar algo (shopping-context.jsx)
 *   medir('pago')     al abrir el pago con productos (checkout.jsx)
 *
 * Las cuentas de empleado no cuentan: su navegacion no es trafico.
 */
import { getStorageValue } from '@/app/lib/storage-values';

const PREFIJO = 'rfx-embudo-';
const DIA = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' });
const enviadosAhora = new Set();

const esEmpleado = () => {
  try {
    const sesion = getStorageValue('CognitoUserSession');
    const usuario = sesion?.idToken?.payload?.['cognito:username'];
    return Number(getStorageValue(`user_${usuario}`)?.empleado) === 1;
  } catch {
    return false;
  }
};

export function medir(evento) {
  if (typeof window === 'undefined' || esEmpleado()) return;
  const hoy = DIA.format(new Date());
  const clave = `${PREFIJO}${evento}-${hoy}`;
  if (enviadosAhora.has(clave)) return;
  enviadosAhora.add(clave);
  try {
    if (localStorage.getItem(clave)) return;
    localStorage.setItem(clave, '1');
    // Los candados de otros dias ya no sirven.
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIJO) && !k.endsWith(hoy)) localStorage.removeItem(k);
    }
  } catch {
    // Sin almacenamiento cuenta una vez por carga de pagina.
  }

  const cuerpo = JSON.stringify({ e: evento });
  try {
    if (navigator.sendBeacon?.('/api/metricas', new Blob([cuerpo], { type: 'application/json' }))) return;
  } catch {
    // sigue con fetch
  }
  fetch('/api/metricas', {
    method: 'POST', body: cuerpo, keepalive: true, headers: { 'Content-Type': 'application/json' },
  }).catch(() => {});
}
