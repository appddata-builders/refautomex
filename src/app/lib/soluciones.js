/**
 * Soluciones: kits de refacciones armados para un auto, como en ztellarcar.
 *
 * Un kit es una receta: cada ranura dice que pieza lleva (por como empieza la
 * descripcion: "BALATA ... DEL", "BOMBA AGUA") y cuantas. Para un auto se
 * llena con las piezas de la tienda que le quedan (las que /api/catalogo da
 * para ese auto) y la mas barata va primero. Lo que la tienda no tiene se pide por WhatsApp.
 *
 * Los textos (nombre, sintomas, cada cuando, ranuras) estan en
 * `solutions.kits.<kit>` del JSON de textos, como todo el sitio.
 *
 * A diferencia de ztellarcar no hay descuento por kit: el cobro
 * (create-checkout-session) vuelve a sacar cada precio de la base y no sabe de
 * kits. Si se quiere, va ahi, no en el navegador.
 */
import { palabrasDe } from '@/app/lib/vehiculos';

// `patron` se prueba contra la descripcion en mayusculas y sin acentos,
// palabras separadas por un espacio. `lados`: una por lado (2 piezas).
// `on`: va en el kit salvo que el cliente la quite; false = sugerida.
// `pista`: tiene una linea de ayuda (solutions.kits.<kit>.hints.<id>).
export const KITS = [
    {
        slug: 'afinacion',
        ranuras: [
            // "Filtro enroscable aceite" es como DAPESA nombra los de rosca
            { id: 'aceite', patron: /^FILTRO( DE)?( ENROSCABLE)? ACEITE/, on: true },
            { id: 'aire', patron: /^FILTRO( DE)? AIRE(?! ACONDICIONADO)/, on: true },
            { id: 'gasolina', patron: /^FILTRO( DE)?( ENROSCABLE)? (GASOLINA|COMBUSTIBLE)/, on: true },
            { id: 'bujias', patron: /^BUJIA/, cantidad: 4, on: true, pista: true },
            { id: 'cabina', patron: /^FILTRO( DE)? (CABINA|POLEN)/, on: false, pista: true },
        ],
    },
    {
        slug: 'frenos',
        ranuras: [
            { id: 'balatasDel', patron: /^BALATAS? .*\bDEL/, on: true, pista: true },
            // DAPESA: "Disco ventilado delantero", "Rotor ... delantero"
            { id: 'discos', patron: /^(?!.*\bTRASER)(DISCOS? (DE )?FRENO|(DISCOS?|ROTOR(ES)?) .*\bDELANTER)/, lados: true, on: true },
            { id: 'balatasTras', patron: /^BALATAS? .*\bTRAS/, on: true, pista: true },
            { id: 'tambores', patron: /^TAMBOR/, lados: true, on: false },
            { id: 'cilindros', patron: /^CILINDRO (DE )?RUEDA/, lados: true, on: false, pista: true },
        ],
    },
    {
        slug: 'suspension',
        ranuras: [
            // Los de cajuela, cofre o quinta puerta no son de suspension.
            { id: 'amortDel', patron: /^AMORTIGUADOR(ES)? (?!.*(CAJUELA|COFRE|QUINTA|PUERTA)).*\bDEL/, lados: true, on: true },
            { id: 'amortTras', patron: /^AMORTIGUADOR(ES)? (?!.*(CAJUELA|COFRE|QUINTA|PUERTA)).*\bTRAS/, lados: true, on: true },
            { id: 'bases', patron: /^BASES? (DE |PARA |P )?AMORTIGUADOR/, lados: true, on: true },
            { id: 'horquillas', patron: /^HORQUILLA (?!.*(CLUTCH|REVERSA|VELOCIDAD|MARCHA))/, lados: true, on: true },
            { id: 'rotulas', patron: /^ROTULA/, lados: true, on: true, pista: true },
            { id: 'estabilizadores', patron: /^(TORNILLO )?ESTAB(ILIZADOR)? (?!.*TANQUE)/, lados: true, on: false },
            { id: 'bieletas', patron: /^BIELETA/, lados: true, on: false },
            // Solo las de direccion: tambien hay terminales de cable y de bateria.
            // DAPESA las llama "Terminal exterior derecha/izquierda"
            { id: 'terminales', patron: /^TERMINAL (VARILLA |VAR )?(DIR|DIRECC|DIRECCION|DIRECION)\b|^TERMINAL (EXTERIOR|EXT)\b/, lados: true, on: false },
        ],
    },
    {
        slug: 'distribucion',
        ranuras: [
            // Uno "con bomba" traeria una segunda bomba junto con la de abajo.
            { id: 'kit', patron: /^(?!.*\bCON BOMBA\b)(KIT (DE )?(DISTRIBUCION|CADENA)|BANDAS? (DE )?(DISTRIBUCION|TIEMPO))/, on: true },
            { id: 'bomba', patron: /^BOMBAS? (DE )?(AGUA|REFRIGERANTE)/, on: true, pista: true },
            // El de distribucion, no el de la banda de accesorios.
            { id: 'tensor', patron: /^TENSOR(?!.*ACCESORIO)/, on: false, pista: true },
        ],
    },
    {
        slug: 'enfriamiento',
        ranuras: [
            // Sin los de aceite ni los de calefaccion (defroster).
            { id: 'radiador', patron: /^RADIADOR (?!.*(ACEITE|DEFROSTER|CALEFACCION))/, on: true, pista: true },
            { id: 'deposito', patron: /^DEPOSITO (?!.*(DIRECCION|HIDRAULIC|FRENO|LIMPIA|CLUTCH|GASOLINA|CARBON))/, on: true },
            { id: 'termostato', patron: /^TERMOSTATO/, on: true },
            { id: 'toma', patron: /^TOMA (DE )?AGUA/, on: false },
            { id: 'bomba', patron: /^BOMBAS? (DE )?(AGUA|REFRIGERANTE)/, on: false },
            { id: 'motoventilador', patron: /^MOTOVENTILADOR/, on: false },
        ],
    },
    {
        slug: 'clutch',
        ranuras: [
            { id: 'kit', patron: /^KIT (DE )?(CLUTCH|EMBRAGUE)/, on: true },
            { id: 'collarin', patron: /^COLLARIN/, on: true, pista: true },
            { id: 'bomba', patron: /^BOMBA (DE )?CLUTCH/, on: false },
            { id: 'horquilla', patron: /^HORQUILLA (DE )?CLUTCH/, on: false },
        ],
    },
];

export const buscarKit = (slug) => KITS.find((kit) => kit.slug === slug) ?? null;

// El WhatsApp de la tienda (el del boton flotante), con lada de Mexico: sin
// ella wa.me lee el 56 como lada de Chile.
const WHATSAPP_TIENDA = '525639557232';

export const enlaceWhatsappTienda = (texto) => `https://wa.me/${WHATSAPP_TIENDA}?text=${encodeURIComponent(texto)}`;

export const piezasDeRanura = (ranura) => (ranura.lados ? 2 : ranura.cantidad ?? 1);

// Con el catalogo de Optimo son miles de productos por ranura: el texto
// normalizado de cada uno se calcula una vez.
const textos = new WeakMap();
const textoDe = (producto) => {
    if (!textos.has(producto)) textos.set(producto, palabrasDe(producto.descripcion).join(' '));
    return textos.get(producto);
};

// El lado que dice la descripcion: 'D', 'I' o null (ninguno, o los dos: "DERECHO/IZQUIERDO").
const ladoDe = (texto) => {
    const der = /\b(DERECH[OA]S?|DER)\b/.test(texto);
    const izq = /\b(IZQUIERD[OA]S?|IZQ)\b/.test(texto);
    return der === izq ? null : der ? 'D' : 'I';
};
// Su gemela del otro lado se llama igual: "HORQUILLA INFERIOR DERECHA KIA RIO" / "...IZQUIERDA...".
const espejo = (texto) => texto.replace(/\bDERECH([OA]S?)\b/g, 'IZQUIERD$1').replace(/\bDER\b/g, 'IZQ');

// "Filtro aire Kia Rio 1.5 01-05": los rangos de anios que dice la descripcion.
const anioDe = (texto) => {
    const n = Number(texto);
    if (texto.length === 4) return n;
    return n >= 50 ? 1900 + n : 2000 + n;
};
const rangosDe = (descripcion) => [...` ${descripcion} `.matchAll(/(?<![\d.])((?:19|20)\d{2}|\d{2})\s*[-/]\s*((?:19|20)\d{2}|\d{2})(?![\d.])/g)]
    .map((m) => [anioDe(m[1]), anioDe(m[2])].sort((a, b) => a - b));
// Una pieza sin anios en sus vehiculos le queda a cualquiera en el catalogo; en un kit, si su descripcion dice
// otros anios (ninguno de sus rangos), no: la banda de un Rio 01-05 no va en el kit de un Rio 2015.
const delAnio = (producto, anio) => {
    const rangos = anio ? rangosDe(producto.descripcion) : [];
    return !rangos.length || rangos.some(([desde, hasta]) => anio >= desde && anio <= hasta);
};

/** Lo que se agrega al carrito por una ranura: [producto, cantidad], una pieza o la derecha con su izquierda. */
const opcionDe = (lineas) => ({
    clave: lineas.map(([p]) => p.num_parte).join('+'),
    lineas,
    producto: lineas[0][0],
    descripcion: lineas.map(([p]) => p.descripcion).join(' + '),
    precio: lineas.reduce((suma, [p, cantidad]) => suma + Number(p.precio) * cantidad, 0),
});

/**
 * El kit para un auto: cada ranura con sus `opciones` (lo que la tienda tiene
 * de esa pieza para el auto, la mas barata primero). En una ranura por lado
 * nunca van dos piezas del mismo lado: una derecha va con su izquierda.
 */
export const armarKit = (kit, vehiculo, productos) => kit.ranuras.map((ranura) => {
    const piezas = piezasDeRanura(ranura);
    // `productos` ya son los del auto (/api/catalogo?para=, por marca, modelo y anio): leer el auto de la
    // descripcion otra vez descartaba casi todo ("GM Astra", "Kia Rio" no se reconocen ahi)
    const anio = Number(vehiculo?.anio) || null;
    const aptos = productos
        .filter((producto) => Number(producto.precio) > 0 && ranura.patron.test(textoDe(producto)) && delAnio(producto, anio))
        .sort((a, b) => Number(a.precio) - Number(b.precio));
    let opciones;
    if (!ranura.lados) opciones = aptos.map((p) => opcionDe([[p, piezas]]));
    else {
        const izquierdas = aptos.filter((p) => ladoDe(textoDe(p)) === 'I');
        const pares = aptos.filter((p) => ladoDe(textoDe(p)) === 'D').flatMap((der) => {
            const izq = izquierdas.find((p) => textoDe(p) === espejo(textoDe(der))) ?? izquierdas[0];
            return izq ? [opcionDe([[der, 1], [izq, 1]])] : [];
        });
        opciones = [...aptos.filter((p) => !ladoDe(textoDe(p))).map((p) => opcionDe([[p, piezas]])), ...pares]
            .sort((a, b) => a.precio - b.precio);
    }
    return { ...ranura, piezas, opciones };
});

/** Cuantas ranuras de un kit tienen al menos una pieza en la tienda para ese auto. */
export const cobertura = (kit, vehiculo, productos) => {
    const ranuras = armarKit(kit, vehiculo, productos);
    return { conPiezas: ranuras.filter((r) => r.opciones.length).length, total: ranuras.length };
};
