'use client';

import { useEffect, useMemo, useState } from 'react';
import { conOferta, useOfertas } from '@/app/lib/ofertas-tienda';
import { parseProductRoutes } from '@/app/lib/product-images';
import { buildApiUrl } from '@/app/lib/refautomex-api';

/**
 * El catalogo de la tienda (getProducts, los productos de WEB) con el precio
 * de oferta de Promociones ya aplicado: el mismo que cobra el checkout. Lo
 * usa Soluciones; Productos tiene su propia carga en card-products.jsx.
 */
export function useCatalogoTienda() {
    const [productos, setProductos] = useState([]);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState(null);
    const [intento, setIntento] = useState(0);
    const { porParte } = useOfertas();

    useEffect(() => {
        const controller = new AbortController();
        setCargando(true);
        setError(null);
        fetch(buildApiUrl('/getProducts'), {
            signal: controller.signal,
            cache: 'no-store',
            headers: { Accept: 'application/json, text/plain, */*' },
        })
            .then((response) => {
                if (!response.ok) throw new Error(`Error ${response.status}: ${response.statusText}`);
                return response.json();
            })
            .then((payload) => {
                setProductos((payload?.[0] ?? []).map((producto) => ({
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
    }, [intento]);

    const conOfertas = useMemo(() => productos.map((producto) => conOferta(producto, porParte)), [productos, porParte]);

    return { productos: conOfertas, cargando, error, reintentar: () => setIntento((n) => n + 1) };
}
