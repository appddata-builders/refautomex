/**
 * Soluciones: kits de refacciones armados para un auto, como en ztellarcar.
 *
 * Un kit es una receta: cada ranura dice que pieza lleva (por como empieza la
 * descripcion: "BALATA ... DEL", "BOMBA AGUA") y cuantas. Para un auto se
 * llena con las piezas de la tienda que le quedan (quedaEn de vehiculos.js) y
 * la mas barata va primero. Lo que la tienda no tiene se pide por WhatsApp.
 *
 * Los textos (nombre, sintomas, cada cuando, ranuras) estan en
 * `solutions.kits.<kit>` del JSON de textos, como todo el sitio.
 *
 * A diferencia de ztellarcar no hay descuento por kit: el cobro
 * (create-checkout-session) vuelve a sacar cada precio de la base y no sabe de
 * kits. Si se quiere, va ahi, no en el navegador.
 */
import { palabrasDe, quedaEn } from '@/app/lib/vehiculos';

// `patron` se prueba contra la descripcion en mayusculas y sin acentos,
// palabras separadas por un espacio. `lados`: una por lado (2 piezas).
// `on`: va en el kit salvo que el cliente la quite; false = sugerida.
// `pista`: tiene una linea de ayuda (solutions.kits.<kit>.hints.<id>).
export const KITS = [
    {
        slug: 'afinacion',
        ranuras: [
            { id: 'aceite', patron: /^FILTRO( DE)? ACEITE/, on: true },
            { id: 'aire', patron: /^FILTRO( DE)? AIRE(?! ACONDICIONADO)/, on: true },
            { id: 'gasolina', patron: /^FILTRO( DE)? (GASOLINA|COMBUSTIBLE)/, on: true },
            { id: 'bujias', patron: /^BUJIA/, cantidad: 4, on: true, pista: true },
            { id: 'cabina', patron: /^FILTRO( DE)? (CABINA|POLEN)/, on: false, pista: true },
        ],
    },
    {
        slug: 'frenos',
        ranuras: [
            { id: 'balatasDel', patron: /^BALATAS? .*\bDEL/, on: true, pista: true },
            { id: 'discos', patron: /^DISCOS? (DE )?FRENO/, lados: true, on: true },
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
            { id: 'bases', patron: /^BASES? (DE )?AMORTIGUADOR/, lados: true, on: true },
            { id: 'horquillas', patron: /^HORQUILLA (?!.*(CLUTCH|REVERSA|VELOCIDAD))/, lados: true, on: true },
            { id: 'rotulas', patron: /^ROTULA/, lados: true, on: true, pista: true },
            { id: 'estabilizadores', patron: /^(TORNILLO )?ESTAB(ILIZADOR)? (?!.*TANQUE)/, lados: true, on: false },
            { id: 'bieletas', patron: /^BIELETA/, lados: true, on: false },
            // Solo las de direccion: tambien hay terminales de cable y de bateria.
            { id: 'terminales', patron: /^TERMINAL (VARILLA |VAR )?(DIR|DIRECC|DIRECCION|DIRECION)\b/, lados: true, on: false },
        ],
    },
    {
        slug: 'distribucion',
        ranuras: [
            { id: 'kit', patron: /^(KIT (DE )?DISTRIBUCION|BANDA (DE )?DISTRIBUCION)/, on: true },
            { id: 'bomba', patron: /^BOMBA (DE )?AGUA/, on: true, pista: true },
            { id: 'tensor', patron: /^TENSOR/, on: false, pista: true },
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
            { id: 'bomba', patron: /^BOMBA (DE )?AGUA/, on: false },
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

/**
 * El kit para un auto: cada ranura con sus `opciones` (productos de la tienda
 * que son esa pieza y le quedan al auto, la mas barata primero).
 */
export const armarKit = (kit, vehiculo, productos) => kit.ranuras.map((ranura) => ({
    ...ranura,
    piezas: piezasDeRanura(ranura),
    opciones: productos
        .filter((producto) => Number(producto.precio) > 0
            && ranura.patron.test(textoDe(producto))
            && quedaEn(producto, vehiculo))
        .sort((a, b) => Number(a.precio) - Number(b.precio)),
}));

/** Cuantas ranuras de un kit tienen al menos una pieza en la tienda para ese auto. */
export const cobertura = (kit, vehiculo, productos) => {
    const ranuras = armarKit(kit, vehiculo, productos);
    return { conPiezas: ranuras.filter((r) => r.opciones.length).length, total: ranuras.length };
};
