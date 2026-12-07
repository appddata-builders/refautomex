/**
 * El catalogo de la tienda (productos en WEB con precio) leido por partes,
 * nunca completo: con la lista de DAPESA son mas de 140 mil productos y el
 * contenedor tiene 384 MB. Todo filtra, cuenta y pagina en Postgres.
 *
 *   buscarCatalogo(filtros)    Productos: una pagina, el total y las casillas
 *   productosPorParte(partes)  los que pide el carrito o el checkout
 *   piezasParaVehiculo(auto)   Soluciones: lo que le queda a un auto
 *   arbolWeb()                 el selector de vehiculos (agregado, en cache)
 *   buscarPiezas(texto, auto)  el asistente del chat
 *   masVendidosWeb(n)          el inicio
 *
 * Los vehiculos de cada pieza estan en producto_vehiculo (los de Optimo y los
 * que scripts/dapesa-importar.mjs saca de las descripciones). `busqueda` es
 * una columna generada de producto (minusculas sin acentos) con indice de
 * trigramas.
 */
import { consultar } from '@/app/lib/refautomex-db';
import { aniosDe, buscarModelo, palabrasDe, quedaEn, vehiculoDeParametro } from '@/app/lib/vehiculos';

export const POR_PAGINA = 24;
const MAX_PAGINA = 400;
const MINUTOS_ARBOL = 10;
const SEGUNDOS_PAGINA = 60;
const MAX_EN_CACHE = 300;

const ORDENES = ['relevancia', 'precio-asc', 'precio-desc', 'nombre'];

/** Minusculas sin acentos, como la columna `busqueda`. */
const plano = (texto) => String(texto ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const comodin = (palabra) => `%${palabra.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

// La pieza como la recibe la tienda (la forma de getProducts).
const COLUMNAS = `
    p.num_parte, p.descripcion, p.fabricante, d.precio::float8 AS precio, d.existencia,
    CASE WHEN p.idgrupo > 0 THEN g.grupo END AS grupo,
    CASE WHEN p.idgrupo > 0 THEN g.idgrupo END AS idgrupo,
    NULLIF(c.categoria, 'Sin categoría') AS categoria`;

const EXTRAS = `
    COALESCE((SELECT json_agg(i.ruta ORDER BY i."idImagen") FROM imagenes i WHERE i.num_parte = x.num_parte), '[]'::json) AS rutas,
    COALESCE((SELECT json_agg(json_build_array(v.marca, v.modelo, v.desde, v.hasta) ORDER BY v.posicion)
                FROM producto_vehiculo v WHERE v.num_parte = x.num_parte), '[]'::json) AS vehiculos`;

const DESDE_WEB = `
      FROM producto p
      JOIN detalle d ON d.num_parte = p.num_parte AND d.idsucursal = (SELECT idsucursal FROM sucursal WHERE sucursal = 'WEB' LIMIT 1)
      LEFT JOIN grupo g ON g.idgrupo = p.idgrupo
      LEFT JOIN categoria c ON c.idcategoria = p.idcategoria
     WHERE p.status = 'A' AND d.precio > 0`;

// Lo que esta en una promocion vigente (lib/promociones-db.js).
const EN_OFERTA = `p.num_parte IN (
    SELECT pp.num_parte FROM promocion pr JOIN promocion_producto pp USING (idpromocion)
     WHERE pr.activa AND now() >= pr.inicio AND now() < pr.fin)`;

/* --------------------------------------------------------------- filtros --- */

const lista = (valor, max = 30) => (Array.isArray(valor) ? valor : String(valor ?? '').split(','))
    .map((s) => String(s).trim())
    .filter(Boolean)
    .slice(0, max);

/** Los filtros de la URL de Productos, ya limpios. */
export const filtrosDeUrl = (params) => {
    const orden = params.get('orden');
    const vehiculo = vehiculoDeParametro(params.get('vehiculo'));
    return {
        q: (params.get('q') ?? '').slice(0, 120),
        deps: lista(params.get('cat')).map((d) => d.toLowerCase()),
        tipos: lista(params.get('sub')),
        oferta: params.get('oferta') === '1',
        foto: params.get('foto') === '1',
        orden: ORDENES.includes(orden) ? orden : 'relevancia',
        pagina: Math.min(MAX_PAGINA, Math.max(1, Math.floor(Number(params.get('pagina')) || 1))),
        vehiculo: vehiculo ? { marca: vehiculo.marca, modelo: vehiculo.modelo, anio: vehiculo.anio ?? null } : null,
    };
};

// WHERE de busqueda, auto, oferta y foto; departamento y tipo van aparte
// porque las casillas cuentan sin ellos.
const condiciones = (f, params) => {
    const sql = [];
    const agregar = (valor) => {
        params.push(valor);
        return `$${params.length}`;
    };
    const palabras = plano(f.q).split(/[^a-z0-9ñ]+/).filter(Boolean).slice(0, 8);
    palabras.forEach((palabra) => {
        const p = agregar(comodin(palabra));
        sql.push(`(p.busqueda LIKE ${p} OR lower(translate(c.categoria, 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')) LIKE ${p})`);
    });
    if (f.vehiculo) {
        const marca = agregar(f.vehiculo.marca);
        const modelo = agregar(f.vehiculo.modelo);
        const anio = agregar(f.vehiculo.anio);
        sql.push(`p.num_parte IN (SELECT v.num_parte FROM producto_vehiculo v
                           WHERE lower(v.marca) = lower(${marca}) AND lower(v.modelo) = lower(${modelo})
                             AND (${anio}::int IS NULL OR ((v.desde IS NULL OR v.desde <= ${anio}::int) AND (v.hasta IS NULL OR v.hasta >= ${anio}::int))))`);
    }
    if (f.foto) sql.push('EXISTS (SELECT 1 FROM imagenes i WHERE i.num_parte = p.num_parte)');
    if (f.oferta) sql.push(EN_OFERTA);
    return { sql: sql.length ? ` AND ${sql.join(' AND ')}` : '', palabras };
};

const ORDEN_SQL = {
    'precio-asc': 'precio ASC, descripcion',
    'precio-desc': 'precio DESC, descripcion',
    nombre: 'descripcion',
    // Lo que empieza con lo buscado; despues con foto, con existencia y en
    // oferta (lo de DAPESA sin foto ni existencia queda al final).
    relevancia: 'puntos DESC, descripcion',
};

/* ---------------------------------------------------------------- cache --- */

// Lo mismo se pide seguido (la primera pagina sin filtros; las casillas de
// unos filtros mientras se pasa de pagina): un minuto en memoria, pocas y
// chicas. Se guarda la promesa: dos pedidos iguales a la vez (la pagina y la
// que la tienda adelanta) hacen una sola consulta.
const recientes = new Map();
const recordar = (clave, calcular) => {
    const hit = recientes.get(clave);
    if (hit && Date.now() - hit.en <= SEGUNDOS_PAGINA * 1000) return hit.valor;
    recientes.delete(clave);
    if (recientes.size >= MAX_EN_CACHE) recientes.delete(recientes.keys().next().value);
    const valor = calcular();
    recientes.set(clave, { en: Date.now(), valor });
    valor.catch(() => {
        if (recientes.get(clave)?.valor === valor) recientes.delete(clave);
    });
    return valor;
};

/* --------------------------------------------------------------- catalogo --- */

const DEP = `COALESCE(lower(trim(CASE WHEN p.idgrupo > 0 THEN g.grupo END)), 'otros')`;
const CATEGORIA = `NULLIF(c.categoria, 'Sin categoría')`;
const DESDE_WEB_CON_FOTO = DESDE_WEB.replace(
    'LEFT JOIN grupo',
    'LEFT JOIN (SELECT DISTINCT num_parte FROM imagenes) f ON f.num_parte = p.num_parte\n      LEFT JOIN grupo'
);

/**
 * Las casillas y el total: no dependen de la pagina ni del orden, asi que al
 * pasar de pagina salen de `recientes`. `departamentos` cuenta con busqueda,
 * auto, oferta y foto; `tipos`, ademas, con los departamentos elegidos.
 */
const contarCatalogo = async (f) => {
    const params = [];
    const { sql: donde } = condiciones(f, params);
    const agregar = (valor) => {
        params.push(valor);
        return `$${params.length}`;
    };
    const deps = f.deps.length ? agregar(f.deps) : null;
    const tipos = f.tipos.length ? agregar(f.tipos) : null;
    const [fila] = await consultar(
        `WITH base AS MATERIALIZED (
            SELECT ${DEP} AS dep, CASE WHEN p.idgrupo > 0 THEN g.grupo END AS grupo, ${CATEGORIA} AS categoria
            ${DESDE_WEB} ${donde}
         ),
         en_deps AS (SELECT * FROM base WHERE ${deps ? `dep = ANY(${deps}::text[])` : 'true'}),
         final AS (SELECT * FROM en_deps WHERE ${tipos ? `categoria = ANY(${tipos}::text[])` : 'true'})
         SELECT
           (SELECT COALESCE(json_agg(x ORDER BY x.n DESC), '[]') FROM (
              SELECT dep AS valor, max(grupo) AS grupo, count(*)::int AS n FROM base GROUP BY dep) x) AS departamentos,
           (SELECT COALESCE(json_agg(x ORDER BY x.n DESC, x.valor), '[]') FROM (
              SELECT categoria AS valor, count(*)::int AS n FROM en_deps WHERE categoria IS NOT NULL GROUP BY categoria) x) AS tipos,
           (SELECT count(*)::int FROM final) AS total`,
        params
    );
    return { total: fila?.total ?? 0, departamentos: fila?.departamentos ?? [], tipos: fila?.tipos ?? [] };
};

/**
 * Las POR_PAGINA piezas de una pagina. Primero ordena solo las llaves (un
 * top-N en memoria, sin llevar todas las columnas de 140 mil filas al disco)
 * y despues completa esas pocas. `num_parte` desempata: hay miles de
 * descripciones repetidas y sin el, una pieza podia salir en dos paginas.
 */
const paginaCatalogo = async (f) => {
    const params = [];
    const { sql: donde, palabras } = condiciones(f, params);
    const agregar = (valor) => {
        params.push(valor);
        return `$${params.length}`;
    };
    const deps = f.deps.length ? ` AND ${DEP} = ANY(${agregar(f.deps)}::text[])` : '';
    const tipos = f.tipos.length ? ` AND ${CATEGORIA} = ANY(${agregar(f.tipos)}::text[])` : '';
    const primera = agregar(palabras[0] ? `${palabras[0]}%` : null);
    const limite = agregar(POR_PAGINA);
    const desde = agregar((f.pagina - 1) * POR_PAGINA);
    const orden = `${ORDEN_SQL[f.orden]}, num_parte`;

    const [fila] = await consultar(
        `WITH llaves AS (
            SELECT k.num_parte, k.puntos, row_number() OVER (ORDER BY ${orden}) AS lugar
              FROM (SELECT * FROM (
                      SELECT p.num_parte, p.descripcion, d.precio,
                             (CASE WHEN ${primera}::text IS NOT NULL AND (lower(p.num_parte) LIKE ${primera} OR p.busqueda LIKE ${primera}) THEN 8 ELSE 0 END
                              + CASE WHEN f.num_parte IS NOT NULL THEN 4 ELSE 0 END
                              + CASE WHEN d.existencia > 0 THEN 2 ELSE 0 END) AS puntos
                      ${DESDE_WEB_CON_FOTO} ${donde}${deps}${tipos}) s
                     ORDER BY ${orden} LIMIT ${limite} OFFSET ${desde}) k
         )
         SELECT COALESCE(json_agg(y ORDER BY y.lugar), '[]') AS productos FROM (
            SELECT x.*, ${EXTRAS} FROM (
                SELECT ${COLUMNAS}, ${DEP} AS dep, k.puntos, k.lugar
                  FROM llaves k
                  JOIN producto p ON p.num_parte = k.num_parte
                  JOIN detalle d ON d.num_parte = p.num_parte AND d.idsucursal = (SELECT idsucursal FROM sucursal WHERE sucursal = 'WEB' LIMIT 1)
                  LEFT JOIN grupo g ON g.idgrupo = p.idgrupo
                  LEFT JOIN categoria c ON c.idcategoria = p.idcategoria) x) y`,
        params
    );
    return fila?.productos ?? [];
};

/**
 * Una pagina de Productos: { productos, total, pagina, paginas, departamentos,
 * tipos }. Las casillas y la pagina van en paralelo y en cache por separado.
 */
export const buscarCatalogo = async (f) => {
    const { q, deps, tipos, oferta, foto, vehiculo } = f;
    const [conteo, productos] = await Promise.all([
        recordar(`conteo:${JSON.stringify({ q, deps, tipos, oferta, foto, vehiculo })}`, () => contarCatalogo(f)),
        recordar(`pagina:${JSON.stringify(f)}`, () => paginaCatalogo(f)),
    ]);
    return {
        productos,
        total: conteo.total,
        pagina: f.pagina,
        // filtrosDeUrl no pasa de MAX_PAGINA: ofrecer mas paginas repetia la ultima.
        paginas: Math.min(MAX_PAGINA, Math.max(1, Math.ceil(conteo.total / POR_PAGINA))),
        departamentos: conteo.departamentos,
        tipos: conteo.tipos,
    };
};

/** Las piezas `partes` (num_parte) con la forma del catalogo, hasta 200. */
export const productosPorParte = async (partes) => {
    const unicas = [...new Set(lista(partes, 200))];
    if (!unicas.length) return [];
    return consultar(
        `SELECT x.*, ${EXTRAS} FROM (SELECT ${COLUMNAS} ${DESDE_WEB} AND p.num_parte = ANY($1::varchar[])) x`,
        [unicas]
    );
};

/**
 * Soluciones: las piezas que le quedan a `vehiculo` ({ marca, modelo, anio? }),
 * sin fotos ni vehiculos (los kits solo necesitan descripcion y precio), la
 * mas barata primero y hasta 6,000.
 */
export const piezasParaVehiculo = async (vehiculo) => {
    if (!vehiculo?.marca || !vehiculo?.modelo) return [];
    const params = [];
    const { sql } = condiciones({ q: '', vehiculo, foto: false, oferta: false }, params);
    return consultar(
        `SELECT x.*, COALESCE((SELECT json_agg(i.ruta ORDER BY i."idImagen") FROM imagenes i WHERE i.num_parte = x.num_parte), '[]'::json) AS rutas
           FROM (SELECT ${COLUMNAS} ${DESDE_WEB} ${sql} ORDER BY d.precio LIMIT 6000) x`,
        params
    );
};

/* -------------------------------------------------------------- vehiculos --- */

const HOY = new Date().getFullYear() + 1;
const PRIMER_ANIO_SIN_DATO = 1990;

let arbol = null;

const leerArbol = async () => {
    let filas;
    try {
        filas = await consultar(
            `SELECT v.marca, v.modelo, v.desde, v.hasta, count(DISTINCT v.num_parte)::int AS n
               FROM producto_vehiculo v
               JOIN producto p ON p.num_parte = v.num_parte AND p.status = 'A'
               JOIN detalle d ON d.num_parte = v.num_parte AND d.precio > 0
                AND d.idsucursal = (SELECT idsucursal FROM sucursal WHERE sucursal = 'WEB' LIMIT 1)
              GROUP BY 1, 2, 3, 4`
        );
    } catch (error) {
        if (error?.code === '42P01') return [];
        throw error;
    }
    const autos = new Map();
    filas.forEach(({ marca, modelo, desde, hasta, n }) => {
        const clave = `${plano(marca)}|${plano(modelo)}`;
        if (!autos.has(clave)) autos.set(clave, { marca, modelo, cuantos: 0, anios: new Set(), sinAnios: false });
        const auto = autos.get(clave);
        auto.cuantos += n;
        if (desde == null && hasta == null) auto.sinAnios = true;
        else for (let a = Math.max(desde ?? PRIMER_ANIO_SIN_DATO, 1950); a <= Math.min(hasta ?? HOY, HOY); a += 1) auto.anios.add(a);
    });
    // Sin anios en la descripcion: los del diccionario si conoce el modelo; si
    // no, los que tienen sus otras piezas, o de 1990 a hoy.
    autos.forEach((auto) => {
        if (!auto.sinAnios) return;
        const conocidos = buscarModelo(auto.marca, auto.modelo) ? aniosDe(auto.marca, auto.modelo) : [];
        if (conocidos.length) conocidos.forEach((a) => auto.anios.add(a));
        else if (!auto.anios.size) for (let a = PRIMER_ANIO_SIN_DATO; a <= HOY; a += 1) auto.anios.add(a);
    });
    const porMarca = new Map();
    autos.forEach((auto) => {
        if (!porMarca.has(auto.marca)) porMarca.set(auto.marca, []);
        porMarca.get(auto.marca).push({ modelo: auto.modelo, cuantos: auto.cuantos, anios: [...auto.anios].sort((a, b) => b - a) });
    });
    return [...porMarca]
        .map(([marca, modelos]) => ({
            marca,
            total: modelos.reduce((s, m) => s + m.cuantos, 0),
            modelos: modelos.sort((a, b) => a.modelo.localeCompare(b.modelo, 'es', { numeric: true })),
        }))
        .sort((a, b) => b.total - a.total || a.marca.localeCompare(b.marca, 'es'))
        .map(({ marca, modelos }) => ({ marca, modelos }));
};

/** arbolDeVehiculos() de la tienda: marcas y modelos con piezas, con cuantas y sus anios. */
export const arbolWeb = async () => {
    if (arbol && Date.now() - arbol.leido < MINUTOS_ARBOL * 60_000) return arbol.valor;
    const valor = await leerArbol();
    arbol = { leido: Date.now(), valor };
    return valor;
};

/* ------------------------------------------------------------- asistente --- */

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
    const palabras = palabrasDe(texto)
        .filter((p) => p.length > 3 && !VACIAS.has(p))
        .map((p) => SINONIMOS[p] ?? raiz(p));
    if (!palabras.length) return [];
    const completo = Boolean(vehiculo?.marca && vehiculo?.modelo && vehiculo?.anio);
    const intentos = [palabras, [[...palabras].sort((a, b) => b.length - a.length)[0]]];
    for (const buscadas of intentos) {
        const params = buscadas.map((p) => comodin(plano(p)));
        const filas = await consultar(
            `SELECT x.*, COALESCE((SELECT json_agg(json_build_array(v.marca, v.modelo, v.desde, v.hasta))
                                     FROM producto_vehiculo v WHERE v.num_parte = x.num_parte), '[]'::json) AS vehiculos,
                    (SELECT i.ruta FROM imagenes i WHERE i.num_parte = x.num_parte ORDER BY i."idImagen" LIMIT 1) AS ruta
               FROM (SELECT ${COLUMNAS} ${DESDE_WEB} AND ${params.map((_, i) => `p.busqueda LIKE $${i + 1}`).join(' AND ')}
                      ORDER BY (EXISTS (SELECT 1 FROM imagenes i WHERE i.num_parte = p.num_parte)) DESC, d.existencia > 0 DESC, d.precio
                      LIMIT 200) x`,
            params
        );
        if (!filas.length) continue;
        const conAuto = completo ? filas.filter((p) => quedaEn(p, vehiculo)) : [];
        const elegidos = (conAuto.length ? conAuto : filas).slice(0, limite);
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

/* ----------------------------------------------------------------- inicio --- */

/**
 * Lo mas vendido del ultimo anio en la tienda (con foto primero); si no
 * alcanza, se completa con productos con foto. Forma del catalogo.
 */
let inicio = null;

export const masVendidosWeb = async (n = 8) => {
    if (inicio && inicio.n === n && Date.now() - inicio.leido < MINUTOS_ARBOL * 60_000) return inicio.valor;
    const vendidos = await consultar(
        `SELECT x.*, ${EXTRAS} FROM (
            SELECT ${COLUMNAS}, s.piezas
              FROM (SELECT c.num_parte, sum(c.cantidad) AS piezas
                      FROM concepto c JOIN venta v ON v."idVenta" = c.idventa
                     WHERE v.status = 'A' AND c.cantidad > 0 AND v.fecha_venta > current_date - 365
                     GROUP BY c.num_parte) s
              JOIN producto p ON p.num_parte = s.num_parte
              JOIN detalle d ON d.num_parte = p.num_parte AND d.idsucursal = (SELECT idsucursal FROM sucursal WHERE sucursal = 'WEB' LIMIT 1)
              LEFT JOIN grupo g ON g.idgrupo = p.idgrupo
              LEFT JOIN categoria c ON c.idcategoria = p.idcategoria
             WHERE p.status = 'A' AND d.precio > 0
             ORDER BY s.piezas DESC, p.descripcion
             LIMIT $1) x ORDER BY x.piezas DESC, x.descripcion`,
        [n]
    );
    // Sin ventas suficientes se completa con piezas con foto, para que la fila no quede corta.
    const faltan = n - vendidos.length;
    const relleno = faltan > 0
        ? await consultar(
            `SELECT x.*, ${EXTRAS} FROM (
                SELECT ${COLUMNAS}
                  FROM (SELECT DISTINCT num_parte FROM imagenes) f
                  JOIN producto p ON p.num_parte = f.num_parte
                  JOIN detalle d ON d.num_parte = p.num_parte AND d.idsucursal = (SELECT idsucursal FROM sucursal WHERE sucursal = 'WEB' LIMIT 1)
                  LEFT JOIN grupo g ON g.idgrupo = p.idgrupo
                  LEFT JOIN categoria c ON c.idcategoria = p.idcategoria
                 WHERE p.status = 'A' AND d.precio > 0 AND NOT (p.num_parte = ANY($2::varchar[]))
                 ORDER BY d.existencia > 0 DESC, p.descripcion
                 LIMIT $1) x`,
            [faltan, vendidos.map((v) => v.num_parte)]
        )
        : [];
    const valor = [...vendidos, ...relleno];
    inicio = { n, leido: Date.now(), valor };
    return valor;
};
