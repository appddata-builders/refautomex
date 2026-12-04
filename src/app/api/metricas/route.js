/**
 * /api/metricas - el embudo de la tienda (lib/metricas.js lo llama).
 *
 *   POST { e: 'visita' | 'carrito' | 'pago' }   siempre 204 (400 si `e` no existe)
 *
 * Sin sesion: lo manda cualquier visitante. No guarda quien fue, solo suma al
 * dia (lib/metricas-db.js). Los robots y lo que no viene del propio sitio no
 * cuentan; las cuentas de empleado ya no lo mandan desde el navegador.
 */
import { EVENTOS, registrarEvento } from '@/app/lib/metricas-db';
import { fechaTienda } from '@/app/lib/avisos';

export const dynamic = 'force-dynamic';

const ROBOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|headless|lighthouse|pingdom|uptime/i;

const nada = () => new Response(null, { status: 204 });

export async function POST(request) {
  const sitio = request.headers.get('sec-fetch-site');
  if (sitio && sitio !== 'same-origin') return nada();
  if (ROBOT.test(request.headers.get('user-agent') ?? '')) return nada();

  let evento = null;
  try {
    evento = (await request.json())?.e;
  } catch {
    evento = null;
  }
  if (!EVENTOS.includes(evento)) return new Response(null, { status: 400 });

  try {
    await registrarEvento(evento, fechaTienda());
  } catch (error) {
    console.error('[metricas]', error.message);
  }
  return nada();
}
