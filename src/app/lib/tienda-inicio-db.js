/**
 * Lo que el inicio muestra del catalogo de la tienda (productos en WEB): los
 * autos para "Busca por tu auto" y "Lo mas vendido". Solo servidor: lo lee
 * page.js al armar el inicio.
 *
 * Con la lista de DAPESA el catalogo pasa de 140 mil piezas: nada de esto lo
 * lee completo. El arbol de autos sale agregado de producto_vehiculo y lo mas
 * vendido de las ventas del ultimo anio (lib/catalogo-web-db.js, los dos con
 * unos minutos de cache).
 */
import { arbolWeb, masVendidosWeb } from '@/app/lib/catalogo-web-db';

// Los modelos con mas piezas salen como atajos debajo del selector.
const MAX_MODELOS = 10;
const MAX_VENDIDOS = 12;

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
    const [vehiculos, vendidos] = await Promise.all([arbolWeb(), masVendidosWeb(MAX_VENDIDOS)]);
    const modelos = vehiculos
        .flatMap(({ marca, modelos: lista }) => lista.map(({ modelo, cuantos }) => ({ marca, modelo, cuantos })))
        .sort((a, b) => b.cuantos - a.cuantos || a.modelo.localeCompare(b.modelo))
        .slice(0, MAX_MODELOS);
    const masVendidos = vendidos.map(({ num_parte, descripcion, precio, existencia, grupo, categoria, rutas }) => ({
        num_parte,
        descripcion,
        precio: Number(precio),
        existencia: Number(existencia) || 0,
        grupo: grupo || null,
        categoria: categoria || null,
        rutas: Array.isArray(rutas) ? rutas : [],
    }));
    return { vehiculos, modelos, masVendidos };
};
