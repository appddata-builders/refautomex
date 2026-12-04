'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { FaCheck, FaChevronDown } from 'react-icons/fa6';
import { aniosDe } from '@/app/lib/vehiculos';
import { useTranslation } from '@/app/lib/text/text-provider';

/**
 * Marca, modelo y anio, en ese orden: cada uno se habilita al elegir el
 * anterior y la barra de abajo avanza con cada paso (como ztellarcar).
 *
 * `arbol` es arbolDeVehiculos(): solo marcas y modelos con piezas en la
 * tienda, con sus anios. null mientras carga.
 */
export default function VehicleSelector({
    arbol,
    inicial = null,
    onSubmit,
    submitLabel,
    layout = 'row',
}) {
    const { t } = useTranslation();
    const [borrador, setBorrador] = useState(inicial ?? {});
    const cargando = arbol === null;
    const marca = arbol?.find((item) => item.marca === borrador.marca);
    const modelo = marca?.modelos.find((item) => item.modelo === borrador.modelo);
    // Los anios del arbol son los que cubren las piezas; si no los trae, los del diccionario.
    const anios = modelo ? (modelo.anios?.length ? modelo.anios : aniosDe(borrador.marca, borrador.modelo)) : [];
    // Un auto guardado que ya no tiene piezas en la tienda no cuenta como elegido.
    const pasos = [marca, modelo, anios.includes(borrador.anio)].filter(Boolean).length;
    const completo = pasos === 3;

    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();
                if (completo) onSubmit({ marca: borrador.marca, modelo: borrador.modelo, anio: borrador.anio });
            }}
            className="w-full"
        >
            <div className={`grid gap-2 ${layout === 'row' ? 'sm:grid-cols-[1fr_1fr_1fr_auto]' : 'grid-cols-1'}`}>
                <Campo
                    etiqueta={t('vehicle.make')}
                    valor={marca ? borrador.marca : ''}
                    deshabilitado={cargando}
                    vacio={cargando ? t('vehicle.loading') : t('vehicle.pick')}
                    onChange={(valor) => setBorrador({ marca: valor || undefined })}
                    opciones={(arbol ?? []).map((item) => ({ valor: item.marca, texto: item.marca }))}
                    listo={Boolean(marca)}
                />
                <Campo
                    etiqueta={t('vehicle.model')}
                    valor={modelo ? borrador.modelo : ''}
                    deshabilitado={!marca}
                    vacio={t('vehicle.pick')}
                    onChange={(valor) => setBorrador({ marca: borrador.marca, modelo: valor || undefined })}
                    opciones={(marca?.modelos ?? []).map((item) => ({
                        valor: item.modelo,
                        texto: item.cuantos ? `${item.modelo} (${item.cuantos})` : item.modelo,
                    }))}
                    listo={Boolean(modelo)}
                />
                <Campo
                    etiqueta={t('vehicle.year')}
                    valor={anios.includes(borrador.anio) ? String(borrador.anio) : ''}
                    deshabilitado={!modelo}
                    vacio={t('vehicle.pick')}
                    onChange={(valor) => setBorrador({ ...borrador, anio: Number(valor) || undefined })}
                    opciones={anios.map((anio) => ({ valor: String(anio), texto: String(anio) }))}
                    listo={anios.includes(borrador.anio)}
                />
                <button
                    type="submit"
                    disabled={!completo}
                    className="h-16 rounded-2xl bg-[rgb(var(--color-galaxy))] px-6 text-base font-bold text-[rgb(var(--color-text))] shadow-lg shadow-[rgb(var(--color-galaxy))]/40 transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none disabled:hover:translate-y-0"
                >
                    {submitLabel ?? t('vehicle.search')}
                </button>
            </div>
            <div className="mt-4 h-1 overflow-hidden rounded-full bg-[rgb(var(--color-text))]/10">
                <motion.div
                    className="h-full rounded-full bg-[rgb(var(--color-galaxy))]"
                    initial={false}
                    animate={{ width: `${(pasos / 3) * 100}%` }}
                    transition={{ type: 'spring', stiffness: 140, damping: 22 }}
                />
            </div>
        </form>
    );
}

function Campo({ etiqueta, valor, onChange, opciones, deshabilitado, listo, vacio }) {
    return (
        <label
            className={`relative flex h-16 flex-col justify-center rounded-2xl border border-[rgb(var(--color-text))]/15 bg-[rgb(var(--color-bg))] px-4 text-left transition-colors hover:border-[rgb(var(--color-galaxy))] focus-within:border-[rgb(var(--color-galaxy))] ${deshabilitado ? 'opacity-50' : ''}`}
        >
            <span className="flex items-center gap-1.5 text-xs font-semibold text-[rgb(var(--color-text))]/55">
                {etiqueta}
                {listo && <FaCheck className="size-3 text-[rgb(var(--color-galaxy))]" aria-hidden="true" />}
            </span>
            <select
                value={valor}
                disabled={deshabilitado}
                onChange={(event) => onChange(event.target.value)}
                className="w-full cursor-pointer appearance-none bg-transparent pr-6 text-[15px] text-[rgb(var(--color-text))] outline-none disabled:cursor-not-allowed [&>option]:text-black"
            >
                <option value="">{vacio}</option>
                {opciones.map((opcion) => (
                    <option key={opcion.valor} value={opcion.valor}>{opcion.texto}</option>
                ))}
            </select>
            <FaChevronDown className="pointer-events-none absolute bottom-4 right-4 size-3.5 text-[rgb(var(--color-text))]/40" aria-hidden="true" />
        </label>
    );
}
