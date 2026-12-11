'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { FaMinus, FaPlus } from 'react-icons/fa6';
import { useTranslation } from '@/app/lib/text/text-provider';

/**
 * Menos / cantidad / mas, el de ztellarcar (cart-drawer.tsx, QtyStepper). El
 * numero sube o baja con una animacion corta al cambiar. `tono="oscuro"` para
 * el resumen del pedido, que va sobre fondo oscuro.
 */
export default function QtyStepper({ value, onChange, min = 1, max = 20, size = 'sm', tono = 'claro' }) {
    const { t } = useTranslation();
    const oscuro = tono === 'oscuro';
    const boton = `grid place-items-center rounded-full transition active:scale-90 disabled:opacity-30 ${oscuro ? 'hover:bg-[rgb(var(--color-bg))]/10' : 'hover:bg-[rgb(var(--color-text))]/10'} ${size === 'sm' ? 'size-7' : 'size-10'}`;
    return (
        <div className={`inline-flex items-center rounded-full border ${oscuro
            ? 'border-[rgb(var(--color-bg))]/25 text-[rgb(var(--color-bg))]'
            : 'border-[rgb(var(--color-text))]/15 bg-[rgb(var(--color-bg))] text-[rgb(var(--color-text))]'} ${size === 'sm' ? 'h-9 px-1' : 'h-12 px-2'}`}
        >
            <button type="button" className={boton} onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={t('cart.decrease')}>
                <FaMinus className="size-3" />
            </button>
            <span className="relative w-8 overflow-hidden text-center text-sm font-semibold tabular-nums">
                <AnimatePresence mode="popLayout" initial={false}>
                    <motion.span
                        key={value}
                        className="block"
                        initial={{ y: -14, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: 14, opacity: 0 }}
                        transition={{ duration: 0.18 }}
                    >
                        {value}
                    </motion.span>
                </AnimatePresence>
            </span>
            <button type="button" className={boton} onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={t('cart.increase')}>
                <FaPlus className="size-3" />
            </button>
        </div>
    );
}
