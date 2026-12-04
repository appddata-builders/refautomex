'use client';

import { useState } from 'react';
import { PiCarProfileFill } from 'react-icons/pi';
import VehicleSelector from '@/app/components/principal/vehicle-selector';
import { etiquetaVehiculo } from '@/app/lib/vehiculos';
import { useTranslation } from '@/app/lib/text/text-provider';

/**
 * El auto de Soluciones: si ya hay uno, para cual es y "Cambiar"; si no (o al
 * cambiarlo), el selector. `arbol` null mientras carga el catalogo.
 */
export default function VehicleBar({ vehiculo, arbol, onElegir, submitLabel, pregunta }) {
    const { t } = useTranslation();
    const [cambiando, setCambiando] = useState(false);

    if (vehiculo?.anio && !cambiando) {
        return (
            <div className="flex flex-col gap-3 rounded-3xl border border-[rgb(var(--color-text))]/10 bg-[rgb(var(--color-bg))]/70 p-4 text-left sm:flex-row sm:items-center sm:justify-between sm:p-5">
                <p className="flex items-center gap-3 text-[rgb(var(--color-text))]">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[rgb(var(--color-galaxy))]/25">
                        <PiCarProfileFill className="size-5" aria-hidden="true" />
                    </span>
                    <span>
                        <span className="block text-xs font-semibold uppercase tracking-[0.2em] text-[rgb(var(--color-text))]/50">{t('vehicle.yourCar')}</span>
                        <span className="text-lg font-bold">{etiquetaVehiculo(vehiculo)}</span>
                    </span>
                </p>
                <button
                    type="button"
                    onClick={() => setCambiando(true)}
                    className="self-start rounded-full border border-[rgb(var(--color-text))]/20 px-4 py-2 text-sm font-semibold text-[rgb(var(--color-text))] sm:self-auto"
                >
                    {t('vehicle.change')}
                </button>
            </div>
        );
    }

    return (
        <div className="rounded-3xl border border-[rgb(var(--color-text))]/10 bg-[rgb(var(--color-bg))]/70 p-4 text-left sm:p-6">
            <p className="mb-4 font-semibold text-[rgb(var(--color-text))]">{pregunta ?? t('solutions.whichCar')}</p>
            <VehicleSelector
                key={etiquetaVehiculo(vehiculo) || 'sin-auto'}
                arbol={arbol}
                inicial={vehiculo}
                submitLabel={submitLabel}
                onSubmit={(elegido) => {
                    setCambiando(false);
                    onElegir(elegido);
                }}
            />
        </div>
    );
}
