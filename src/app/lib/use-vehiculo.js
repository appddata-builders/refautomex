'use client';

import { useMemo, useSyncExternalStore } from 'react';
import { vehiculoDeParametro, vehiculoAParametro } from '@/app/lib/vehiculos';

/**
 * El auto del cliente en la tienda (el "garage" de ztellarcar): lo elige en el
 * inicio, en Productos o en Soluciones y los tres lo leen. Vive en el
 * navegador; si no se puede leer (modo privado), simplemente no hay auto.
 */
const LLAVE = 'refautomex.vehiculo';
const EVENTO = 'refautomex:vehiculo';

const leer = () => {
    try {
        return window.localStorage.getItem(LLAVE) || '';
    } catch {
        return '';
    }
};

const suscribir = (avisar) => {
    window.addEventListener(EVENTO, avisar);
    window.addEventListener('storage', avisar);
    return () => {
        window.removeEventListener(EVENTO, avisar);
        window.removeEventListener('storage', avisar);
    };
};

/** Guarda el auto (o lo quita con null) y avisa a quien lo este mostrando. */
export const guardarVehiculo = (vehiculo) => {
    try {
        if (vehiculo) window.localStorage.setItem(LLAVE, vehiculoAParametro(vehiculo));
        else window.localStorage.removeItem(LLAVE);
    } catch {
        // Sin almacenamiento el auto vale solo para esta pagina.
    }
    window.dispatchEvent(new Event(EVENTO));
};

/**
 * Llama a `alCambiar(vehiculo | null)` cada vez que alguien guarda o quita el
 * auto (no al cargar la pagina). Devuelve la funcion para dejar de escuchar.
 */
export const escucharVehiculo = (alCambiar) => {
    const avisar = () => alCambiar(vehiculoDeParametro(leer()));
    window.addEventListener(EVENTO, avisar);
    return () => window.removeEventListener(EVENTO, avisar);
};

/** El auto guardado, o null. En el servidor siempre es null. */
export const useVehiculo = () => {
    const guardado = useSyncExternalStore(suscribir, leer, () => '');
    return useMemo(() => vehiculoDeParametro(guardado), [guardado]);
};
