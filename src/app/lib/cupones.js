/**
 * Cupones de descuento de la tienda. Son los codigos de promocion de Stripe
 * (Panel de Stripe > Cupones > Codigos de promocion): ahi se crean, se
 * pausan y se les pone vigencia, limite de usos o compra minima. El resumen
 * del pedido los valida con /api/cupones y create-checkout-session los
 * vuelve a validar y se los pasa a Stripe, que es quien descuenta.
 *
 * Como en ztellarcar, el descuento es sobre las refacciones (no el envio) y
 * la compra minima y el envio gratis se miden antes del descuento.
 *
 * Un cupon aqui: { codigo, tipo: 'porcentaje' | 'monto', valor, minimo }
 * (valor en % o en pesos; minimo en pesos, 0 si no tiene).
 */

/** Pesos que descuenta `cupon` sobre `subtotal`; 0 si no llega a su minimo. */
export const descuentoDe = (cupon, subtotal) => {
    if (!cupon || !(subtotal > 0) || subtotal < (cupon.minimo || 0)) return 0;
    // Igual que Stripe: el porcentaje sobre los centavos, redondeado.
    if (cupon.tipo === 'porcentaje') return Math.round(subtotal * cupon.valor) / 100;
    return Math.min(cupon.valor, subtotal);
};

export const limpiarCodigo = (texto) => String(texto ?? '').trim().toUpperCase().replace(/\s+/g, '').slice(0, 40);
