'use client';

import { useSyncExternalStore } from 'react';

/**
 * Lo que se ve del carrito fuera de la pagina de cobro, como en ztellarcar
 * (lib/store.ts, ui): el carrito lateral abierto o no, el aviso de "agregado"
 * y la pieza que vuela de la tarjeta al icono del carrito. El contenido del
 * carrito sigue en shopping-context.
 */
const INICIAL = { abierto: false, aviso: null, vuelos: [] };
let estado = INICIAL;
const oyentes = new Set();
let secuencia = 0;

const cambiar = (fn) => {
    estado = fn(estado);
    oyentes.forEach((oyente) => oyente());
};

const suscribir = (oyente) => {
    oyentes.add(oyente);
    return () => oyentes.delete(oyente);
};

export const carritoUi = {
    abrir: () => cambiar((s) => ({ ...s, abierto: true, aviso: null })),
    cerrar: () => cambiar((s) => ({ ...s, abierto: false })),
    quitarAviso: (id) => cambiar((s) => (s.aviso?.id === id ? { ...s, aviso: null } : s)),
    aterrizar: (id) => cambiar((s) => ({ ...s, vuelos: s.vuelos.filter((v) => v.id !== id) })),
};

/**
 * La tarjeta acaba de agregar `cantidad` de `producto`: sale el aviso (si el
 * carrito no esta abierto) y, si se sabe de donde, una miniatura vuela del
 * boton (`origen`) al icono del carrito ([data-cart-target]).
 */
export const avisarAgregado = (producto, cantidad = 1, origen = null) => {
    const id = ++secuencia;
    const destino = document.querySelector('[data-cart-target]');
    let vuelo = null;
    if (origen && destino) {
        const a = origen.getBoundingClientRect();
        const b = destino.getBoundingClientRect();
        vuelo = {
            id,
            producto,
            desde: { x: a.left + a.width / 2, y: a.top + a.height / 2 },
            hasta: { x: b.left + b.width / 2, y: Math.max(b.top, 12) + b.height / 2 },
        };
    }
    cambiar((s) => ({
        ...s,
        vuelos: vuelo ? [...s.vuelos, vuelo] : s.vuelos,
        aviso: s.abierto ? null : { id, producto, cantidad },
    }));
};

export const useCarritoUi = () => useSyncExternalStore(suscribir, () => estado, () => INICIAL);
