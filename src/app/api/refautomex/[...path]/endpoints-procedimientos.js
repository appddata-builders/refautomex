/**
 * Endpoints que en MySQL se resolvian con `CALL <procedimiento>`.
 *
 * DECISION DE DISENO: no se recrean los procedimientos en Postgres. La logica
 * pasa al handler, en JavaScript.
 *
 * Tres razones:
 *   1. Queda versionada en git. Un procedimiento vive dentro de la base: no
 *      aparece en un diff, no se revisa en un PR y no se despliega con la app.
 *   2. Los procedimientos de MySQL devuelven varios result sets y una funcion
 *      de Postgres solo puede devolver uno. Ejecutando las consultas por
 *      separado desde aqui, el problema desaparece en vez de esquivarse.
 *   3. Una migracion menos: no hay DDL de funciones que mantener sincronizado
 *      entre entornos.
 *
 * El original de cada uno esta en .apirefautomex (el Express) y en el volcado
 * de rutinas de MySQL. Los comentarios marcan donde la traduccion NO es literal.
 *
 * DIFERENCIAS MySQL -> POSTGRES QUE APARECIERON AQUI
 *   - JSON_ARRAYAGG(x)          ->  json_agg(x)
 *   - FIELD(col,'P','E')        ->  CASE ... (Postgres no tiene FIELD)
 *   - UPDATE a JOIN b SET a.x,b.y -> Postgres no actualiza dos tablas en una
 *                                  sentencia: se parte en varias.
 *   - GROUP BY laxo             ->  Postgres exige TODA columna no agregada
 *                                  en el GROUP BY. MySQL las permite fuera.
 */

import { consultar, llamar, escribir, enTransaccion, okPacket } from '@/app/lib/refautomex-db';
import { reubicarDetalle } from './localizaciones';

const faltan = (detalle) => ({
  estado: 400,
  cuerpo: { error: 'Bad Request', details: detalle },
});

// ---------------------------------------------------------------------------
// Un solo result set  ->  se devuelve anidado, como hacia el driver mysql
// ---------------------------------------------------------------------------

// webProducts()
//
// El FILTER no es cosmetico: con el LEFT JOIN a `imagenes`, un producto sin
// fotos hacia que json_agg devolviera [null] en vez de []. El frontend tomaba
// ese null como la ruta principal y pedia a S3 `.../undefined`.
//
// Lo que decide si un producto esta en el sitio es tener renglon en WEB (se
// activa desde Inventarios), estar activo y tener precio: los de Optimo sin
// precio en la lista estan en WEB con precio 0 y no se venden. El original
// pedia ademas idgrupo > 0, y de 125 productos en WEB el sitio mostraba 8. Sin
// grupo (el 0, "Not asigned") sale con grupo vacio y el sitio lo pone en "Otros".
//
// `categoria` (la subcategoria de ztellarcar) decide el tamano del envio
// (lib/envio.js) y `vehiculos` ([marca, modelo, desde, hasta], de
// producto_vehiculo) el filtro por auto. producto_vehiculo la crea
// scripts/optimo-importar.mjs: sin ella se responde sin vehiculos.
const sqlProductosWeb = (conVehiculos) => `
    SELECT p.num_parte, p.descripcion, d.precio,
           CASE WHEN p.idgrupo > 0 THEN g.grupo END AS grupo,
           CASE WHEN p.idgrupo > 0 THEN g.idgrupo END AS idgrupo, d.existencia,
           NULLIF(c.categoria, 'Sin categoría') AS categoria,
           COALESCE((SELECT json_agg(i.ruta ORDER BY i."idImagen") FROM imagenes i WHERE i.num_parte = p.num_parte), '[]'::json) AS rutas
           ${conVehiculos ? `, COALESCE((SELECT json_agg(json_build_array(v.marca, v.modelo, v.desde, v.hasta) ORDER BY v.posicion)
                                   FROM producto_vehiculo v WHERE v.num_parte = p.num_parte), '[]'::json) AS vehiculos` : ''}
      FROM producto p
      JOIN detalle d ON d.num_parte = p.num_parte
      JOIN sucursal s ON s.idsucursal = d.idsucursal AND s.sucursal = 'WEB'
      LEFT JOIN grupo g ON g.idgrupo = p.idgrupo
      LEFT JOIN categoria c ON c.idcategoria = p.idcategoria
     WHERE p.status = 'A' AND d.precio > 0`;

// Con la lista de DAPESA (producto.origen = 'dapesa', mas de 130 mil) el
// catalogo completo pesa decenas de MB: la tienda lo pide por partes en
// /api/catalogo. Aqui, sin `partes`, solo lo propio; con `partes=A,B`, esos.
const sinListaDeProveedor = `AND p.num_parte NOT IN (SELECT num_parte FROM producto WHERE origen = 'dapesa')`;

const getProducts = async ({ query }) => {
  const partes = String(query?.get('partes') ?? '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 200);
  const filtro = partes.length ? 'AND p.num_parte = ANY(?::varchar[])' : sinListaDeProveedor;
  const params = partes.length ? [partes] : [];
  const leer = async (conVehiculos, conOrigen) => llamar(`${sqlProductosWeb(conVehiculos)} ${partes.length || conOrigen ? filtro : ''}`, params);
  try {
    return { cuerpo: await leer(true, true) };
  } catch (error) {
    // 42P01: sin producto_vehiculo; 42703: sin la columna origen (antes de la lista de DAPESA).
    if (error?.code === '42703') return { cuerpo: await leer(true, false) };
    if (error?.code !== '42P01') throw error;
    return { cuerpo: await leer(false, true).catch((e) => (e?.code === '42703' ? leer(false, false) : Promise.reject(e))) };
  }
};

// GetAllExistingUsers()
const getAllUsers = async () => ({
  cuerpo: await llamar('SELECT * FROM usuario LEFT JOIN sucursal USING (idsucursal)'),
});

// invoicesCaptured() y GetCaptureWithDetails: en compras.js.

// GetInvoices()
// Los datos fiscales salen de la factura (lo que escribio el cliente). Las
// anteriores a 2026-10 no los guardaban: caen a la cuenta, con apellidos, o al
// cliente. El regimen lleva su clave SAT, que es lo que se captura al timbrar.
const getInvoices = async () => ({
  cuerpo: await llamar(
    `SELECT f.idfactura, f.folio, f.idcfdi, f.idregimen, f.idusuario, f.idcliente,
            f.emitida, v.total_venta, v.fecha_venta, v.status AS venta_status,
            cf.cfdi, r.idregimen || ' - ' || r.regimen AS regimen, f.cp,
            COALESCE(f.nombre, NULLIF(trim(concat_ws(' ', u.nombre, u.apellido)), ''), c.nombre) AS nombre,
            COALESCE(f.email, u.email, c.email)             AS email,
            COALESCE(f.telefono, u.telefono, c.telefono)    AS telefono,
            COALESCE(f.rfc, u.rfc, c.rfc)                   AS rfc,
            COALESCE(f.domicilio, u.domicilio, c.domicilio) AS domicilio
       FROM factura f
       LEFT JOIN venta   v  ON v.folio = f.folio
       LEFT JOIN usuario u  ON f.idusuario = u.idusuario
       LEFT JOIN cliente c  ON f.idcliente = c.idcliente
       LEFT JOIN cfdi    cf ON f.idcfdi = cf.idcfdi
       LEFT JOIN regimen r  ON f.idregimen = r.idregimen
      ORDER BY f.idfactura DESC`
  ),
});

// Las piezas de la lista de DAPESA que nadie ha surtido (sin existencia ni
// renglon en una sucursal fisica) no entran a las listas completas del panel:
// son mas de 130 mil. Se encuentran con /buscarProductos; en cuanto una tiene
// existencia, aparece como cualquier otra.
const SIN_LISTA_DE_PROVEEDOR = `
          AND NOT (p.origen = 'dapesa' AND NOT EXISTS (
                SELECT 1 FROM detalle dx WHERE dx.num_parte = p.num_parte AND (dx.existencia > 0 OR dx.idsucursal <> 1)))`;

// Antes de la carga de DAPESA no hay columna `origen` (42703): sin filtro.
const conFiltroDeLista = async (leer) => {
  try {
    return await leer(SIN_LISTA_DE_PROVEEDOR);
  } catch (error) {
    if (error?.code !== '42703') throw error;
    return leer('');
  }
};

// GetAllProducts(idsucursal)
const getAllProducts = async ({ body }) => {
  const idsucursal = body?.idsucursal ? Number.parseInt(body.idsucursal, 10) : null;
  const sucursal = Number.isNaN(idsucursal) ? null : idsucursal;

  // El GROUP BY lleva idcategoria, categoria y empresa, que el original NO
  // listaba. MySQL lo permite; Postgres exige toda columna no agregada. Sin
  // esto la consulta ni siquiera se ejecuta.
  //
  // La marca de auto puede faltar (scripts/db-catalogo.mjs la deja vacia
  // cuando la descripcion no dice de que auto es): LEFT JOIN, o el producto
  // desapareceria del buscador.
  return {
    cuerpo: await conFiltroDeLista((filtro) => llamar(
      `SELECT p.num_parte, p.descripcion, d.precio, d.costo, g.grupo, g.idgrupo,
              c.idcategoria, c.categoria, d.existencia, COALESCE(l.localizacion, '') AS localizacion,
              s.sucursal, s.idsucursal, p.mod_ini, p.mod_fin, ma.marca, ma.idmarca,
              d.utilidad, pr.empresa AS ultimo,
              COALESCE(json_agg(i.ruta) FILTER (WHERE i.ruta IS NOT NULL), '[]'::json) AS rutas
         FROM producto p
         INNER JOIN detalle d USING (num_parte)
         LEFT JOIN localizacion l USING (idlocalizacion)
         INNER JOIN categoria c USING (idcategoria)
         INNER JOIN sucursal s USING (idsucursal)
         LEFT JOIN imagenes i USING (num_parte)
         INNER JOIN grupo g USING (idgrupo)
         INNER JOIN proveedor pr USING (idproveedor)
         LEFT JOIN marca ma USING (idmarca)
        WHERE p.status = 'A'
          AND (?::int IS NULL OR s.idsucursal = ?::int) ${filtro}
        GROUP BY p.num_parte, p.descripcion, d.precio, d.costo, g.grupo, g.idgrupo,
                 c.idcategoria, c.categoria, d.existencia, l.localizacion,
                 s.sucursal, s.idsucursal, d.utilidad, p.mod_ini, p.mod_fin,
                 ma.marca, ma.idmarca, pr.empresa`,
      [sucursal, sucursal]
    )),
  };
};

// buscarProductos?q=: las piezas de la lista de DAPESA que no entran a
// getAllProducts (sin existencia), para el buscador del panel. Hasta 60, con
// la forma de getAllProducts en WEB. Cada palabra tiene que estar en la
// descripcion, el numero de parte o la marca (columna `busqueda`).
const buscarProductos = async ({ query }) => {
  const texto = String(query?.get('q') ?? '').slice(0, 120);
  const palabras = texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/).filter((p) => p.length >= 2).slice(0, 6);
  if (texto.trim().length < 3 || !palabras.length) return { cuerpo: [[]] };
  const comodines = palabras.map((p) => `%${p}%`);
  try {
    return {
      cuerpo: await llamar(
        `SELECT p.num_parte, p.descripcion, d.precio, d.costo, g.grupo, g.idgrupo,
                c.idcategoria, c.categoria, d.existencia, COALESCE(l.localizacion, '') AS localizacion,
                s.sucursal, s.idsucursal, p.mod_ini, p.mod_fin, ma.marca, ma.idmarca,
                d.utilidad, pr.empresa AS ultimo, p.fabricante,
                COALESCE((SELECT json_agg(i.ruta) FROM imagenes i WHERE i.num_parte = p.num_parte), '[]'::json) AS rutas
           FROM producto p
           JOIN detalle d ON d.num_parte = p.num_parte AND d.idsucursal = 1
           JOIN sucursal s ON s.idsucursal = d.idsucursal
           LEFT JOIN localizacion l ON l.idlocalizacion = d.idlocalizacion
           LEFT JOIN categoria c ON c.idcategoria = p.idcategoria
           LEFT JOIN grupo g ON g.idgrupo = p.idgrupo
           LEFT JOIN proveedor pr ON pr.idproveedor = p.idproveedor
           LEFT JOIN marca ma ON ma.idmarca = p.idmarca
          WHERE p.status = 'A' AND p.origen = 'dapesa'
            AND NOT EXISTS (SELECT 1 FROM detalle dx WHERE dx.num_parte = p.num_parte AND (dx.existencia > 0 OR dx.idsucursal <> 1))
            AND ${comodines.map(() => 'p.busqueda LIKE ?').join(' AND ')}
          ORDER BY (lower(p.num_parte) LIKE ?) DESC, p.descripcion
          LIMIT 60`,
        [...comodines, `${palabras[0]}%`]
      ),
    };
  } catch (error) {
    // Antes de la carga de DAPESA no hay columnas origen ni busqueda.
    if (error?.code === '42703') return { cuerpo: [[]] };
    throw error;
  }
};

// webHistorySales(idusuario) se quito: devolvia las compras de cualquier
// idusuario que se pidiera. Mis pedidos usa /api/mis-pedidos, con sesion.

// GetSaleDetailsByIdVenta(idVenta) - el Express devolvia details[0], plano
const getSaleDetails = async ({ query }) => {
  const idVenta = query.get('idVenta');
  if (!idVenta) return faltan('Missing idVenta parameter');

  return { cuerpo: await consultar(SQL_DETALLE_VENTA, [idVenta]) };
};

const SQL_DETALLE_VENTA = `
  SELECT c.num_parte, c.cantidad, c.monto_venta, c.precio_venta,
         p.descripcion, c.concepto_comodin
    FROM concepto c
    LEFT JOIN producto p USING (num_parte)
   WHERE c.idventa = ?`;

// ---------------------------------------------------------------------------
// Varios result sets  ->  una consulta por conjunto, ensambladas en orden
// ---------------------------------------------------------------------------


// GetWarehouseProducts(): sin detalle (status E) + con detalle (status A)
//
// `idcategoria` no venia en el original. Inventarios la necesita al poner un
// producto en WEB sin grupo: patchProduct reescribe la fila completa de
// `producto`, y sin ella la categoria se iba a la 1.
const getWarehouseProducts = async () => {
  const sinDetalle = await consultar(
    `SELECT p.num_parte, p.descripcion, p.mod_ini, p.mod_fin, p.idgrupo, p.idcategoria,
            p.idmarca, p.status
       FROM producto p
      WHERE p.status = 'E'`
  );

  const conDetalle = await conFiltroDeLista((filtro) => consultar(
    `SELECT p.num_parte, p.descripcion, p.mod_ini, p.mod_fin, p.idgrupo, g.grupo,
            p.idcategoria, c.categoria, p.idmarca, p.status, d.idsucursal, s.sucursal,
            l.localizacion, d.existencia, d.costo, d.precio, d.aiva, d.utilidad
       FROM producto p
       INNER JOIN grupo g USING (idgrupo)
       INNER JOIN categoria c USING (idcategoria)
       INNER JOIN detalle d USING (num_parte)
       INNER JOIN sucursal s USING (idsucursal)
       LEFT JOIN localizacion l USING (idlocalizacion)
      WHERE p.status = 'A' ${filtro}`
  ));

  return { cuerpo: [sinDetalle, conDetalle] };
};

// GetFolioHistory(folio): venta + conceptos
const getFolioHistory = async ({ query }) => {
  const folio = query.get('id');
  if (!folio) return faltan('Missing id parameter (folio expected)');

  // v."idVenta" va entre comillas y con alias, y las dos cosas importan.
  //
  // La columna se llama idVenta con V mayuscula. MySQL es insensible a
  // mayusculas en identificadores, asi que `v.idventa` funcionaba; Postgres
  // pasa a minusculas todo identificador sin comillas y no encuentra nada.
  //
  // El alias reproduce la clave del JSON: MySQL devuelve el nombre tal como se
  // escribe en la consulta, no como esta definido en la tabla. Verificado
  // contra el origen - `SELECT v.idventa` alli devuelve la clave `idventa`.
  // Sin el alias, Postgres devolveria `idVenta` y el frontend leeria undefined.
  const venta = await consultar(
    `SELECT v."idVenta" AS idventa, v.folio, v.fecha_venta, p.f_entrega, p.f_pedido,
            p.nombre, p.telefono, v.nota, s.sucursal, v.total_venta, p.status
       FROM venta v
       LEFT JOIN pedidos p
              ON v."idVenta"::text = p.idventa::text
             AND p.status IN ('P','F')
       LEFT JOIN sucursal s USING (idsucursal)
      WHERE v.folio = ?
      ORDER BY p.f_pedido DESC
      LIMIT 1`,
    [folio]
  );

  // Dos traducciones no literales en esta consulta:
  //
  // 1. FIELD(c.pedido,'P','E') DESC en MySQL da 1 para 'P', 2 para 'E' y 0
  //    para cualquier otro; al ordenar DESC quedan E, luego P, luego el resto.
  //    Postgres no tiene FIELD y se reproduce con un CASE.
  //
  // 2. Los joins contra venta comparan como texto. concepto.idventa (y
  //    pedidos.idventa) era varchar y guardaba DOS cosas distintas: 25,568
  //    filas un folio ('T0001') y 5,555 un idVenta numerico. MySQL comparaba
  //    int = varchar coercionando, asi que 'T0001' se volvia 0 y el join
  //    descartaba en silencio el 78% de los conceptos.
  //
  //    scripts/db-pg-llaves.mjs cambia esos folios por el idVenta de su venta
  //    y pasa la columna a integer, con llave foranea. Como texto el join
  //    funciona antes y despues del cambio; despues, las ventas de 2024
  //    vuelven a mostrar sus conceptos.
  const conceptos = await consultar(
    `SELECT c.idventa, c.num_parte, c.concepto_comodin, pr.descripcion,
            c.precio_venta, c.cantidad, c.pedido AS status_producto
       FROM concepto c
       LEFT JOIN venta v
              ON v."idVenta"::text = c.idventa::text
       LEFT JOIN pedidos p USING (idventa)
       LEFT JOIN producto pr USING (num_parte)
      WHERE v.folio = ?
      ORDER BY CASE c.pedido WHEN 'P' THEN 1 WHEN 'E' THEN 2 ELSE 0 END DESC`,
    [folio]
  );

  // El Express exigia al menos 2 conjuntos antes de responder 200.
  if (venta.length === 0) {
    return { estado: 404, cuerpo: { error: 'Not Found', details: `No results for folio ${folio}` } };
  }

  return { cuerpo: [venta, conceptos] };
};

// ---------------------------------------------------------------------------
// Escrituras
// ---------------------------------------------------------------------------

// InsertProduct(...)
const newProduct = async ({ body }) => {
  const { refaccion, descripcion, mod_ini, mod_fin, idgrupo, idcategoria, idmarca,
    idproveedor, status = 'E' } = body || {};

  if (!refaccion || !descripcion || !idgrupo || !idmarca || !idproveedor || !idcategoria) {
    return faltan('Missing required fields for new product.');
  }

  return {
    cuerpo: await escribir(
      `INSERT INTO producto (num_parte, descripcion, mod_ini, mod_fin, idgrupo,
                             idcategoria, idmarca, status, idproveedor)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [refaccion, descripcion, mod_ini ?? null, mod_fin ?? null, idgrupo,
        idcategoria, idmarca, status, idproveedor]
    ),
  };
};

// UpdateSaleStatus(folio, status)
const patchSaleStatus = async ({ body }) => ({
  cuerpo: await escribir('UPDATE venta SET status = ? WHERE folio = ?', [
    body?.status ?? null,
    body?.folio ?? null,
  ]),
});

// DeleteProductCascade(refaccion): borra detalles y da de baja el producto
const deleteProductCascade = async ({ body }) => {
  if (!body?.refaccion) return faltan('Missing refaccion parameter.');

  return {
    cuerpo: await enTransaccion(async (tx) => {
      await tx.escribir('DELETE FROM detalle WHERE num_parte = ?', [body.refaccion]);
      const r = await tx.escribir("UPDATE producto SET status = 'B' WHERE num_parte = ?", [
        body.refaccion,
      ]);
      return okPacket(r);
    }),
  };
};

// DeleteProductDetail(refaccion, idsucursal): borra un detalle y, si era el
// ultimo, devuelve el producto al estado 'E' (existente sin detalle).
const deleteProductDetail = async ({ body }) => {
  const { refaccion, idsucursal } = body || {};
  if (!refaccion || !idsucursal) return faltan('Missing refaccion or idsucursal.');

  return {
    cuerpo: await enTransaccion(async (tx) => {
      const r = await tx.escribir(
        'DELETE FROM detalle WHERE num_parte = ? AND idsucursal = ?',
        [refaccion, idsucursal]
      );

      const quedan = await tx.consultar(
        'SELECT COUNT(*)::int AS n FROM detalle WHERE num_parte = ?',
        [refaccion]
      );

      if (quedan[0].n === 0) {
        await tx.escribir("UPDATE producto SET status = 'E' WHERE num_parte = ?", [refaccion]);
      }

      return okPacket(r);
    }),
  };
};

// UpdateTableProducts(...)
//
// El original hacia un UPDATE sobre dos tablas a la vez:
//   UPDATE detalle d INNER JOIN localizacion l USING (idlocalizacion)
//      SET d.existencia = ..., l.localizacion = ...
// Postgres no puede actualizar dos tablas en una sentencia. Se parte en tres,
// dentro de una transaccion para conservar la atomicidad que daba MySQL.
//
// La tercera ya no renombra la fila de `localizacion` como hacia el original:
// esa fila la comparten otros detalles, de esta y de otras sucursales. Se
// cambia a que fila apunta el detalle (ver localizaciones.js).
const patchTableProducts = async ({ body }) => {
  const { refaccion, idsucursal, existencia, localizacion, descripcion, costo, precio, aiva } =
    body || {};

  return {
    cuerpo: await enTransaccion(async (tx) => {
      await tx.escribir('UPDATE producto SET descripcion = ? WHERE num_parte = ?', [
        descripcion ?? null,
        refaccion,
      ]);

      const r = await tx.escribir(
        `UPDATE detalle
            SET existencia = ?, costo = ?, aiva = ?, precio = ?
          WHERE num_parte = ? AND idsucursal = ?`,
        [existencia ?? null, costo ?? null, aiva ?? null, precio ?? null, refaccion, idsucursal]
      );

      await reubicarDetalle(tx, { num_parte: refaccion, idsucursal, localizacion });

      return okPacket(r);
    }),
  };
};

export const PROCEDIMIENTOS = {
  GET: {
    getProducts,
    getAllUsers,
    getInvoices,
    getSaleDetails,
    getWarehouseProducts,
    getFolioHistory,
    buscarProductos,
  },
  POST: {
    getAllProducts,
    newProduct,
  },
  PATCH: {
    patchSaleStatus,
    patchTableProducts,
  },
  DELETE: {
    deleteProductCascade,
    deleteProductDetail,
  },
  PUT: {},
};
