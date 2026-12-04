/**
 * /api/resumen - el Inicio del panel (lib/resumen-panel-db.js).
 *
 *   GET ?sucursal=<id>   { hoy, perfil, sucursal, sucursales, flujo, alertas, promociones, ventas }
 *
 * Pide sesion de empleado activo. Lo que trae depende de quien pregunta: las
 * ventas solo si su perfil ve Estadistico, y solo un admin escoge sucursal.
 * En desarrollo `?fecha=YYYY-MM-DD` arma el tablero como si fuera ese dia.
 */
import { NextResponse } from 'next/server';

import { exigirEmpleado } from '@/app/lib/sesion-auth';
import { leerPermisos } from '@/app/lib/permisos-menu-db';
import { leerResumen } from '@/app/lib/resumen-panel-db';

export const dynamic = 'force-dynamic';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request) {
  const acceso = await exigirEmpleado(request);
  if (!acceso.usuario) return NextResponse.json({ error: acceso.mensaje }, { status: acceso.estado });

  const { searchParams } = new URL(request.url);
  const fecha = searchParams.get('fecha');
  // Mediodia de la Ciudad de Mexico (UTC-6) de ese dia.
  const ahora = process.env.NODE_ENV !== 'production' && FECHA.test(fecha || '')
    ? new Date(`${fecha}T18:00:00Z`)
    : new Date();

  try {
    const resumen = await leerResumen({
      usuario: acceso.usuario,
      permisos: await leerPermisos(),
      sucursal: searchParams.get('sucursal'),
      ahora,
    });
    return NextResponse.json(resumen, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[resumen]', error);
    return NextResponse.json({ error: 'No se pudo armar el resumen.' }, { status: 500 });
  }
}
