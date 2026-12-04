/**
 * /api/cupones?codigo=VERANO10 - si un cupon de descuento sirve en la tienda:
 * { cupon: { codigo, tipo, valor, minimo } } o { error }. El resumen del
 * pedido lo usa para mostrar el descuento antes de pagar; el cobro lo vuelve
 * a revisar.
 */
import { NextResponse } from 'next/server';

import { buscarCupon } from '@/app/lib/cupones-stripe';

export const dynamic = 'force-dynamic';

export async function GET(request) {
    try {
        const { cupon, error } = await buscarCupon(request.nextUrl.searchParams.get('codigo'));
        // Un codigo que no sirve es una respuesta normal, no un error del servidor.
        if (error) return NextResponse.json({ error });
        return NextResponse.json({ cupon });
    } catch (fallo) {
        console.error('[cupones]', fallo);
        return NextResponse.json({ error: 'No pudimos revisar el cupón. Intenta de nuevo.' }, { status: 503 });
    }
}
