'use client';

import Link from 'next/link';
import { GiCarWheel, GiCog, GiGears, GiSpring } from 'react-icons/gi';
import { PiArrowUpRight, PiFunnelFill, PiThermometerHotFill } from 'react-icons/pi';
import { KITS } from '@/app/lib/soluciones';
import { useTranslation } from '@/app/lib/text/text-provider';

export const ICONO_KIT = {
    afinacion: PiFunnelFill,
    frenos: GiCarWheel,
    suspension: GiSpring,
    distribucion: GiGears,
    enfriamiento: PiThermometerHotFill,
    clutch: GiCog,
};

/**
 * Una tarjeta por kit. `href(kit)` arma el enlace (con el auto si ya hay) y
 * `nota(kit)` agrega una linea abajo (cuantas piezas hay en linea para el auto).
 */
export default function KitTiles({ kits = KITS, href, nota }) {
    const { t } = useTranslation();
    return (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {kits.map((kit) => {
                const Icono = ICONO_KIT[kit.slug];
                const numero = KITS.findIndex((item) => item.slug === kit.slug) + 1;
                const extra = nota?.(kit);
                return (
                    <li key={kit.slug}>
                        <Link
                            href={href(kit)}
                            className="group flex h-full min-h-64 flex-col justify-between gap-6 rounded-3xl border border-[rgb(var(--color-text))]/10 bg-[rgb(var(--color-card))] p-6 text-left shadow-sm transition hover:-translate-y-1 hover:shadow-lg hover:shadow-[rgb(var(--color-galaxy))]/30"
                        >
                            <span className="flex items-start justify-between">
                                <span className="font-mono text-xs text-[rgb(var(--color-text))]/45">KIT {String(numero).padStart(2, '0')}</span>
                                <PiArrowUpRight className="size-5 text-[rgb(var(--color-text))]/35 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[rgb(var(--color-text))]" aria-hidden="true" />
                            </span>
                            <span className="mx-auto grid size-24 place-items-center rounded-full bg-[rgb(var(--color-galaxy))]/20 text-[rgb(var(--color-text))] transition group-hover:scale-105">
                                <Icono className="size-11" aria-hidden="true" />
                            </span>
                            <span>
                                <span className="block text-xl font-bold text-[rgb(var(--color-text))]">{t(`solutions.kits.${kit.slug}.name`)}</span>
                                <span className="mt-1 block text-sm text-[rgb(var(--color-text))]/60">{t(`solutions.kits.${kit.slug}.tagline`)}</span>
                                {extra && <span className="mt-3 block text-sm font-semibold text-[rgb(var(--color-text))]">{extra}</span>}
                            </span>
                        </Link>
                    </li>
                );
            })}
        </ul>
    );
}
