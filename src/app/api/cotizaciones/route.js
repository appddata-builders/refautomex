/**
 * /api/cotizaciones - Ventas > Cotizaciones y la venta de una en Tickets.
 *
 *   GET                         { cotizaciones } de la sucursal
 *   GET ?id=N                   { cotizacion } con sus conceptos y lo de hoy
 *   POST { datos, renglones, totalEsperado }      { idcotizacion, folio }
 *   PATCH { id, accion: 'cancelar' }
 *   PATCH { id, accion: 'vender', folio }         liga la venta de Tickets
 *
 * Pide sesion de un empleado activo cuyo perfil vea "quotes" en Permisos de
 * perfil (para escribir, con nivel completo). La sucursal es siempre la del
 * usuario: cada quien ve y vende las cotizaciones de su sucursal.
 */
import { NextResponse } from 'next/server';

import {
    ErrorCotizacion,
    cancelarCotizacion,
    crearCotizacion,
    leerCotizacion,
    ligarVenta,
    listarCotizaciones,
} from '@/app/lib/cotizaciones-db';
import { idDeFolio } from '@/app/lib/cotizaciones';
import { leerPermisos } from '@/app/lib/permisos-menu-db';
import { perfilDeCategoria, puedeEditar, puedeVer } from '@/app/lib/permisos-menu';
import { exigirEmpleado } from '@/app/lib/sesion-auth';

export const dynamic = 'force-dynamic';

const MODULO = 'quotes';

const respuesta = (estado, error, detalle) => NextResponse.json({ error, ...(detalle || {}) }, { status: estado });

const acceso = async (request, { escribir = false } = {}) => {
    const sesion = await exigirEmpleado(request);
    if (!sesion.usuario) return { negado: respuesta(sesion.estado, sesion.mensaje) };
    const { usuario } = sesion;
    const permisos = await leerPermisos();
    const perfil = perfilDeCategoria(usuario.categoria);
    const permitido = escribir ? puedeEditar(permisos, MODULO, perfil) : puedeVer(permisos, MODULO, perfil);
    if (!permitido) return { negado: respuesta(403, 'Tu perfil no tiene acceso a Cotizaciones.') };
    const idsucursal = Number(usuario.idsucursal);
    if (!Number.isInteger(idsucursal) || idsucursal <= 0) {
        return { negado: respuesta(409, 'Tu cuenta no tiene sucursal. Pide a un administrador que te asigne una en Permisos.') };
    }
    return { usuario, idsucursal };
};

const fallo = (error, contexto) => {
    if (error instanceof ErrorCotizacion) return respuesta(error.estado, error.message, error.detalle);
    console.error(`[cotizaciones] ${contexto}`, error);
    return respuesta(500, 'No se pudo completar. Intenta de nuevo.');
};

export async function GET(request) {
    const { negado, idsucursal } = await acceso(request);
    if (negado) return negado;

    const pedida = request.nextUrl.searchParams.get('id');
    try {
        if (pedida !== null) {
            const id = idDeFolio(pedida);
            const cotizacion = id ? await leerCotizacion(id, idsucursal) : null;
            if (!cotizacion) return respuesta(404, 'No se encontró esa cotización en tu sucursal.');
            return NextResponse.json({ cotizacion });
        }
        return NextResponse.json({ cotizaciones: await listarCotizaciones(idsucursal) });
    } catch (error) {
        return fallo(error, 'GET');
    }
}

export async function POST(request) {
    const { negado, usuario, idsucursal } = await acceso(request, { escribir: true });
    if (negado) return negado;

    const cuerpo = await request.json().catch(() => null);
    if (!cuerpo) return respuesta(400, 'Faltan los datos de la cotización.');
    try {
        const creada = await crearCotizacion(cuerpo, { idusuario: usuario.idusuario, idsucursal });
        return NextResponse.json(creada, { status: 201 });
    } catch (error) {
        return fallo(error, 'POST');
    }
}

export async function PATCH(request) {
    const { negado, idsucursal } = await acceso(request, { escribir: true });
    if (negado) return negado;

    const cuerpo = await request.json().catch(() => null);
    const id = idDeFolio(cuerpo?.id);
    if (!id) return respuesta(400, 'Falta la cotización.');
    try {
        if (cuerpo.accion === 'cancelar') await cancelarCotizacion(id, idsucursal);
        else if (cuerpo.accion === 'vender') await ligarVenta(id, idsucursal, cuerpo.folio);
        else return respuesta(400, 'Acción no válida.');
        return NextResponse.json({ ok: true });
    } catch (error) {
        return fallo(error, 'PATCH');
    }
}
