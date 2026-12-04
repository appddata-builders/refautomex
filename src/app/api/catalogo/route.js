/**
 * /api/catalogo - el catalogo de la tienda por partes (lib/catalogo-web-db.js).
 * Publico: es lo que se ve en Productos.
 *
 *   GET ?q=&cat=&sub=&oferta=1&foto=1&orden=&pagina=&vehiculo=Marca|Modelo|Anio
 *       { productos, total, pagina, paginas, departamentos, tipos }   (Productos)
 *   GET ?partes=A,B,C        { productos }   los del carrito y el checkout
 *   GET ?para=Marca|Modelo|Anio   { productos }   lo que le queda a un auto (Soluciones)
 */
import { NextResponse } from 'next/server';

import { buscarCatalogo, filtrosDeUrl, piezasParaVehiculo, productosPorParte } from '@/app/lib/catalogo-web-db';
import { vehiculoDeParametro } from '@/app/lib/vehiculos';

export const dynamic = 'force-dynamic';

const responder = (cuerpo, segundos) => NextResponse.json(cuerpo, {
    headers: { 'Cache-Control': segundos ? `public, max-age=${segundos}` : 'no-store' },
});

export async function GET(request) {
    const params = request.nextUrl.searchParams;
    try {
        if (params.has('partes')) {
            return responder({ productos: await productosPorParte(params.get('partes')) }, 0);
        }
        if (params.has('para')) {
            return responder({ productos: await piezasParaVehiculo(vehiculoDeParametro(params.get('para'))) }, 60);
        }
        return responder(await buscarCatalogo(filtrosDeUrl(params)), 30);
    } catch (error) {
        console.error('[catalogo]', error);
        return NextResponse.json({ error: 'No se pudo leer el catálogo.' }, { status: 500 });
    }
}
