/**
 * El precio de la tienda en linea (WEB), con la regla de ztellarcar
 * (ztellarcar/lib/logistic/pricing.ts): 30% sobre el costo del proveedor sin
 * IVA, y encima la comision de Stripe con tarjeta y el IVA de la venta. Las
 * piezas que quedarian debajo de la compra minima llevan 35%: solo se envian
 * junto con otras.
 *
 *   precio = (costo x (1 + margen) x 1.16 + 3 x 1.16) / (1 - 3.6% x 1.16)   al peso hacia arriba
 *
 * En refautomex `detalle.costo` va sin IVA, igual que la lista de Optimo, asi
 * que `costo` aqui es ese numero. Lo usan scripts/optimo-importar.mjs (y el
 * servidor si algun dia recalcula). Es .mjs para que node lo cargue sin Next.
 */

export const IVA = 0.16;
export const MARGEN = 0.3;
export const MARGEN_PIEZA_CHICA = 0.35;
export const PRECIO_PIEZA_CHICA = 400;
export const STRIPE_PCT = 0.036;
export const STRIPE_FIJO = 3;

const precioCon = (costo, margen) => {
    const neto = costo * (1 + margen) * (1 + IVA) + STRIPE_FIJO * (1 + IVA);
    const bruto = neto / (1 - STRIPE_PCT * (1 + IVA));
    return Math.ceil(Math.round(bruto * 100) / 100);
};

export const margenPara = (costo) => (precioCon(costo, MARGEN) < PRECIO_PIEZA_CHICA ? MARGEN_PIEZA_CHICA : MARGEN);

/** Costo sin IVA -> precio en la tienda, en pesos enteros. */
export const precioTienda = (costo) => precioCon(costo, margenPara(costo));

/** Lo que refautomex guarda en `detalle.utilidad`: precio / (costo x 1.16). */
export const utilidadDe = (precio, costo) => (costo > 0 ? Math.round((precio / (costo * (1 + IVA))) * 10000) / 10000 : 0);

/** Lo que refautomex guarda en `detalle.aiva`: el precio sin IVA. */
export const sinIva = (precio) => Math.round((precio / (1 + IVA)) * 100) / 100;
