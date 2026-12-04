/**
 * El embudo de la tienda en linea por dia de la Ciudad de Mexico (tabla
 * `trafico_dia`). Lo alimenta /api/metricas (lib/metricas.js en el navegador)
 * y lo lee el resumen del panel (lib/resumen-panel-db.js). Solo servidor.
 *
 * Son conteos por dia, sin identificar a nadie: cada navegador cuenta una vez
 * al dia por paso (visita, carrito, pago). Lo que compro sale de `venta` (W-).
 */
import { consultar } from '@/app/lib/refautomex-db';

export const EVENTOS = ['visita', 'carrito', 'pago'];

const COLUMNA = { visita: 'visitas', carrito: 'carrito', pago: 'pago' };

// Se crea con la primera visita y tiene que ser identica a `trafico_dia` en
// lib/db/schema.pg.js.
const CREAR_TABLA = `CREATE TABLE IF NOT EXISTS trafico_dia (
  dia date PRIMARY KEY NOT NULL,
  visitas integer DEFAULT 0 NOT NULL,
  carrito integer DEFAULT 0 NOT NULL,
  pago integer DEFAULT 0 NOT NULL
)`;

let tablaLista = null;
const conTabla = () => {
  tablaLista ??= consultar(CREAR_TABLA).catch((error) => {
    tablaLista = null;
    throw error;
  });
  return tablaLista;
};

/** Suma uno al paso `evento` del dia `dia` ('YYYY-MM-DD'). */
export const registrarEvento = async (evento, dia) => {
  const columna = COLUMNA[evento];
  if (!columna) return;
  await conTabla();
  // Una sola sentencia: dos visitas al mismo tiempo no se pisan.
  await consultar(
    `INSERT INTO trafico_dia (dia, ${columna}) VALUES (?::date, 1)
     ON CONFLICT (dia) DO UPDATE SET ${columna} = trafico_dia.${columna} + 1`,
    [dia]
  );
};

/** { 'YYYY-MM-DD': { visitas, carrito, pago } } de `desde` a `hasta`, inclusivo. */
export const leerTrafico = async (desde, hasta) => {
  try {
    const filas = await consultar(
      `SELECT to_char(dia, 'YYYY-MM-DD') AS dia, visitas, carrito, pago
         FROM trafico_dia WHERE dia BETWEEN ?::date AND ?::date`,
      [desde, hasta]
    );
    return Object.fromEntries(filas.map((f) => [f.dia, {
      visitas: Number(f.visitas) || 0,
      carrito: Number(f.carrito) || 0,
      pago: Number(f.pago) || 0,
    }]));
  } catch (error) {
    // Sin visitas todavia no hay tabla: el embudo sale en ceros.
    if (error?.code === '42P01') return {};
    throw error;
  }
};
