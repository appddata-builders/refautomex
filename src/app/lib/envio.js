/**
 * Envio y reglas de la tienda en linea, las de ztellarcar (lib/shipping.ts,
 * lib/shipping-zone.ts, lib/format.ts y lib/delivery.ts). Las usan el carrito
 * y /api/create-checkout-session, que vuelve a calcular todo con la base.
 *
 * Por tamano de paquete: la subcategoria dice el tamano de cada pieza; un
 * pedido paga la tarifa de su paquete mas grande, y las piezas voluminosas
 * pagan por pieza y nunca van gratis. Solo se envia a CDMX y Estado de
 * Mexico; fuera de ahi un asesor cotiza por WhatsApp.
 */
import { slugDeGrupo } from '@/app/lib/categorias-tienda.mjs';

/** Compra minima en refacciones, antes del envio; el servidor la vuelve a revisar. */
export const COMPRA_MINIMA = 400;

/** Entrega de 1 a DIAS_ENTREGA dias habiles despues del pago. */
export const DIAS_ENTREGA = 5;

export const TARIFAS = {
    chico: { cuota: 149, gratisDesde: 999, porPieza: false },
    mediano: { cuota: 269, gratisDesde: 2499, porPieza: false },
    voluminoso: { cuota: 649, gratisDesde: null, porPieza: true },
};

export const CLASES = ['chico', 'mediano', 'voluminoso'];
const RANGO = { chico: 0, mediano: 1, voluminoso: 2 };

// "categoria/subcategoria" de ztellarcar -> tamano; lo que no esta va como chico.
const CLASE_DE = {
    'carroceria/Cofres': 'voluminoso',
    'carroceria/Puertas': 'voluminoso',
    'carroceria/Facias': 'voluminoso',
    'carroceria/Defensas': 'voluminoso',
    'carroceria/Salpicaderas': 'voluminoso',
    'carroceria/Tapas de cajuela y batea': 'voluminoso',
    'carroceria/Costados': 'voluminoso',
    'carroceria/Marcos y refuerzos': 'voluminoso',
    'carroceria/Parrillas': 'mediano',
    'carroceria/Tolvas': 'mediano',
    'carroceria/Cañuelas': 'mediano',
    'iluminacion/Faros': 'mediano',
    'iluminacion/Calaveras': 'mediano',
    'direccion/Cajas de dirección': 'mediano',
    'direccion/Flechas': 'mediano',
    'enfriamiento/Radiadores': 'mediano',
    'enfriamiento/Motoventiladores': 'mediano',
    'frenos/Discos de freno': 'mediano',
    'frenos/Tambores de freno': 'mediano',
    'suspension/Amortiguadores': 'mediano',
    'suspension/Mangos': 'mediano',
    'clutch/Kits de clutch': 'mediano',
    // DAPESA
    'electrico/Marchas y alternadores': 'mediano',
    'transmision/Semiejes y flechas de mando': 'voluminoso',
    'transmision/Cardanes y soportes': 'mediano',
    'transmision/Diferencial': 'mediano',
    'suspension/Resortes y bolsas de aire': 'mediano',
    'motor/Árboles de levas': 'mediano',
    'industrial/Mangueras industriales': 'mediano',
};

/**
 * El tamano de paquete de un producto de refautomex: por su grupo (la
 * categoria de ztellarcar) y su categoria (la subcategoria). Los productos
 * propios, con grupos que ztellarcar no tiene, van como chico.
 */
export const claseEnvio = ({ grupo, categoria }) => CLASE_DE[`${slugDeGrupo(grupo)}/${categoria ?? ''}`] ?? 'chico';

/**
 * { costo, clase, piezas, faltaParaGratis } de un pedido. `paquetes` es
 * [{ clase, cantidad }] y `subtotal` lo de refacciones antes de descuentos.
 * faltaParaGratis es null cuando ese pedido no puede ir gratis.
 */
export const cotizarEnvio = (paquetes, subtotal) => {
    const clase = paquetes.reduce(
        (mayor, p) => (p.cantidad > 0 && RANGO[p.clase] > RANGO[mayor] ? p.clase : mayor),
        'chico'
    );
    const tarifa = TARIFAS[clase];
    if (tarifa.porPieza) {
        const piezas = paquetes.reduce((n, p) => n + (p.clase === clase ? Math.max(0, p.cantidad) : 0), 0);
        return { costo: tarifa.cuota * piezas, clase, piezas, faltaParaGratis: null };
    }
    if (tarifa.gratisDesde === null) return { costo: tarifa.cuota, clase, piezas: 0, faltaParaGratis: null };
    const falta = Math.max(0, tarifa.gratisDesde - subtotal);
    return { costo: falta > 0 ? tarifa.cuota : 0, clase, piezas: 0, faltaParaGratis: falta };
};

/** SEPOMEX: CDMX 01000-16999, Estado de Mexico 50000-57999. */
const RANGOS_CP = [[1000, 16999], [50000, 57999]];

export const esCodigoPostal = (cp) => /^\d{5}$/.test(String(cp ?? ''));

/** Si se envia a ese C.P. (CDMX y Estado de Mexico). */
export const enviaA = (cp) => esCodigoPostal(cp) && RANGOS_CP.some(([desde, hasta]) => Number(cp) >= desde && Number(cp) <= hasta);
