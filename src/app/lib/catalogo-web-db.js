/**
 * El catalogo de la tienda (WEB) en memoria del servidor, para lo que necesita
 * poco de el muchas veces: el arbol de autos del boton "Vehiculo" del menu
 * (/api/vehiculos) y la busqueda del asistente (/api/piezas). Se vuelve a leer
 * cada MINUTOS_CACHE; un producto nuevo tarda eso en aparecer ahi (la tienda,
 * getProducts, lo ve al momento).
 */
import { consultar } from '@/app/lib/refautomex-db';
import { arbolDeVehiculos, palabrasDe, quedaEn } from '@/app/lib/vehiculos';

const MINUTOS_CACHE = 5;

const sqlCatalogo = (conVehiculos) => `
    SELECT p.num_parte, p.descripcion, max(d.precio)::float AS precio,
           (SELECT i.ruta FROM imagenes i WHERE i.num_parte = p.num_parte ORDER BY i."idImagen" LIMIT 1) AS ruta
           ${conVehiculos ? `, COALESCE((SELECT json_agg(json_build_array(v.marca, v.modelo, v.desde, v.hasta) ORDER BY v.posicion)
                                   FROM producto_vehiculo v WHERE v.num_parte = p.num_parte), '[]'::json) AS vehiculos` : ''}
      FROM producto p
      JOIN detalle d ON d.num_parte = p.num_parte
      JOIN sucursal s ON s.idsucursal = d.idsucursal AND s.sucursal = 'WEB'
     WHERE p.status = 'A' AND d.precio > 0
     GROUP BY p.num_parte, p.descripcion`;

let cache = null;

const leer = async () => {
    try {
        return await consultar(sqlCatalogo(true));
    } catch (error) {
        // producto_vehiculo la crea scripts/optimo-importar.mjs.
        if (error?.code !== '42P01') throw error;
        return consultar(sqlCatalogo(false));
    }
};

const catalogo = async () => {
    if (cache && Date.now() - cache.leido < MINUTOS_CACHE * 60_000) return cache;
    const productos = (await leer()).map((p) => ({ ...p, texto: palabrasDe(`${p.descripcion} ${p.num_parte}`).join(' ') }));
    cache = { leido: Date.now(), productos, arbol: arbolDeVehiculos(productos) };
    return cache;
};

/** arbolDeVehiculos() de la tienda: marcas y modelos con piezas, con sus anios. */
export const arbolWeb = async () => (await catalogo()).arbol;

// Palabras que no dicen que pieza es, y como se le dice a la misma pieza.
const VACIAS = new Set(['PARA', 'NECESITO', 'BUSCO', 'QUIERO', 'TENGO', 'COMO', 'CUAL', 'CUANTO', 'PRECIO', 'FAVOR',
    'CARRO', 'AUTO', 'COCHE', 'MISMO', 'ESTA', 'ESTE', 'TIENE', 'TIENEN', 'MUCHO', 'HACE', 'RUIDO']);
const SINONIMOS = {
    PASTILLA: 'BALATA', PASTILLAS: 'BALATA', FRENO: 'BALATA', FRENOS: 'BALATA', ACUMULADOR: 'BATERIA',
    EMBRAGUE: 'CLUTCH', FOCO: 'FARO', LUZ: 'FARO', AFINACION: 'BUJIA', BANDA: 'DISTRIBUCION', CALIENTA: 'RADIADOR',
};

const raiz = (palabra) => (palabra.length > 4 && palabra.endsWith('S') ? palabra.slice(0, -1) : palabra);

/**
 * Hasta `limite` piezas para lo que escribio el cliente: primero las que
 * tienen todas las palabras (y le quedan a su auto, si lo dio); si no hay,
 * con la palabra mas larga. Cada una dice si le queda al auto.
 */
export const buscarPiezas = async (texto, vehiculo, limite = 3) => {
    const { productos } = await catalogo();
    const palabras = palabrasDe(texto)
        .filter((p) => p.length > 3 && !VACIAS.has(p))
        .map((p) => SINONIMOS[p] ?? raiz(p));
    if (!palabras.length) return [];
    const completo = Boolean(vehiculo?.marca && vehiculo?.modelo && vehiculo?.anio);
    const intentos = [palabras, [[...palabras].sort((a, b) => b.length - a.length)[0]]];
    for (const buscadas of intentos) {
        const hallados = productos.filter((p) => buscadas.every((palabra) => p.texto.includes(palabra)));
        if (!hallados.length) continue;
        const conAuto = completo ? hallados.filter((p) => quedaEn(p, vehiculo)) : [];
        const elegidos = (conAuto.length ? conAuto : hallados).slice(0, limite);
        return elegidos.map((p) => ({
            num_parte: p.num_parte,
            descripcion: p.descripcion,
            precio: p.precio,
            ruta: p.ruta,
            compatible: completo ? quedaEn(p, vehiculo) : null,
        }));
    }
    return [];
};
