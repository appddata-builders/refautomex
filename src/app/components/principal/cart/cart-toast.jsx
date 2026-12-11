'use client';

import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FaCircleCheck } from 'react-icons/fa6';
import { carritoUi, useCarritoUi } from '@/app/lib/carrito-ui';
import { resolveMainProductImage } from '@/app/lib/product-images';
import { useTranslation } from '@/app/lib/text/text-provider';

const AVISO_MS = 3800;

/**
 * Al agregar desde una tarjeta (como ztellarcar, overlays.tsx): la miniatura
 * de la pieza vuela del boton al icono del carrito y abajo sale el aviso
 * "Agregado al carrito" con "Ver carrito", que abre el carrito lateral.
 */
export default function CartToast() {
    const { t } = useTranslation();
    const { aviso, vuelos } = useCarritoUi();

    useEffect(() => {
        if (!aviso) return undefined;
        const reloj = window.setTimeout(() => carritoUi.quitarAviso(aviso.id), AVISO_MS);
        return () => window.clearTimeout(reloj);
    }, [aviso]);

    return (
        <>
            {vuelos.map((vuelo) => (
                <motion.img
                    key={vuelo.id}
                    src={resolveMainProductImage(vuelo.producto)}
                    alt=""
                    aria-hidden="true"
                    className="pointer-events-none fixed left-0 top-0 z-[1400] size-12 rounded-full border-2 border-[rgb(var(--color-galaxy))] bg-white object-contain p-1 shadow-xl"
                    initial={{ x: vuelo.desde.x - 24, y: vuelo.desde.y - 24, scale: 1, opacity: 1 }}
                    // Un arco: sube un poco y cae sobre el carrito.
                    animate={{
                        x: [vuelo.desde.x - 24, (vuelo.desde.x + vuelo.hasta.x) / 2 - 24, vuelo.hasta.x - 24],
                        y: [vuelo.desde.y - 24, Math.min(vuelo.desde.y, vuelo.hasta.y) - 80, vuelo.hasta.y - 24],
                        scale: [1, 0.8, 0.35],
                        opacity: [1, 1, 0.6],
                    }}
                    transition={{ duration: 0.75, ease: 'easeInOut' }}
                    onAnimationComplete={() => carritoUi.aterrizar(vuelo.id)}
                />
            ))}
            <div className="pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[1300] flex justify-center px-4">
                <AnimatePresence>
                    {aviso && (
                        <motion.div
                            key={aviso.id}
                            role="status"
                            initial={{ opacity: 0, y: 24 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 16 }}
                            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                            className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl bg-[rgb(var(--color-text))] p-3 text-[rgb(var(--color-bg))] shadow-2xl"
                        >
                            <img src={resolveMainProductImage(aviso.producto)} alt="" className="size-12 shrink-0 rounded-xl bg-white object-contain p-1" />
                            <span className="min-w-0 flex-1 text-sm">
                                <span className="flex items-center gap-1.5 text-[rgb(var(--color-bg))]/65">
                                    <FaCircleCheck className="size-3.5 text-emerald-400" aria-hidden="true" />
                                    {aviso.cantidad > 1 ? t('cart.addedQty', { count: aviso.cantidad }) : t('cart.added')}
                                </span>
                                <span className="block truncate font-semibold">{aviso.producto.descripcion}</span>
                            </span>
                            <button
                                type="button"
                                onClick={carritoUi.abrir}
                                className="shrink-0 rounded-full bg-[rgb(var(--color-galaxy))] px-4 py-2 text-sm font-bold text-[rgb(var(--color-text))]"
                            >
                                {t('cart.view')}
                            </button>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        </>
    );
}
