'use client';

import { useEffect, useMemo, useState } from 'react';
import { conOferta, useOfertas } from '@/app/lib/ofertas-tienda';
import { parseProductRoutes } from '@/app/lib/product-images';
import { vehiculoAParametro } from '@/app/lib/vehiculos';

/**
 * Las piezas de la tienda que le quedan a `vehiculo` ({ marca, modelo, anio? }),
 * con el precio de oferta de Promociones ya aplicado: el mismo que cobra el
 * checkout. Lo usa Soluciones para armar los kits. Sin auto no pide nada: el
 * catalogo completo (mas de 140 mil piezas) no se baja al navegador.
 */
export function useCatalogoTienda(vehiculo) {
    const [productos, setProductos] = useState([]);
    const [cargando, setCargando] = useState(Boolean(vehiculo));
    const [error, setError] = useState(null);
    const [intento, setIntento] = useState(0);
    const { porParte } = useOfertas();
    const para = vehiculo?.marca && vehiculo?.modelo ? vehiculoAParametro(vehiculo) : '';

    useEffect(() => {
        if (!para) {
            setProductos([]);
            setCargando(false);
            return undefined;
        }
        const controller = new AbortController();
        setCargando(true);
        setError(null);
        fetch(`/api/catalogo?para=${encodeURIComponent(para)}`, { signal: controller.signal, headers: { Accept: 'application/json' } })
            .then((response) => {
                if (!response.ok) throw new Error(`Error ${response.status}: ${response.statusText}`);
                return response.json();
            })
            .then((payload) => {
                setProductos((payload?.productos ?? []).map((producto) => ({
                    ...producto,
                    rutasParsed: parseProductRoutes(producto.rutas),
                })));
                setCargando(false);
            })
            .catch((fallo) => {
                if (controller.signal.aborted) return;
                console.error('Error al leer el catalogo de la tienda:', fallo);
                setError(fallo);
                setCargando(false);
            });
        return () => controller.abort();
    }, [para, intento]);

    const conOfertas = useMemo(() => productos.map((producto) => conOferta(producto, porParte)), [productos, porParte]);

    return { productos: conOfertas, cargando, error, reintentar: () => setIntento((n) => n + 1) };
}

let arbolPedido = null;

/** Marcas, modelos y anios con piezas en la tienda (/api/vehiculos), una vez por pagina. */
export function useArbolVehiculos() {
    const [arbol, setArbol] = useState(null);
    useEffect(() => {
        let vigente = true;
        arbolPedido ??= fetch('/api/vehiculos')
            .then((r) => (r.ok ? r.json() : { vehiculos: [] }))
            .then((d) => d.vehiculos ?? [])
            .catch(() => {
                arbolPedido = null;
                return [];
            });
        arbolPedido.then((datos) => { if (vigente) setArbol(datos); });
        return () => { vigente = false; };
    }, []);
    return arbol;
}
