/**
 * /api/piezas?q=balatas&vehiculo=Volkswagen|Jetta|2012 - hasta 3 piezas de
 * la tienda para lo que escribio el cliente en el asistente, con si le quedan
 * a su auto. Publico, como el catalogo.
 */
import { NextResponse } from 'next/server';

import { buscarPiezas } from '@/app/lib/catalogo-web-db';
import { vehiculoDeParametro } from '@/app/lib/vehiculos';

export const dynamic = 'force-dynamic';

export async function GET(request) {
    const texto = String(request.nextUrl.searchParams.get('q') ?? '').slice(0, 120);
    const vehiculo = vehiculoDeParametro(request.nextUrl.searchParams.get('vehiculo'));
    try {
        return NextResponse.json({ piezas: await buscarPiezas(texto, vehiculo) });
    } catch (error) {
        console.error('[piezas]', error);
        return NextResponse.json({ error: 'No se pudo buscar.' }, { status: 500 });
    }
}
