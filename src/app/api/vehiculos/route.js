/**
 * /api/vehiculos - marcas, modelos y anios con piezas en la tienda, para el
 * boton "Vehiculo" del menu y el asistente. Publico: es lo mismo que se ve en
 * Productos.
 */
import { NextResponse } from 'next/server';

import { arbolWeb } from '@/app/lib/catalogo-web-db';

export const dynamic = 'force-dynamic';

export async function GET() {
    try {
        return NextResponse.json({ vehiculos: await arbolWeb() }, { headers: { 'Cache-Control': 'public, max-age=300' } });
    } catch (error) {
        console.error('[vehiculos]', error);
        return NextResponse.json({ error: 'No se pudieron leer los vehículos.' }, { status: 500 });
    }
}
