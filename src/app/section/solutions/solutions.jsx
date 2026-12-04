'use client';

import { useMemo, useState } from 'react';
import MetaHead from '@/app/components/meta-head';
import KitTiles from '@/app/components/principal/solutions/kit-tiles';
import VehicleBar from '@/app/components/principal/solutions/vehicle-bar';
import { cobertura } from '@/app/lib/soluciones';
import { useCatalogoTienda } from '@/app/lib/use-catalogo-tienda';
import { guardarVehiculo, useVehiculo } from '@/app/lib/use-vehiculo';
import { arbolDeVehiculos, etiquetaCorta, vehiculoAParametro, vehiculoDeParametro } from '@/app/lib/vehiculos';
import { useTranslation } from '@/app/lib/text/text-provider';

/**
 * Soluciones: los kits de refacciones (como en ztellarcar). Con el auto
 * elegido cada tarjeta dice cuantas piezas del kit hay en linea para el.
 */
export default function Solutions({ vehiculoParam = '' }) {
    const { t, i18n } = useTranslation();
    const lang = i18n?.language || 'es';
    const guardado = useVehiculo();
    const [elegido, setElegido] = useState(() => vehiculoDeParametro(vehiculoParam));
    const vehiculo = elegido ?? guardado;
    const { productos, cargando } = useCatalogoTienda();
    const arbol = useMemo(
        () => (cargando ? null : arbolDeVehiculos(productos)),
        [productos, cargando]
    );

    const elegir = (nuevo) => {
        setElegido(nuevo);
        guardarVehiculo(nuevo);
        const params = new URLSearchParams(window.location.search);
        params.set('vehiculo', vehiculoAParametro(nuevo));
        window.history.replaceState(null, '', `${window.location.pathname}?${params}`);
    };

    const href = (kit) => `/section/solutions/${kit.slug}?${new URLSearchParams({
        lang,
        ...(vehiculo ? { vehiculo: vehiculoAParametro(vehiculo) } : {}),
    })}`;

    const nota = (kit) => {
        if (!vehiculo?.anio || cargando) return null;
        const { conPiezas, total } = cobertura(kit, vehiculo, productos);
        return t('solutions.coverage', { count: conPiezas, total, vehicle: etiquetaCorta(vehiculo) });
    };

    return (
        <section className="relative isolate min-h-screen bg-[rgb(var(--color-card))] px-4 pb-24 pt-32 sm:px-6 lg:px-8">
            <MetaHead title={t('navbar.solutions')} />
            <div className="absolute inset-0 -z-10 bg-linear-to-br from-[rgb(var(--color-card))] via-[rgb(var(--color-gray))] to-[rgb(var(--color-bg))]" />
            <div className="mx-auto max-w-6xl">
                <p className="text-xs font-bold uppercase tracking-[0.25em] text-[rgb(var(--color-text))]/55">{t('solutions.eyebrow')}</p>
                <h1 className="mt-4 text-balance py-1 text-4xl font-bold tracking-tight gradient-text-title sm:text-5xl">{t('solutions.title')}</h1>
                <p className="mt-4 max-w-2xl text-lg text-[rgb(var(--color-text))]/70">{t('solutions.subtitle')}</p>

                <div className="mt-10">
                    <VehicleBar vehiculo={vehiculo} arbol={arbol} onElegir={elegir} submitLabel={t('solutions.seeKits')} />
                </div>

                <div className="mt-10">
                    <KitTiles href={href} nota={nota} />
                </div>
            </div>
        </section>
    );
}
