/**
 * El Inicio del panel (productivity/home.jsx, /api/resumen). Solo servidor.
 *
 * Mismo tablero que el resumen de ztellarcar, con los datos de refautomex:
 *   - ventas: ultimos 7 dias contra los 7 anteriores, ventas diarias de 30
 *     dias por canal (mostrador T-, tienda en linea W-), margen, embudo de la
 *     tienda, cotizaciones y lo mas vendido. Solo si el perfil ve Estadistico:
 *     son ingresos y margenes, lo mismo que protege ese modulo.
 *   - flujo de pedidos y alertas: lo que pide atencion hoy, segun los modulos
 *     que el perfil ve (las alertas son las de la campana, lib/avisos.js).
 *
 * Un admin ve todas las sucursales o la que escoja; los demas, la suya.
 * Montos en MXN con IVA, como se cobran.
 */
import { consultar } from '@/app/lib/refautomex-db';
import { calcularAvisos, fechaTienda, leerVistos } from '@/app/lib/avisos';
import { leerTrafico } from '@/app/lib/metricas-db';
import { leerPromocionesVigentes } from '@/app/lib/promociones-db';
import { perfilDeCategoria, puedeVer } from '@/app/lib/permisos-menu';

const WEB = 1;
const DIA_MS = 86_400_000;

// La sucursal de una venta. Las de 2024 no la guardaban: la del vendedor, y
// las del sitio (W-) son de WEB, como las registra hoy el webhook de Stripe.
const SUCURSAL_VENTA = `COALESCE(v.idsucursal, CASE WHEN v.folio LIKE 'W%' THEN ${WEB} END, u.idsucursal)`;

// Mismo criterio que Estadistico (estadistico-sql.js): los comodines escritos a
// mano y las REFACCION NUEVA/USADA/PEDIDA no son un producto. Venden mucho y su
// costo de catalogo es simbolico, asi que no entran al margen ni al ranking.
const GENERICO = `p.descripcion ~* '^\\s*(REFACCION\\s+(NUEVA|USADA|PEDIDA)|DISPONI)'`;
const ES_CATALOGO = `NOT (c.concepto_comodin IS NOT NULL OR c.num_parte ~ '^NEW-'
                          OR p.num_parte IS NULL OR COALESCE(${GENERICO}, false))`;

const redondear = (n) => Math.round((Number(n) || 0) * 100) / 100;
const variacion = (actual, previo) => (previo > 0 ? (actual - previo) / previo : null);
const cociente = (a, b) => (b > 0 ? a / b : null);

const consultarOpcional = async (sql, params) => {
  try {
    return await consultar(sql, params);
  } catch (error) {
    if (error?.code === '42P01') return [];
    throw error;
  }
};

/** Las sucursales para el selector del admin. */
const leerSucursales = () =>
  consultar('SELECT idsucursal AS id, sucursal AS nombre FROM sucursal ORDER BY idsucursal');

const leerVentasPorDia = (desde, hasta, sucursal) =>
  consultar(
    `SELECT to_char(v.fecha_venta, 'YYYY-MM-DD') AS dia, (v.folio LIKE 'W%') AS web,
            count(*)::int AS ventas, COALESCE(sum(v.total_venta), 0)::float8 AS monto
       FROM venta v
       LEFT JOIN usuario u ON u.idusuario = v.idusuario
      WHERE v.status = 'A' AND v.fecha_venta BETWEEN ?::date AND ?::date
        AND (?::int IS NULL OR ${SUCURSAL_VENTA} = ?::int)
      GROUP BY 1, 2`,
    [desde, hasta, sucursal, sucursal]
  );

// Un renglon por parte vendida, partido en "esta semana" y "antes". El costo es
// el de la sucursal que vendio (sin IVA, como esta en `detalle`).
const leerRenglones = (desde, hasta, inicioSemana, sucursal) =>
  consultar(
    `WITH costos AS (SELECT num_parte, idsucursal, max(costo) AS costo FROM detalle GROUP BY 1, 2)
     SELECT c.num_parte, (v.fecha_venta >= ?::date) AS semana, (${ES_CATALOGO}) AS catalogo,
            sum(c.cantidad)::int AS piezas, COALESCE(sum(c.monto_venta), 0)::float8 AS monto,
            COALESCE(sum(c.cantidad * co.costo) FILTER (WHERE co.costo > 0), 0)::float8 AS costo,
            COALESCE(sum(c.monto_venta) FILTER (WHERE co.costo > 0), 0)::float8 AS monto_con_costo,
            COALESCE(sum(c.cantidad) FILTER (WHERE co.costo > 0), 0)::int AS piezas_con_costo
       FROM venta v
       JOIN concepto c ON c.idventa::text = v."idVenta"::text
       LEFT JOIN usuario u ON u.idusuario = v.idusuario
       LEFT JOIN producto p ON p.num_parte = c.num_parte
       LEFT JOIN costos co ON co.num_parte = c.num_parte AND co.idsucursal = ${SUCURSAL_VENTA}
      WHERE v.status = 'A' AND c.cantidad > 0 AND v.fecha_venta BETWEEN ?::date AND ?::date
        AND (?::int IS NULL OR ${SUCURSAL_VENTA} = ?::int)
      GROUP BY 1, 2, 3`,
    [inicioSemana, desde, hasta, sucursal, sucursal]
  );

const leerProductos = (partes) =>
  consultar(
    `SELECT p.num_parte, p.descripcion,
            (SELECT i.ruta FROM imagenes i WHERE i.num_parte = p.num_parte ORDER BY i."idImagen" LIMIT 1) AS ruta
       FROM producto p WHERE p.num_parte = ANY(?::text[])`,
    [partes]
  );

const leerCotizaciones = async (hoy, desde, sucursal) => {
  const [fila] = await consultarOpcional(
    `SELECT count(*) FILTER (WHERE estado = 'abierta' AND idventa IS NULL AND vigencia >= ?::date)::int AS abiertas,
            count(*) FILTER (WHERE dia >= ?::date)::int AS creadas,
            count(*) FILTER (WHERE dia >= ?::date AND idventa IS NOT NULL)::int AS vendidas,
            COALESCE(sum(total) FILTER (WHERE dia >= ?::date), 0)::float8 AS monto,
            COALESCE(sum(total) FILTER (WHERE dia >= ?::date AND idventa IS NOT NULL), 0)::float8 AS monto_vendido
       FROM (SELECT *, (creado AT TIME ZONE 'America/Mexico_City')::date AS dia FROM cotizacion
              WHERE (?::int IS NULL OR idsucursal = ?::int)) c`,
    [hoy, desde, desde, desde, desde, sucursal, sucursal]
  );
  return {
    abiertas: fila?.abiertas ?? 0,
    creadas: fila?.creadas ?? 0,
    vendidas: fila?.vendidas ?? 0,
    monto: redondear(fila?.monto),
    montoVendido: redondear(fila?.monto_vendido),
  };
};

// Pedidos de mostrador (tabla `pedidos`): la misma regla que En Sucursal y la
// campana, el pedido es de la sucursal de quien lo vendio.
const leerPedidosSucursal = async (hoy, desde, sucursal) => {
  const [fila] = await consultar(
    `SELECT count(*) FILTER (WHERE p.status = 'P')::int AS por_entregar,
            count(*) FILTER (WHERE p.status = 'P' AND p.f_entrega < ?::date)::int AS vencidos,
            count(*) FILTER (WHERE p.status = 'F' AND p.f_pedido >= ?::date)::int AS entregados
       FROM pedidos p
       JOIN venta v ON p.idventa::text = v."idVenta"::text
       LEFT JOIN usuario u ON u.idusuario = v.idusuario
      WHERE v.folio LIKE 'T%' AND (?::int IS NULL OR u.idsucursal = ?::int)`,
    [hoy, desde, sucursal, sucursal]
  );
  return fila || { por_entregar: 0, vencidos: 0, entregados: 0 };
};

// Pedidos del sitio: `venta.tracking_web` 'P' por surtir, 'F' surtido (lo
// mueve Web (Stripe), api/orders/pedidos.js).
const leerPedidosWeb = async (desde) => {
  const [fila] = await consultar(
    `SELECT count(*) FILTER (WHERE tracking_web = 'P')::int AS por_surtir,
            count(*) FILTER (WHERE tracking_web = 'F' AND fecha_venta >= ?::date)::int AS surtidos
       FROM venta WHERE folio LIKE 'W%'`,
    [desde]
  );
  return fila || { por_surtir: 0, surtidos: 0 };
};

const sumar = (filas, campo) => filas.reduce((n, f) => n + (Number(f[campo]) || 0), 0);

/**
 * El tablero de `usuario` (fila con categoria, idsucursal, idusuario) segun
 * `permisos`. `sucursal` solo la puede escoger un admin (vacio = todas).
 * `ahora` solo se pasa para probar otra fecha.
 */
export const leerResumen = async ({ usuario, permisos, sucursal: pedida = null, ahora = new Date() }) => {
  const perfil = perfilDeCategoria(usuario.categoria);
  const ve = (modulo) => puedeVer(permisos, modulo, perfil);
  const esAdmin = perfil === 'admin';
  // Sin sucursal asignada no ve ninguna: -1 no coincide con nada.
  const sucursal = esAdmin ? (Number(pedida) || null) : (Number(usuario.idsucursal) || -1);

  const hoy = fechaTienda(0, ahora);
  const dias = (n, saltar = 0) => Array.from({ length: n }, (_, i) => fechaTienda(-(saltar + n - 1 - i), ahora));
  const semana = dias(7);
  const previa = dias(7, 7);
  const mes = dias(30);
  const enSemana = new Set(semana);
  const enPrevia = new Set(previa);

  const verVentas = ve('statistics');
  // El embudo es de la tienda en linea: no aplica a una sucursal fisica.
  const verEmbudo = verVentas && (sucursal === null || sucursal === WEB);

  const [sucursales, avisos, cotizaciones, pedidosSucursal, pedidosWeb, promociones] = await Promise.all([
    esAdmin ? leerSucursales() : Promise.resolve([]),
    leerVistos(usuario.idusuario).then((vistos) => calcularAvisos(usuario, permisos, vistos, ahora)),
    ve('quotes') || verVentas ? leerCotizaciones(hoy, mes[0], sucursal) : Promise.resolve(null),
    ve('site') ? leerPedidosSucursal(hoy, mes[0], sucursal) : Promise.resolve(null),
    ve('delivery') ? leerPedidosWeb(mes[0]) : Promise.resolve(null),
    ve('promotions') ? leerPromocionesVigentes() : Promise.resolve(null),
  ]);

  // Flujo de pedidos: de la cotizacion a lo surtido, solo lo que el perfil ve.
  const flujo = [];
  if (ve('quotes') && cotizaciones) {
    flujo.push({ clave: 'quotes', modulo: 'quotes', valor: cotizaciones.abiertas });
  }
  if (pedidosSucursal) {
    flujo.push({ clave: 'branch', modulo: 'site', valor: pedidosSucursal.por_entregar, vencidos: pedidosSucursal.vencidos });
  }
  if (pedidosWeb) {
    flujo.push({ clave: 'web', modulo: 'delivery', valor: pedidosWeb.por_surtir });
  }
  if (pedidosSucursal || pedidosWeb) {
    flujo.push({
      clave: 'done', modulo: null,
      valor: (pedidosSucursal?.entregados ?? 0) + (pedidosWeb?.surtidos ?? 0),
    });
  }

  // Alertas: las de la campana, y las promociones que terminan en menos de 48 h.
  const alertas = avisos.map(({ clave, nivel, modulo, datos }) => ({ clave, nivel, modulo, datos }));
  for (const promocion of promociones || []) {
    const faltan = Date.parse(promocion.fin) - ahora.getTime();
    if (faltan > 0 && faltan < 2 * DIA_MS) {
      alertas.push({ clave: 'promoEnds', nivel: 'info', modulo: 'promotions', datos: { titulo: promocion.titulo } });
    }
  }

  const resumen = {
    hoy,
    perfil,
    sucursal,
    sucursales,
    flujo,
    alertas: alertas.slice(0, 8),
    promociones: promociones ? promociones.length : null,
    ventas: null,
  };
  if (!verVentas) return resumen;

  const [porDia, renglones, trafico] = await Promise.all([
    leerVentasPorDia(mes[0], hoy, sucursal),
    leerRenglones(mes[0], hoy, semana[0], sucursal),
    verEmbudo ? leerTrafico(previa[0], hoy) : Promise.resolve({}),
  ]);

  const diario = mes.map((dia) => {
    const filas = porDia.filter((f) => f.dia === dia);
    const mostrador = filas.find((f) => !f.web);
    const web = filas.find((f) => f.web);
    return {
      dia,
      mostrador: redondear(mostrador?.monto),
      web: redondear(web?.monto),
      ventasMostrador: mostrador?.ventas ?? 0,
      ventasWeb: web?.ventas ?? 0,
    };
  });
  const totales = (conjunto) => {
    const filas = diario.filter((d) => conjunto.has(d.dia));
    const monto = filas.reduce((n, d) => n + d.mostrador + d.web, 0);
    const ventas = filas.reduce((n, d) => n + d.ventasMostrador + d.ventasWeb, 0);
    const web = filas.reduce((n, d) => n + d.ventasWeb, 0);
    return { monto: redondear(monto), ventas, web, ticket: ventas ? monto / ventas : 0 };
  };
  const actual = totales(enSemana);
  const anterior = totales(enPrevia);

  const visitas = (conjunto) => [...conjunto].reduce((n, dia) => n + (trafico[dia]?.visitas ?? 0), 0);
  const visitasSemana = visitas(enSemana);
  const visitasPrevia = visitas(enPrevia);
  const conversion = verEmbudo ? cociente(actual.web, visitasSemana) : null;
  const conversionPrevia = verEmbudo ? cociente(anterior.web, visitasPrevia) : null;

  // Margen bruto de 7 dias sobre lo que tiene costo de catalogo: precio sin IVA
  // contra costo. `cobertura` dice que parte de lo vendido lo respalda.
  const catalogoSemana = renglones.filter((r) => r.semana && r.catalogo);
  const montoConCosto = sumar(catalogoSemana, 'monto_con_costo');
  const costoSemana = sumar(catalogoSemana, 'costo');
  const margen = montoConCosto > 0 ? 1 - costoSemana / (montoConCosto / 1.16) : null;

  // Lo mas vendido de 30 dias: solo catalogo, por monto.
  const porParte = new Map();
  for (const r of renglones.filter((x) => x.catalogo)) {
    const fila = porParte.get(r.num_parte) || { piezas: 0, monto: 0, costo: 0, montoConCosto: 0, piezasConCosto: 0 };
    fila.piezas += r.piezas;
    fila.monto += r.monto;
    fila.costo += r.costo;
    fila.montoConCosto += r.monto_con_costo;
    fila.piezasConCosto += r.piezas_con_costo;
    porParte.set(r.num_parte, fila);
  }
  const top = [...porParte.entries()].sort((a, b) => b[1].monto - a[1].monto).slice(0, 5);
  const fichas = top.length ? await leerProductos(top.map(([parte]) => parte)) : [];
  const ficha = new Map(fichas.map((f) => [f.num_parte, f]));
  const masVendidos = top.map(([parte, r]) => ({
    num_parte: parte,
    descripcion: ficha.get(parte)?.descripcion || parte,
    ruta: ficha.get(parte)?.ruta || null,
    piezas: r.piezas,
    monto: redondear(r.monto),
    // Utilidad sobre costo, como la regla de precios (costo x utilidad x IVA).
    utilidad: r.costo > 0 ? (r.montoConCosto / 1.16 - r.costo) / r.costo : null,
  }));

  const monto30 = sumar(renglones, 'monto');
  const genericos30 = sumar(renglones.filter((r) => !r.catalogo), 'monto');
  const mostrador30 = diario.reduce((n, d) => n + d.mostrador, 0);
  const web30 = diario.reduce((n, d) => n + d.web, 0);

  const embudo = verEmbudo
    ? [
        { clave: 'visits', valor: visitasSemana },
        { clave: 'cart', valor: semana.reduce((n, dia) => n + (trafico[dia]?.carrito ?? 0), 0) },
        { clave: 'checkout', valor: semana.reduce((n, dia) => n + (trafico[dia]?.pago ?? 0), 0) },
        { clave: 'bought', valor: actual.web },
      ]
    : null;

  resumen.ventas = {
    kpis: {
      monto: { valor: actual.monto, variacion: variacion(actual.monto, anterior.monto) },
      ventas: { valor: actual.ventas, variacion: variacion(actual.ventas, anterior.ventas) },
      ticket: { valor: redondear(actual.ticket), variacion: variacion(actual.ticket, anterior.ticket) },
      conversion: {
        valor: conversion,
        variacion: conversion !== null && conversionPrevia ? (conversion - conversionPrevia) / conversionPrevia : null,
      },
    },
    margen: margen === null ? null : { valor: margen, cobertura: cociente(montoConCosto, actual.monto) },
    diario,
    canales: {
      mostrador: { monto: redondear(mostrador30), ventas: diario.reduce((n, d) => n + d.ventasMostrador, 0) },
      web: { monto: redondear(web30), ventas: diario.reduce((n, d) => n + d.ventasWeb, 0) },
    },
    // Parte de lo vendido en 30 dias que fue comodin o generico.
    genericos: monto30 > 0 ? genericos30 / monto30 : null,
    cotizaciones,
    embudo,
    masVendidos,
  };
  return resumen;
};
