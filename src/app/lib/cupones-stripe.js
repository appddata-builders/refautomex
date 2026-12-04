/**
 * Buscar y validar un cupon (codigo de promocion de Stripe). Solo servidor:
 * lo usan /api/cupones y create-checkout-session. Las reglas compartidas
 * estan en cupones.js.
 */
import getStripe from '@/app/api/orders/stripe-client';
import { limpiarCodigo } from '@/app/lib/cupones';

const NO_EXISTE = 'Ese cupón no existe o ya no está vigente.';

/**
 * { promo, cupon } si el codigo sirve en la tienda, o { error }. `promo` es el
 * de Stripe (su id va en la sesion de pago); `cupon` lo que ve el navegador.
 */
export const buscarCupon = async (texto) => {
    const codigo = limpiarCodigo(texto);
    if (!codigo) return { error: NO_EXISTE };
    const stripe = await getStripe();
    // Stripe distingue mayusculas al buscar: primero tal cual, luego en mayusculas.
    let promo = null;
    for (const intento of [...new Set([String(texto ?? '').trim(), codigo])].filter(Boolean)) {
        const { data } = await stripe.promotionCodes.list({ code: intento, active: true, limit: 1, expand: ['data.coupon'] });
        if (data[0]) {
            [promo] = data;
            break;
        }
    }
    const cupon = promo?.coupon;
    const ahora = Math.floor(Date.now() / 1000);
    if (!promo || !cupon?.valid || (promo.expires_at && promo.expires_at < ahora)) return { error: NO_EXISTE };
    if (promo.max_redemptions && promo.times_redeemed >= promo.max_redemptions) return { error: NO_EXISTE };
    // Las piezas se cobran como productos sueltos (price_data): un cupon
    // limitado a productos de Stripe no aplicaria a nada.
    if (cupon.applies_to?.products?.length) return { error: 'Ese cupón no aplica en la tienda en línea.' };
    if (cupon.amount_off && cupon.currency !== 'mxn') return { error: 'Ese cupón no es en pesos mexicanos.' };
    const r = promo.restrictions || {};
    const minimo = r.minimum_amount && (!r.minimum_amount_currency || r.minimum_amount_currency === 'mxn')
        ? r.minimum_amount / 100
        : 0;
    return {
        promo,
        cupon: {
            codigo: promo.code,
            tipo: cupon.percent_off ? 'porcentaje' : 'monto',
            valor: cupon.percent_off ?? cupon.amount_off / 100,
            minimo,
        },
    };
};
