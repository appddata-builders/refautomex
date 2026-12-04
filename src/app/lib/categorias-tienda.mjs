/**
 * Las categorias de la tienda de ztellarcar (ztellarcar/lib/catalog.ts). En
 * refautomex cada una es un `grupo` (con este nombre) y sus subcategorias son
 * `categoria`. scripts/optimo-importar.mjs las da de alta; el envio
 * (envio.js) las lee para saber el tamano de cada paquete.
 *
 * "Motor" ya existia en refautomex con ese nombre: se usa el mismo grupo.
 */
export const CATEGORIAS_TIENDA = [
    { slug: 'suspension', nombre: 'Suspensión' },
    { slug: 'direccion', nombre: 'Dirección' },
    { slug: 'rodamientos', nombre: 'Mazas y baleros' },
    { slug: 'frenos', nombre: 'Frenos' },
    { slug: 'clutch', nombre: 'Clutch' },
    { slug: 'motor', nombre: 'Motor' },
    { slug: 'filtros', nombre: 'Filtros' },
    { slug: 'enfriamiento', nombre: 'Enfriamiento' },
    { slug: 'iluminacion', nombre: 'Iluminación' },
    { slug: 'carroceria', nombre: 'Carrocería' },
];

const llave = (texto) => String(texto ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const PORNOMBRE = new Map(CATEGORIAS_TIENDA.map((c) => [llave(c.nombre), c.slug]));

/** Nombre del grupo de refautomex -> slug de ztellarcar, o null si es uno propio. */
export const slugDeGrupo = (grupo) => PORNOMBRE.get(llave(grupo)) ?? null;
