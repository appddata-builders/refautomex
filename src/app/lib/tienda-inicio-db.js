/**
 * Lo que el inicio muestra del catalogo de la tienda (productos en WEB): los
 * autos para "Busca por tu auto" y "Lo mas vendido". Solo servidor: lo lee page.js al armar el inicio.
 *
 * Todo sale de la base en cada visita, asi que un producto que se sube o se
 * quita de WEB aparece o desaparece solo.
 */
import { consultar } from '@/app/lib/refautomex-db';
import { arbolDeVehiculos } from '@/app/lib/vehiculos';

// Los modelos con mas piezas salen como atajos debajo del selector.
const MAX_MODELOS = 10;
const MAX_VENDIDOS = 12;

// Una venta cuenta como en las metricas de Compras (compras.js): status 'A' y
// cantidad positiva. Solo el ultimo anio: lo que se vende hoy. Los vehiculos
// de cada pieza (producto_vehiculo, de Optimo) arman el selector; la tabla la
// crea scripts/optimo-importar.mjs y sin ella se arma solo con descripciones.
const catalogoConVentas = (conVehiculos) => `
    WITH web AS (
        SELECT p.num_parte, p.descripcion, max(d.precio) AS precio, max(d.existencia) AS existencia,
               max(CASE WHEN p.idgrupo > 0 THEN g.grupo END) AS grupo,
               max(NULLIF(c.categoria, 'Sin categoría')) AS categoria
          FROM producto p
          JOIN detalle d USING (num_parte)
          JOIN sucursal s USING (idsucursal)
          LEFT JOIN grupo g ON g.idgrupo = p.idgrupo
          LEFT JOIN categoria c ON c.idcategoria = p.idcategoria
         WHERE p.status = 'A' AND s.sucursal = 'WEB' AND d.precio > 0
         GROUP BY p.num_parte, p.descripcion
    ), vendidos AS (
        SELECT c.num_parte, sum(c.cantidad) AS piezas
          FROM concepto c
          JOIN venta v ON v."idVenta" = c.idventa
         WHERE v.status = 'A' AND c.cantidad > 0 AND v.fecha_venta > current_date - 365
         GROUP BY c.num_parte
    )
    SELECT w.num_parte, w.descripcion, w.precio, w.existencia, w.grupo, w.categoria,
           COALESCE(v.piezas, 0) AS piezas
           ${conVehiculos ? `, COALESCE((SELECT json_agg(json_build_array(pv.marca, pv.modelo, pv.desde, pv.hasta))
                                   FROM producto_vehiculo pv WHERE pv.num_parte = w.num_parte), '[]'::json) AS vehiculos` : ''}
      FROM web w
      LEFT JOIN vendidos v USING (num_parte)`;

const leerCatalogo = async () => {
    try {
        return await consultar(catalogoConVentas(true));
    } catch (error) {
        if (error?.code !== '42P01') throw error;
        return consultar(catalogoConVentas(false));
    }
};

/**
 * {
 *   vehiculos: arbolDeVehiculos() de la tienda, para el selector,
 *   modelos: [{ marca, modelo, cuantos }], los que mas piezas tienen,
 *   masVendidos: [producto],
 * }
 * `masVendidos` lleva la forma del catalogo de la tienda (getProducts), para
 * agregarse al carrito igual.
 */
export const leerInicioTienda = async () => {
    const filas = await leerCatalogo();

    const vehiculos = arbolDeVehiculos(filas);
    const modelos = vehiculos
        .flatMap(({ marca, modelos: lista }) => lista.map(({ modelo, cuantos }) => ({ marca, modelo, cuantos })))
        .sort((a, b) => b.cuantos - a.cuantos || a.modelo.localeCompare(b.modelo))
        .slice(0, MAX_MODELOS);

    // Lo mas vendido; si aun no hay ventas suficientes se completa con el resto
    // del catalogo, para que la fila no quede corta.
    const top = [...filas]
        .sort((a, b) => Number(b.piezas) - Number(a.piezas) || String(a.descripcion).localeCompare(String(b.descripcion)))
        .slice(0, MAX_VENDIDOS);
    // Las fotos solo de los que se muestran, no de todo el catalogo.
    const fotos = top.length
        ? new Map((await consultar(
            `SELECT num_parte, json_agg(ruta ORDER BY "idImagen") AS rutas FROM imagenes
              WHERE num_parte = ANY(?::varchar[]) GROUP BY num_parte`,
            [top.map((fila) => fila.num_parte)]
        )).map((fila) => [fila.num_parte, fila.rutas]))
        : new Map();
    const masVendidos = top.map(({ num_parte, descripcion, precio, existencia, grupo, categoria }) => ({
        num_parte,
        descripcion,
        precio: Number(precio),
        existencia: Number(existencia) || 0,
        grupo: grupo || null,
        categoria: categoria || null,
        rutas: Array.isArray(fotos.get(num_parte)) ? fotos.get(num_parte) : [],
    }));

    return { vehiculos, modelos, masVendidos };
};
