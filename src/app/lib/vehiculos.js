/**
 * Vehiculos: marca, modelo y anio, como el selector de ztellarcar.
 *
 * El catalogo de refautomex no tiene compatibilidades: producto.idmarca es
 * VOLKSWAGEN en todo (tambien en piezas de Tsuru) y mod_ini/mod_fin estan
 * vacios. Lo que si dice para que auto es cada pieza es la descripcion:
 * "MAZA DELANTERA GOLF JETTA A2 A3 DERBY", "FILTRO AIRE TIIDA TODOS IMP". Este
 * modulo lee eso. Lo usan la tienda (filtro por vehiculo), Soluciones (kits) y
 * Cotizaciones (la unidad del cliente). No toca la base: sirve en servidor y
 * en navegador.
 *
 * Generaciones de Golf y Jetta: en refacciones VW "A2", "A3", "A4", "MK6"...
 * son la plataforma Golf/Jetta, no un Audi. Si la descripcion nombra Golf o
 * Jetta, la generacion aplica a los que nombra; si no nombra ninguno, a los
 * dos (salvo que diga AUDI). Una pieza de Jetta sin generacion le queda a
 * cualquier anio de Jetta.
 *
 * Los anios son los de venta en Mexico, aproximados: arman la lista de anios
 * del selector y solo filtran en piezas con generacion.
 */

const ESTE_ANIO = new Date().getFullYear();
const HOY = ESTE_ANIO + 1;

// [claves de la descripcion, desde, hasta]. Una clave de dos palabras va con
// espacio ("X TRAIL"): se busca como palabras seguidas.
const GENERACIONES = {
    Golf: [
        [['A2'], 1987, 1992],
        [['A3'], 1993, 1999],
        [['A4', 'MK4'], 1999, 2010],
        [['A5', 'MK5'], 2006, 2009],
        [['A6', 'MK6'], 2010, 2014],
        [['A7', 'MK7'], 2014, 2021],
        [['MK8'], 2022, HOY],
    ],
    Jetta: [
        [['A2'], 1988, 1992],
        [['A3'], 1993, 1999],
        [['A4', 'MK4'], 1999, 2015],
        [['A5', 'MK5'], 2005, 2010],
        [['A6', 'MK6'], 2011, 2018],
        [['A7', 'MK7'], 2019, HOY],
    ],
};

const CODIGOS_GENERACION = new Set(Object.values(GENERACIONES).flat().flatMap(([claves]) => claves));

const m = (modelo, claves, desde, hasta = HOY) => ({ modelo, claves, desde, hasta });

// Solo los modelos que se pueden reconocer en la descripcion. Audi no esta:
// en este catalogo "A3" y "A4" son casi siempre Golf/Jetta, no Audi.
export const MARCAS = [
    {
        marca: 'Volkswagen',
        modelos: [
            m('Amarok', ['AMAROK'], 2011, 2022),
            m('Atlantic', ['ATLANTIC'], 1981, 1987),
            m('Beetle', ['BEETLE'], 1998, 2019),
            m('Bora', ['BORA'], 2005, 2010),
            m('Brasilia', ['BRASILIA'], 1974, 1982),
            m('Caddy', ['CADDY'], 2005, 2015),
            m('Caribe', ['CARIBE'], 1977, 1987),
            m('Combi', ['COMBI'], 1970, 2002),
            m('Corsar', ['CORSAR'], 1984, 1988),
            m('CrossFox', ['CROSSFOX'], 2005, 2018),
            m('Derby', ['DERBY'], 1995, 2009),
            m('Eurovan', ['EUROVAN'], 1992, 2003),
            m('Gol', ['GOL'], 2009, 2023),
            m('Golf', ['GOLF'], 1987),
            m('Jetta', ['JETTA'], 1988),
            m('Lupo', ['LUPO'], 2005, 2009),
            m('Passat', ['PASSAT'], 1998, 2019),
            m('Pointer', ['POINTER'], 1997, 2009),
            m('Polo', ['POLO'], 2002, 2023),
            m('Safari', ['SAFARI'], 1970, 1979),
            m('Saveiro', ['SAVEIRO'], 2010, 2023),
            m('Sedán', ['SEDAN', 'VOCHO'], 1967, 2003),
            m('Sharan', ['SHARAN'], 1997, 2010),
            m('Tiguan', ['TIGUAN'], 2009),
            m('Transporter', ['TRANSPORTER'], 2004),
            m('Vento', ['VENTO'], 2014, 2025),
        ],
    },
    {
        marca: 'Nissan',
        modelos: [
            m('Altima', ['ALTIMA'], 1993),
            m('Frontier', ['FRONTIER'], 1998),
            m('March', ['MARCH'], 2011),
            m('NP300', ['NP300'], 2008),
            m('Pick-up D21', ['D21'], 1993, 2008),
            m('Platina', ['PLATINA'], 2002, 2010),
            m('Sentra', ['SENTRA'], 1991),
            m('Tiida', ['TIIDA'], 2007, 2018),
            m('Tsuru', ['TSURU'], 1984, 2017),
            m('Urvan', ['URVAN'], 1989),
            m('Versa', ['VERSA'], 2012),
            m('X-Trail', ['XTRAIL', 'X TRAIL'], 2002),
        ],
    },
    {
        marca: 'SEAT',
        modelos: [
            m('Córdoba', ['CORDOBA'], 1996, 2009),
            m('Ibiza', ['IBIZA'], 1996),
            m('León', ['LEON'], 2000),
            m('Toledo', ['TOLEDO'], 1999, 2018),
        ],
    },
    {
        marca: 'Chevrolet',
        modelos: [
            m('Aveo', ['AVEO'], 2008),
            m('Beat', ['BEAT'], 2018),
            m('Chevy', ['CHEVY'], 1994, 2012),
            m('Corsa', ['CORSA'], 2002, 2008),
            m('Cruze', ['CRUZE'], 2010, 2019),
            m('Matiz', ['MATIZ'], 2004, 2015),
            m('Sonic', ['SONIC'], 2012, 2017),
            m('Spark', ['SPARK'], 2011, 2022),
        ],
    },
    {
        marca: 'Renault',
        modelos: [
            m('Clio', ['CLIO'], 2001, 2010),
            m('Kangoo', ['KANGOO'], 2004, 2013),
        ],
    },
    {
        marca: 'Ford',
        modelos: [
            m('Fiesta', ['FIESTA'], 2000, 2019),
            m('Focus', ['FOCUS'], 1999, 2018),
        ],
    },
];

const GOLF_JETTA = ['Golf', 'Jetta'];

/** "Bomba agua A4" -> ['BOMBA', 'AGUA', 'A4']: mayusculas, sin acentos. */
export const palabrasDe = (texto) => String(texto || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^A-Z0-9]+/)
    .filter(Boolean);

const tieneClave = (palabras, texto, clave) => (clave.includes(' ')
    ? ` ${texto} `.includes(` ${clave} `)
    : palabras.has(clave));

const rangosDe = (modelo) => GENERACIONES[modelo.modelo]?.map(([, desde, hasta]) => [desde, hasta])
    ?? [[modelo.desde, modelo.hasta]];

/** Los anios de un modelo, del mas nuevo al mas viejo. */
export const aniosDe = (marca, modelo) => {
    const def = buscarModelo(marca, modelo);
    if (!def) return [];
    const anios = new Set();
    rangosDe(def).forEach(([desde, hasta]) => {
        for (let anio = desde; anio <= Math.min(hasta, HOY); anio += 1) anios.add(anio);
    });
    return [...anios].sort((a, b) => b - a);
};

export const buscarModelo = (marca, modelo) => MARCAS
    .find((item) => item.marca === marca)?.modelos.find((item) => item.modelo === modelo) ?? null;

/**
 * Para que autos dice ser una pieza: [{ marca, modelo, rangos }]. `rangos` son
 * los [desde, hasta] de las generaciones que nombra, o null si le queda a
 * cualquier anio del modelo.
 */
export const vehiculosDe = (descripcion) => {
    const lista = palabrasDe(descripcion);
    const palabras = new Set(lista);
    const texto = lista.join(' ');
    const codigos = lista.filter((palabra) => CODIGOS_GENERACION.has(palabra));

    const encontrados = [];
    MARCAS.forEach(({ marca, modelos }) => {
        modelos.forEach((modelo) => {
            if (modelo.claves.some((clave) => tieneClave(palabras, texto, clave))) {
                encontrados.push({ marca, modelo: modelo.modelo });
            }
        });
    });

    const nombraGolfJetta = encontrados.some((v) => GOLF_JETTA.includes(v.modelo));
    if (codigos.length && !nombraGolfJetta && !palabras.has('AUDI')) {
        GOLF_JETTA.forEach((modelo) => encontrados.push({ marca: 'Volkswagen', modelo }));
    }

    return encontrados.map((vehiculo) => {
        const generaciones = GENERACIONES[vehiculo.modelo];
        const nombradas = generaciones?.filter(([claves]) => claves.some((clave) => codigos.includes(clave)));
        return {
            ...vehiculo,
            rangos: nombradas?.length ? nombradas.map(([, desde, hasta]) => [desde, hasta]) : null,
        };
    });
};

/* --------------------------------------------- compatibilidades de Optimo */

// Las piezas de Optimo traen sus vehiculos (tabla producto_vehiculo, la tienda
// los recibe como [marca, modelo, desde, hasta]). Sus nombres se acomodan a
// los del diccionario para que "Seat" y "SEAT", o "D21" y "Pick-up D21", sean
// el mismo auto en el selector.
const normal = (texto) => String(texto ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
const MARCA_CANONICA = new Map(MARCAS.map(({ marca }) => [normal(marca), marca]));
const MODELO_CANONICO = new Map(MARCAS.flatMap(({ marca, modelos }) => modelos.flatMap(({ modelo, claves }) => [
    [`${normal(marca)}|${normal(modelo)}`, modelo],
    ...claves.map((clave) => [`${normal(marca)}|${normal(clave)}`, modelo]),
])));

export const marcaCanonica = (marca) => MARCA_CANONICA.get(normal(marca)) ?? String(marca ?? '').trim();
export const modeloCanonico = (marca, modelo) => MODELO_CANONICO.get(`${normal(marca)}|${normal(modelo)}`) ?? String(modelo ?? '').trim();

/**
 * Los vehiculos de una pieza: los de Optimo si los trae, si no los que dice su
 * descripcion. Acepta el producto ({ descripcion, vehiculos }) o solo la
 * descripcion. Mismo formato que vehiculosDe.
 */
export const vehiculosDeProducto = (producto) => {
    if (typeof producto === 'string') return vehiculosDe(producto);
    const propios = producto?.vehiculos;
    if (Array.isArray(propios) && propios.length) {
        return propios.map((v) => {
            const [marca, modelo, desde, hasta] = Array.isArray(v) ? v : [v.marca, v.modelo, v.desde, v.hasta];
            return {
                marca: marcaCanonica(marca),
                modelo: modeloCanonico(marca, modelo),
                rangos: desde == null && hasta == null ? null : [[desde ?? 0, hasta ?? 9999]],
            };
        });
    }
    return vehiculosDe(producto?.descripcion);
};

/** Si la pieza (producto o descripcion) le queda al vehiculo ({ marca, modelo, anio? }). */
export const quedaEn = (producto, vehiculo) => {
    if (!vehiculo?.marca || !vehiculo?.modelo) return true;
    const anio = Number(vehiculo.anio) || null;
    const marca = normal(vehiculo.marca);
    const modelo = normal(vehiculo.modelo);
    return vehiculosDeProducto(producto).some((v) => normal(v.marca) === marca
        && normal(v.modelo) === modelo
        && (!anio || !v.rangos || v.rangos.some(([desde, hasta]) => anio >= desde && anio <= hasta)));
};

const PRIMER_ANIO = 1950;

/**
 * Marcas y modelos para el selector: [{ marca, modelos: [{ modelo, cuantos, anios }] }].
 * Con `productos` (o descripciones) solo salen los autos que tienen piezas,
 * con cuantas y los anios que cubren; la marca con mas piezas primero. Sin
 * ellos, todo el diccionario (Cotizaciones: cualquier auto del cliente).
 */
export const arbolDeVehiculos = (productos) => {
    if (!productos) {
        return MARCAS.map(({ marca, modelos }) => ({
            marca,
            modelos: modelos.map(({ modelo }) => ({ modelo, cuantos: null, anios: aniosDe(marca, modelo) })),
        }));
    }
    const autos = new Map();
    productos.forEach((producto) => {
        const vistos = new Set();
        vehiculosDeProducto(producto).forEach((v) => {
            const clave = `${normal(v.marca)}|${normal(v.modelo)}`;
            if (!v.marca || !v.modelo) return;
            if (!autos.has(clave)) autos.set(clave, { marca: v.marca, modelo: v.modelo, cuantos: 0, anios: new Set() });
            const auto = autos.get(clave);
            if (!vistos.has(clave)) auto.cuantos += 1;
            vistos.add(clave);
            const rangos = v.rangos ?? rangosDe(buscarModelo(v.marca, v.modelo) ?? { desde: PRIMER_ANIO, hasta: HOY });
            rangos.forEach(([desde, hasta]) => {
                for (let anio = Math.max(desde, PRIMER_ANIO); anio <= Math.min(hasta, HOY); anio += 1) auto.anios.add(anio);
            });
        });
    });
    const porMarca = new Map();
    autos.forEach((auto) => {
        if (!porMarca.has(auto.marca)) porMarca.set(auto.marca, []);
        porMarca.get(auto.marca).push({ modelo: auto.modelo, cuantos: auto.cuantos, anios: [...auto.anios].sort((a, b) => b - a) });
    });
    return [...porMarca]
        .map(([marca, modelos]) => ({
            marca,
            total: modelos.reduce((n, m) => n + m.cuantos, 0),
            modelos: modelos.sort((a, b) => a.modelo.localeCompare(b.modelo, 'es', { numeric: true })),
        }))
        .sort((a, b) => b.total - a.total || a.marca.localeCompare(b.marca, 'es'))
        .map(({ marca, modelos }) => ({ marca, modelos }));
};

/** "Volkswagen Jetta 2005" (sin anio: "Volkswagen Jetta"). */
export const etiquetaVehiculo = (vehiculo) => (vehiculo
    ? [vehiculo.marca, vehiculo.modelo, vehiculo.anio].filter(Boolean).join(' ')
    : '');

/** "Jetta 2005". */
export const etiquetaCorta = (vehiculo) => (vehiculo
    ? [vehiculo.modelo, vehiculo.anio].filter(Boolean).join(' ')
    : '');

/** Para la URL: "Volkswagen|Jetta|2005" (el anio es opcional). */
export const vehiculoAParametro = (vehiculo) => [vehiculo.marca, vehiculo.modelo, vehiculo.anio]
    .filter(Boolean).join('|');

/**
 * Lo contrario de vehiculoAParametro; null si no trae marca y modelo. No se
 * valida contra el diccionario: los autos de Optimo (Kia, Toyota...) no estan
 * ahi. Si el auto no tiene piezas, el filtro simplemente no encuentra nada.
 */
export const vehiculoDeParametro = (valor) => {
    const [marca, modelo, anioTexto] = String(valor || '').split('|').map((parte) => parte.trim().slice(0, 80));
    if (!marca || !modelo) return null;
    const anio = Number(anioTexto);
    return Number.isInteger(anio) && anio >= PRIMER_ANIO && anio <= HOY
        ? { marca: marcaCanonica(marca), modelo: modeloCanonico(marca, modelo), anio }
        : { marca: marcaCanonica(marca), modelo: modeloCanonico(marca, modelo) };
};
