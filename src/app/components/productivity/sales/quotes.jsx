'use client';

import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useReactToPrint } from 'react-to-print';
import { MdRequestQuote } from 'react-icons/md';
import {
    FaArrowsRotate,
    FaCircleCheck,
    FaCircleExclamation,
    FaCopy,
    FaPlus,
    FaPrint,
    FaTrashCan,
    FaWhatsapp,
    FaXmark,
} from 'react-icons/fa6';
import { IoTicket } from 'react-icons/io5';
import Title from '../title';
import FindProducts from './find-products';
import QuoteDocument from './quote-document';
import { useUserBranch } from './component-print';
import PopPortal from '@/app/lib/pop-portal';
import { AuthContext } from '@/app/lib/auth-tracker';
import { obtenerIdToken } from '@/app/lib/cognito-manager';
import { perfilDeCategoria, puedeEditar } from '@/app/lib/permisos-menu';
import { usePermisosMenu } from '@/app/lib/use-permisos-menu';
import {
    ESTADOS_COTIZACION,
    MAX_CANTIDAD,
    MAX_RENGLONES,
    VIGENCIA_DIAS,
    estadoCotizacion,
    fechaLarga,
    formatoMoneda,
    hoyMx,
    redondear,
    totalDe,
    whatsappCliente,
} from '@/app/lib/cotizaciones';
import { MARCAS, aniosDe, etiquetaVehiculo, quedaEn } from '@/app/lib/vehiculos';
import { useTranslation } from '@/app/lib/text/text-provider';

const TOAST_MS = 6000;
const OTRA_MARCA = '__otra__';

const TONO_ESTADO = {
    vigente: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
    vendida: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
    vencida: 'bg-amber-400/25 text-amber-800 dark:text-amber-300',
    cancelada: 'bg-[rgb(var(--color-gray))] text-[rgb(var(--color-gray-base))]',
};

const CAMPO = 'h-11 w-full rounded-xl border border-[rgb(var(--color-border))] bg-[rgb(var(--color-bg))] px-3 text-sm text-[rgb(var(--color-text))] placeholder:text-[rgb(var(--color-gray-base))] focus:outline-none focus:ring-2 focus:ring-amber-400';

const pedir = async (metodo, { query = '', json } = {}) => {
    const token = await obtenerIdToken();
    const response = await fetch(`/api/cotizaciones${query}`, {
        method: metodo,
        cache: 'no-store',
        headers: {
            Authorization: `Bearer ${token}`,
            ...(json ? { 'Content-Type': 'application/json' } : {}),
        },
        body: json ? JSON.stringify(json) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    return { ok: response.ok, status: response.status, data };
};

const fechaDe = (iso) => new Date(iso).toLocaleDateString('es-MX', {
    timeZone: 'America/Mexico_City', day: 'numeric', month: 'short', year: 'numeric',
});

/**
 * Ventas > Cotizaciones (como en ztellarcar): se arma con el buscador de
 * productos del panel y la base de la sucursal del usuario, mas conceptos
 * libres (mano de obra, servicios). Respeta sus precios VIGENCIA_DIAS dias,
 * se imprime o guarda en PDF con el formato de Refautomex, se manda por
 * WhatsApp y se vende desde Tickets.
 */
export default function Quotes() {
    const { t } = useTranslation();
    const { userData } = useContext(AuthContext);
    const permisos = usePermisosMenu();
    const editable = puedeEditar(permisos, 'quotes', perfilDeCategoria(userData?.categoria));
    const sucursal = useUserBranch(userData?.idsucursal);

    const [vista, setVista] = useState('nueva');
    const [lista, setLista] = useState({ estado: 'cargando', cotizaciones: [], mensaje: '' });
    const [abierta, setAbierta] = useState(null);
    const [semilla, setSemilla] = useState({ clave: 0, valor: null });
    const [toast, setToast] = useState(null);
    const toastTimer = useRef(null);

    const avisar = useCallback((message, error = false) => {
        clearTimeout(toastTimer.current);
        setToast({ message, error });
        toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
    }, []);
    useEffect(() => () => clearTimeout(toastTimer.current), []);

    const cargarLista = useCallback(async () => {
        setLista((prev) => ({ ...prev, estado: 'cargando' }));
        try {
            const { ok, data } = await pedir('GET');
            if (!ok) throw new Error(data?.error || t('panel.quotes.loadError'));
            setLista({ estado: 'listo', cotizaciones: data.cotizaciones || [], mensaje: '' });
        } catch (error) {
            setLista({ estado: 'error', cotizaciones: [], mensaje: error.message });
        }
    }, [t]);

    // Por id: el nombre de la sucursal llega despues y no debe volver a pedirla.
    const idSucursal = sucursal?.id;
    useEffect(() => {
        if (idSucursal) cargarLista();
    }, [idSucursal, cargarLista]);

    const abrir = async (id) => {
        setAbierta({ cargando: true });
        const { ok, data } = await pedir('GET', { query: `?id=${id}` });
        if (!ok) {
            setAbierta(null);
            avisar(data?.error || t('panel.quotes.loadError'), true);
            return;
        }
        setAbierta({ cotizacion: data.cotizacion });
    };

    // Duplicar: los mismos renglones con los precios de hoy de la sucursal.
    const duplicar = (cotizacion) => {
        const conPrecio = cotizacion.conceptos.filter((c) => !c.num_parte || Number(c.precio_actual) > 0);
        setSemilla((prev) => ({
            clave: prev.clave + 1,
            valor: {
                quitados: cotizacion.conceptos.length - conPrecio.length,
                datos: {
                    cliente: cotizacion.cliente,
                    telefono: cotizacion.telefono || '',
                    email: cotizacion.email || '',
                    vin: cotizacion.vin || '',
                    notas: cotizacion.notas || '',
                },
                vehiculo: cotizacion.vehiculo || '',
                lineas: conPrecio.map((c, i) => (c.num_parte
                    ? {
                        clave: c.num_parte,
                        num_parte: c.num_parte,
                        descripcion: c.descripcion,
                        cantidad: c.cantidad,
                        precio: Number(c.precio_actual),
                        precioBase: Number(c.precio_actual),
                        existencia: c.existencia,
                    }
                    : { clave: `concepto-dup-${i}`, num_parte: null, descripcion: c.descripcion, cantidad: c.cantidad, precio: c.precio })),
            },
        }));
        setAbierta(null);
        setVista('nueva');
    };

    const cancelar = async (cotizacion) => {
        const { ok, data } = await pedir('PATCH', { json: { id: cotizacion.idcotizacion, accion: 'cancelar' } });
        if (!ok) {
            avisar(data?.error || t('panel.quotes.cancelError'), true);
            return;
        }
        avisar(t('panel.quotes.cancelled', { folio: cotizacion.folio }));
        setAbierta(null);
        cargarLista();
    };

    const guardada = (creada) => {
        avisar(t('panel.quotes.saved', { folio: creada.folio }));
        setSemilla((prev) => ({ clave: prev.clave + 1, valor: null }));
        cargarLista();
        abrir(creada.idcotizacion);
    };

    return (
        <div className="min-h-screen overflow-x-hidden bg-gradient-to-b from-[rgb(var(--color-card))] via-[rgb(var(--color-bg))] to-[rgb(var(--color-galaxy))] pb-16 pt-20 lg:pt-8 backdrop-blur-md">
            <Title title={t('panel.quotes.title')} icon={MdRequestQuote} back={t('panel.common.back')} path="/productivity" />

            <div className="mx-auto mt-6 max-w-[1700px] px-2 xl:px-8">
                {!sucursal ? (
                    <p role="alert" className="mx-auto max-w-xl rounded-2xl bg-[rgb(var(--color-card))] p-6 text-center text-sm shadow">
                        {userData ? t('panel.quotes.noBranch') : t('panel.quotes.loading')}
                    </p>
                ) : (
                    <>
                        <div role="tablist" className="mx-auto mb-5 flex w-full max-w-md gap-1 rounded-xl bg-[rgb(var(--color-bg))] p-1 shadow">
                            {[
                                ['nueva', t('panel.quotes.tabNew')],
                                ['historial', t('panel.quotes.tabHistory', { count: lista.cotizaciones.length })],
                            ].map(([id, texto]) => (
                                <button
                                    key={id}
                                    type="button"
                                    role="tab"
                                    aria-selected={vista === id}
                                    onClick={() => setVista(id)}
                                    className={`h-10 flex-1 rounded-lg text-sm font-semibold transition ${vista === id
                                        ? 'bg-amber-500 text-slate-900 shadow'
                                        : 'text-[rgb(var(--color-gray-base))] hover:text-[rgb(var(--color-text))]'}`}
                                >
                                    {texto}
                                </button>
                            ))}
                        </div>

                        {/* El armado se queda montado al ver el historial: no se pierde lo capturado. */}
                        <div hidden={vista !== 'nueva'}>
                            <QuoteBuilder
                                key={semilla.clave}
                                semilla={semilla.valor}
                                sucursal={sucursal}
                                editable={editable}
                                onGuardada={guardada}
                            />
                        </div>
                        {vista === 'historial' && (
                            <QuoteHistory lista={lista} onAbrir={abrir} onRecargar={cargarLista} />
                        )}
                    </>
                )}
            </div>

            {abierta && (
                <QuoteDetail
                    abierta={abierta}
                    editable={editable}
                    onCerrar={() => setAbierta(null)}
                    onDuplicar={duplicar}
                    onCancelar={cancelar}
                />
            )}

            {toast && (
                <PopPortal>
                    <div className="pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[80] flex justify-center px-4">
                        <div role="status" className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl bg-[rgb(var(--color-text))] px-4 py-3 text-sm text-[rgb(var(--color-bg))] shadow-2xl">
                            {toast.error
                                ? <FaCircleExclamation className="size-4 shrink-0 text-red-400" aria-hidden="true" />
                                : <FaCircleCheck className="size-4 shrink-0 text-green-400" aria-hidden="true" />}
                            <span className="min-w-0 flex-1 font-medium">{toast.message}</span>
                            <button type="button" onClick={() => setToast(null)} aria-label={t('panel.quotes.close')} className="grid size-7 place-items-center rounded-full hover:bg-white/10">
                                <FaXmark className="size-3.5" />
                            </button>
                        </div>
                    </div>
                </PopPortal>
            )}
        </div>
    );
}

/* ------------------------------------------------------------------ armado */

const DATOS_VACIOS = { cliente: '', telefono: '', email: '', vin: '', notas: '' };

// La unidad guardada es texto; si es un auto del diccionario se vuelve a
// elegir en los selectores, si no queda como "Otra".
const unidadDeTexto = (texto) => {
    if (!texto) return {};
    for (const { marca, modelos } of MARCAS) {
        for (const { modelo } of modelos) {
            const base = `${marca} ${modelo}`;
            if (texto === base) return { marca, modelo };
            const anio = Number(texto.slice(base.length + 1));
            if (texto.startsWith(`${base} `) && aniosDe(marca, modelo).includes(anio)) return { marca, modelo, anio };
        }
    }
    return { marca: OTRA_MARCA, otra: texto };
};

function QuoteBuilder({ semilla, sucursal, editable, onGuardada }) {
    const { t } = useTranslation();
    const [lineas, setLineas] = useState(semilla?.lineas ?? []);
    const [datos, setDatos] = useState(semilla?.datos ?? DATOS_VACIOS);
    const [unidad, setUnidad] = useState(() => unidadDeTexto(semilla?.vehiculo));
    const [soloUnidad, setSoloUnidad] = useState(false);
    const [errores, setErrores] = useState({});
    const [error, setError] = useState(semilla?.quitados ? t('panel.quotes.duplicateDropped', { count: semilla.quitados }) : '');
    const [guardando, setGuardando] = useState(false);
    const siguiente = useRef(1);

    const esCatalogo = unidad.marca && unidad.marca !== OTRA_MARCA;
    const vehiculoTexto = unidad.marca === OTRA_MARCA ? (unidad.otra || '').trim() : etiquetaVehiculo(esCatalogo ? unidad : null);
    const filtroUnidad = useCallback((p) => quedaEn(p.descripcion, unidad), [unidad]);
    const total = totalDe(lineas.map((l) => ({ precio: Number(l.precio) || 0, cantidad: Number(l.cantidad) || 0 })));
    const agregados = useMemo(() => lineas.filter((l) => l.num_parte).map((l) => ({ refaccion: l.num_parte })), [lineas]);

    const cambiarDato = (campo, valor) => {
        setDatos((prev) => ({ ...prev, [campo]: valor }));
        setErrores((prev) => (prev[campo] ? { ...prev, [campo]: '' } : prev));
    };

    const cambiarLinea = (clave, cambios) => setLineas((prev) => prev.map((l) => (l.clave === clave ? { ...l, ...cambios } : l)));
    const quitarLinea = (clave) => setLineas((prev) => prev.filter((l) => l.clave !== clave));

    // El buscador agrega y, si ya esta, quita (como en Tickets).
    const alternarProducto = (producto) => {
        setError('');
        setLineas((prev) => {
            if (prev.some((l) => l.num_parte === producto.refaccion)) return prev.filter((l) => l.num_parte !== producto.refaccion);
            if (prev.length >= MAX_RENGLONES) return prev;
            const precio = redondear(producto.precio);
            return [...prev, {
                clave: producto.refaccion,
                num_parte: producto.refaccion,
                descripcion: producto.descripcion,
                cantidad: 1,
                precio,
                precioBase: precio,
                existencia: producto.existencia,
            }];
        });
    };

    const agregarConcepto = () => {
        if (lineas.length >= MAX_RENGLONES) return;
        const clave = `concepto-${siguiente.current}`;
        siguiente.current += 1;
        setLineas((prev) => [...prev, { clave, num_parte: null, descripcion: '', cantidad: 1, precio: '' }]);
    };

    const incompletas = lineas.some((l) => (!l.num_parte && String(l.descripcion).trim().length < 2) || !(Number(l.precio) > 0));
    const puedeGuardar = editable && lineas.length > 0 && !incompletas && datos.cliente.trim().length >= 3 && !guardando;

    const guardar = async () => {
        setGuardando(true);
        setError('');
        const { ok, status, data } = await pedir('POST', {
            json: {
                datos: { ...datos, vehiculo: vehiculoTexto },
                renglones: lineas.map((l) => ({
                    num_parte: l.num_parte,
                    descripcion: l.descripcion,
                    cantidad: Number(l.cantidad),
                    precio: redondear(l.precio),
                })),
                totalEsperado: total,
            },
        }).catch(() => ({ ok: false, status: 0, data: {} }));
        setGuardando(false);
        if (ok) {
            onGuardada(data);
            return;
        }
        if (data?.errores) setErrores(data.errores);
        // Un precio de la sucursal cambio: se actualiza y se deja revisar.
        if (status === 409 && data?.precios) {
            setLineas((prev) => prev.map((l) => {
                if (!l.num_parte || !(l.num_parte in data.precios)) return l;
                const hoy = data.precios[l.num_parte];
                if (hoy === null) return { ...l, sinPrecio: true };
                return { ...l, precioBase: hoy, precio: Math.max(Number(l.precio) || 0, hoy) };
            }));
        }
        setError(data?.error || t('panel.quotes.saveError'));
    };

    return (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="mx-auto w-full max-w-[520px] overflow-hidden rounded-xl bg-[rgb(var(--color-gray))] pt-2 shadow shadow-[rgb(var(--color-gray-base))] lg:rounded-2xl">
                {esCatalogo && unidad.modelo && (
                    <label className="mx-3 mt-1 flex cursor-pointer items-center gap-2 rounded-lg bg-[rgb(var(--color-bg))] px-3 py-2 text-sm font-semibold">
                        <input type="checkbox" checked={soloUnidad} onChange={(e) => setSoloUnidad(e.target.checked)} className="size-4 accent-amber-500" />
                        {t('panel.quotes.onlyForVehicle', { vehicle: etiquetaVehiculo(unidad) })}
                    </label>
                )}
                <FindProducts
                    branch={sucursal}
                    onAddProduct={alternarProducto}
                    onRemoveProduct={(parte) => setLineas((prev) => prev.filter((l) => l.num_parte !== parte))}
                    addedItems={agregados}
                    includePendingProducts={false}
                    includeWebBranch={false}
                    allowedSearchTypes={['Descripcion', 'Parte', 'Localizacion']}
                    productFilter={soloUnidad && esCatalogo && unidad.modelo ? filtroUnidad : undefined}
                />
            </div>

            <div className="space-y-5 rounded-2xl bg-[rgb(var(--color-card))] p-4 shadow sm:p-6 lg:col-span-2">
                <section aria-labelledby="cot-cliente">
                    <h2 id="cot-cliente" className="text-base font-bold">{t('panel.quotes.customer')}</h2>
                    <div className="mt-3 grid gap-3 sm:grid-cols-3">
                        <Campo etiqueta={t('panel.quotes.customerName')} error={errores.cliente} className="sm:col-span-3">
                            <input value={datos.cliente} onChange={(e) => cambiarDato('cliente', e.target.value)} maxLength={120} className={CAMPO} autoComplete="off" />
                        </Campo>
                        <Campo etiqueta={t('panel.quotes.phone')} error={errores.telefono}>
                            <input value={datos.telefono} onChange={(e) => cambiarDato('telefono', e.target.value)} inputMode="tel" maxLength={20} className={CAMPO} placeholder={t('panel.quotes.phoneHint')} />
                        </Campo>
                        <Campo etiqueta={t('panel.quotes.email')} error={errores.email} className="sm:col-span-2">
                            <input value={datos.email} onChange={(e) => cambiarDato('email', e.target.value)} type="email" maxLength={120} className={CAMPO} />
                        </Campo>
                    </div>
                </section>

                <section aria-labelledby="cot-unidad">
                    <h2 id="cot-unidad" className="text-base font-bold">{t('panel.quotes.vehicle')}</h2>
                    <div className="mt-3 grid gap-3 sm:grid-cols-4">
                        <Campo etiqueta={t('vehicle.make')}>
                            <select
                                value={unidad.marca ?? ''}
                                onChange={(e) => setUnidad(e.target.value ? { marca: e.target.value } : {})}
                                className={CAMPO}
                            >
                                <option value="">{t('vehicle.pick')}</option>
                                {MARCAS.map(({ marca }) => <option key={marca} value={marca}>{marca}</option>)}
                                <option value={OTRA_MARCA}>{t('panel.quotes.otherMake')}</option>
                            </select>
                        </Campo>
                        {unidad.marca === OTRA_MARCA ? (
                            <Campo etiqueta={t('panel.quotes.vehicleFree')} className="sm:col-span-2">
                                <input
                                    value={unidad.otra ?? ''}
                                    onChange={(e) => setUnidad({ marca: OTRA_MARCA, otra: e.target.value })}
                                    maxLength={120}
                                    placeholder={t('panel.quotes.vehicleFreeHint')}
                                    className={CAMPO}
                                />
                            </Campo>
                        ) : (
                            <>
                                <Campo etiqueta={t('vehicle.model')}>
                                    <select
                                        value={unidad.modelo ?? ''}
                                        disabled={!unidad.marca}
                                        onChange={(e) => setUnidad({ marca: unidad.marca, ...(e.target.value ? { modelo: e.target.value } : {}) })}
                                        className={CAMPO}
                                    >
                                        <option value="">{t('vehicle.pick')}</option>
                                        {(MARCAS.find((m) => m.marca === unidad.marca)?.modelos ?? []).map(({ modelo }) => (
                                            <option key={modelo} value={modelo}>{modelo}</option>
                                        ))}
                                    </select>
                                </Campo>
                                <Campo etiqueta={t('vehicle.year')}>
                                    <select
                                        value={unidad.anio ?? ''}
                                        disabled={!unidad.modelo}
                                        onChange={(e) => setUnidad({ marca: unidad.marca, modelo: unidad.modelo, ...(e.target.value ? { anio: Number(e.target.value) } : {}) })}
                                        className={CAMPO}
                                    >
                                        <option value="">{t('vehicle.pick')}</option>
                                        {(unidad.modelo ? aniosDe(unidad.marca, unidad.modelo) : []).map((anio) => (
                                            <option key={anio} value={anio}>{anio}</option>
                                        ))}
                                    </select>
                                </Campo>
                            </>
                        )}
                        <Campo etiqueta={t('panel.quotes.vin')} error={errores.vin}>
                            <input
                                value={datos.vin}
                                onChange={(e) => cambiarDato('vin', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                                maxLength={17}
                                className={`${CAMPO} font-mono uppercase`}
                                placeholder={t('panel.quotes.vinHint')}
                            />
                        </Campo>
                    </div>
                </section>

                <section aria-labelledby="cot-conceptos">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 id="cot-conceptos" className="text-base font-bold">
                            {t('panel.quotes.lines')}
                            <span className="ml-2 text-sm font-normal text-[rgb(var(--color-gray-base))]">{lineas.length}/{MAX_RENGLONES}</span>
                        </h2>
                        <button
                            type="button"
                            onClick={agregarConcepto}
                            disabled={!editable || lineas.length >= MAX_RENGLONES}
                            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[rgb(var(--color-border))] px-3 text-sm font-semibold hover:border-amber-400 hover:bg-amber-400/15 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            <FaPlus className="size-3" aria-hidden="true" />
                            {t('panel.quotes.addConcept')}
                        </button>
                    </div>
                    {lineas.length === 0 ? (
                        <p className="mt-3 rounded-xl border border-dashed border-[rgb(var(--color-border))] p-6 text-center text-sm text-[rgb(var(--color-gray-base))]">
                            {t('panel.quotes.emptyLines')}
                        </p>
                    ) : (
                        <div className="mt-3 overflow-x-auto rounded-xl border border-[rgb(var(--color-border))]">
                            <table className="w-full min-w-[640px] text-sm">
                                <thead className="bg-[rgb(var(--color-bg))] text-left text-xs text-[rgb(var(--color-gray-base))]">
                                    <tr>
                                        <th className="w-24 px-3 py-2 font-semibold">{t('panel.quotes.qty')}</th>
                                        <th className="px-3 py-2 font-semibold">{t('panel.quotes.description')}</th>
                                        <th className="w-36 px-3 py-2 font-semibold">{t('panel.quotes.unitPrice')}</th>
                                        <th className="w-28 px-3 py-2 text-right font-semibold">{t('panel.quotes.amount')}</th>
                                        <th className="w-12 px-2 py-2"><span className="sr-only">{t('panel.quotes.remove')}</span></th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-[rgb(var(--color-border))]">
                                    {lineas.map((l) => (
                                        <LineaCotizacion
                                            key={l.clave}
                                            linea={l}
                                            onCambiar={(cambios) => cambiarLinea(l.clave, cambios)}
                                            onQuitar={() => quitarLinea(l.clave)}
                                        />
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>

                <Campo etiqueta={t('panel.quotes.notes')}>
                    <textarea
                        value={datos.notas}
                        onChange={(e) => cambiarDato('notas', e.target.value)}
                        maxLength={500}
                        rows={2}
                        className={`${CAMPO} h-auto py-2`}
                        placeholder={t('panel.quotes.notesHint')}
                    />
                </Campo>

                <div className="flex flex-col gap-3 rounded-xl bg-[#C62828] px-4 py-3 text-white sm:flex-row sm:items-center sm:justify-between">
                    <span className="font-bold">{t('panel.quotes.totalTax')}</span>
                    <span className="text-2xl font-extrabold tabular-nums">{formatoMoneda(total)}</span>
                </div>

                {error && (
                    <p role="alert" className="flex items-start gap-2 rounded-xl bg-[rgb(var(--color-error))]/10 px-3 py-2 text-sm font-medium">
                        <FaCircleExclamation className="mt-0.5 size-4 shrink-0 text-[rgb(var(--color-error))]" aria-hidden="true" />
                        {error}
                    </p>
                )}

                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-[rgb(var(--color-gray-base))]">
                        {t('panel.quotes.validityNote', { days: VIGENCIA_DIAS, branch: sucursal.label })}
                    </p>
                    <button
                        type="button"
                        onClick={guardar}
                        disabled={!puedeGuardar}
                        className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-amber-500 px-6 font-bold text-slate-900 shadow hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        <MdRequestQuote className="size-5" aria-hidden="true" />
                        {guardando ? t('panel.quotes.saving') : t('panel.quotes.save')}
                    </button>
                </div>
                {!editable && <p className="text-xs text-[rgb(var(--color-gray-base))]">{t('panel.quotes.readOnly')}</p>}
            </div>
        </div>
    );
}

function Campo({ etiqueta, error, className = '', children }) {
    return (
        <label className={`block ${className}`}>
            <span className="mb-1 block text-xs font-semibold text-[rgb(var(--color-gray-base))]">{etiqueta}</span>
            {children}
            {error && <span role="alert" className="mt-1 block text-xs font-medium text-[rgb(var(--color-error))]">{error}</span>}
        </label>
    );
}

/**
 * Un renglon: un producto (descripcion del catalogo, precio no menor al de la
 * sucursal) o un concepto libre (descripcion y precio que se escriben).
 */
function LineaCotizacion({ linea, onCambiar, onQuitar }) {
    const { t } = useTranslation();
    const producto = Boolean(linea.num_parte);
    const bajo = producto && Number(linea.precio) < linea.precioBase;
    const importe = (Number(linea.precio) || 0) * (Number(linea.cantidad) || 0);
    const sinExistencia = producto && Number(linea.existencia) < Number(linea.cantidad);

    return (
        <tr className={`align-top ${linea.sinPrecio ? 'bg-[rgb(var(--color-error))]/10' : ''}`}>
            <td className="px-3 py-2">
                <input
                    type="number"
                    min={1}
                    max={MAX_CANTIDAD}
                    value={linea.cantidad}
                    onChange={(e) => onCambiar({ cantidad: e.target.value === '' ? '' : Math.min(MAX_CANTIDAD, Math.max(1, Math.trunc(Number(e.target.value)) || 1)) })}
                    onBlur={() => { if (!(Number(linea.cantidad) >= 1)) onCambiar({ cantidad: 1 }); }}
                    aria-label={t('panel.quotes.qty')}
                    className="h-9 w-20 rounded-lg border border-[rgb(var(--color-border))] bg-[rgb(var(--color-bg))] px-2 text-right tabular-nums"
                />
            </td>
            <td className="px-3 py-2">
                {producto ? (
                    <>
                        <p className="font-medium">{linea.descripcion}</p>
                        <p className="text-xs text-[rgb(var(--color-gray-base))]">
                            {linea.num_parte}
                            {sinExistencia && <span className="ml-2 font-semibold text-amber-600">{t('panel.quotes.lowStock', { count: Number(linea.existencia) || 0 })}</span>}
                            {linea.sinPrecio && <span className="ml-2 font-semibold text-[rgb(var(--color-error))]">{t('panel.quotes.notSold')}</span>}
                        </p>
                    </>
                ) : (
                    <input
                        value={linea.descripcion}
                        onChange={(e) => onCambiar({ descripcion: e.target.value })}
                        maxLength={150}
                        placeholder={t('panel.quotes.conceptHint')}
                        aria-label={t('panel.quotes.description')}
                        className="h-9 w-full rounded-lg border border-[rgb(var(--color-border))] bg-[rgb(var(--color-bg))] px-2"
                    />
                )}
            </td>
            <td className="px-3 py-2">
                <input
                    type="number"
                    min={producto ? linea.precioBase : 0.01}
                    step="0.01"
                    value={linea.precio}
                    onChange={(e) => onCambiar({ precio: e.target.value })}
                    // Como en Tickets: un producto no se cotiza debajo del precio de la sucursal.
                    onBlur={() => { if (bajo || linea.precio === '') onCambiar({ precio: producto ? linea.precioBase : '' }); }}
                    aria-label={t('panel.quotes.unitPrice')}
                    className={`h-9 w-full rounded-lg border bg-[rgb(var(--color-bg))] px-2 text-right tabular-nums ${bajo ? 'border-[rgb(var(--color-error))]' : 'border-[rgb(var(--color-border))]'}`}
                />
                {bajo && <p className="mt-1 text-xs text-[rgb(var(--color-error))]">{t('panel.quotes.priceMin', { price: formatoMoneda(linea.precioBase) })}</p>}
            </td>
            <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatoMoneda(importe)}</td>
            <td className="px-2 py-2 text-center">
                <button
                    type="button"
                    onClick={onQuitar}
                    aria-label={`${t('panel.quotes.remove')} ${linea.num_parte || linea.descripcion}`}
                    className="grid size-9 place-items-center rounded-full text-[rgb(var(--color-error))] hover:bg-[rgb(var(--color-error))]/10"
                >
                    <FaTrashCan className="size-3.5" />
                </button>
            </td>
        </tr>
    );
}

/* --------------------------------------------------------------- historial */

function EstadoChip({ estado }) {
    const { t } = useTranslation();
    return (
        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONO_ESTADO[estado]}`}>
            {t(`panel.quotes.state.${estado}`)}
        </span>
    );
}

function QuoteHistory({ lista, onAbrir, onRecargar }) {
    const { t } = useTranslation();
    const [filtro, setFiltro] = useState('todas');
    const [busqueda, setBusqueda] = useState('');
    const hoy = hoyMx();

    const conEstado = useMemo(
        () => lista.cotizaciones.map((c) => ({ ...c, estadoActual: estadoCotizacion(c, hoy) })),
        [lista.cotizaciones, hoy]
    );
    const cuentas = useMemo(() => conEstado.reduce((acc, c) => ({ ...acc, [c.estadoActual]: (acc[c.estadoActual] || 0) + 1 }), {}), [conEstado]);
    const palabras = busqueda.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const visibles = conEstado.filter((c) => (filtro === 'todas' || c.estadoActual === filtro)
        && palabras.every((p) => `${c.folio} ${c.cliente} ${c.telefono ?? ''} ${c.vehiculo ?? ''} ${c.folio_venta ?? ''}`.toLowerCase().includes(p)));

    return (
        <div className="rounded-2xl bg-[rgb(var(--color-card))] p-4 shadow sm:p-6">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div role="tablist" className="flex flex-wrap gap-1 rounded-xl bg-[rgb(var(--color-bg))] p-1">
                    {['todas', ...ESTADOS_COTIZACION].map((estado) => (
                        <button
                            key={estado}
                            type="button"
                            role="tab"
                            aria-selected={filtro === estado}
                            onClick={() => setFiltro(estado)}
                            className={`flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition ${filtro === estado
                                ? 'bg-amber-500 text-slate-900 shadow'
                                : 'text-[rgb(var(--color-gray-base))] hover:text-[rgb(var(--color-text))]'}`}
                        >
                            {t(estado === 'todas' ? 'panel.quotes.all' : `panel.quotes.stateTab.${estado}`)}
                            <span className="rounded-full bg-[rgb(var(--color-gray))] px-1.5 text-xs tabular-nums">
                                {estado === 'todas' ? conEstado.length : cuentas[estado] || 0}
                            </span>
                        </button>
                    ))}
                </div>
                <div className="flex items-center gap-2">
                    <input
                        type="search"
                        value={busqueda}
                        onChange={(e) => setBusqueda(e.target.value)}
                        placeholder={t('panel.quotes.search')}
                        className={`${CAMPO} lg:w-80`}
                    />
                    <button
                        type="button"
                        onClick={onRecargar}
                        aria-label={t('panel.quotes.reload')}
                        className="grid size-11 shrink-0 place-items-center rounded-full border border-[rgb(var(--color-border))] hover:bg-amber-400/15"
                    >
                        <FaArrowsRotate className={`size-4 ${lista.estado === 'cargando' ? 'animate-spin' : ''}`} />
                    </button>
                </div>
            </div>

            {lista.estado === 'error' ? (
                <p role="alert" className="mt-6 text-center text-sm">{lista.mensaje}</p>
            ) : visibles.length === 0 ? (
                <p role="status" className="mt-6 p-6 text-center text-sm text-[rgb(var(--color-gray-base))]">
                    {lista.estado === 'cargando' ? t('panel.quotes.loading') : t('panel.quotes.emptyHistory')}
                </p>
            ) : (
                <div className="mt-5 overflow-x-auto rounded-xl border border-[rgb(var(--color-border))]">
                    <table className="w-full min-w-[860px] text-sm">
                        <thead className="bg-[rgb(var(--color-bg))] text-left text-xs text-[rgb(var(--color-gray-base))]">
                            <tr>
                                <th className="px-4 py-2.5 font-semibold">{t('panel.quotes.folio')}</th>
                                <th className="px-4 py-2.5 font-semibold">{t('panel.quotes.date')}</th>
                                <th className="px-4 py-2.5 font-semibold">{t('panel.quotes.customer')}</th>
                                <th className="px-4 py-2.5 font-semibold">{t('panel.quotes.vehicle')}</th>
                                <th className="px-4 py-2.5 text-right font-semibold">{t('panel.quotes.total')}</th>
                                <th className="px-4 py-2.5 font-semibold">{t('panel.quotes.validUntil')}</th>
                                <th className="px-4 py-2.5 font-semibold">{t('panel.quotes.stateLabel')}</th>
                                <th className="px-4 py-2.5 font-semibold">{t('panel.quotes.seller')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[rgb(var(--color-border))]">
                            {visibles.map((c) => (
                                <tr
                                    key={c.idcotizacion}
                                    onClick={() => onAbrir(c.idcotizacion)}
                                    className="cursor-pointer hover:bg-amber-400/10"
                                >
                                    <td className="px-4 py-3">
                                        <button type="button" onClick={(e) => { e.stopPropagation(); onAbrir(c.idcotizacion); }} className="font-mono font-semibold underline-offset-4 hover:underline">
                                            {c.folio}
                                        </button>
                                    </td>
                                    <td className="px-4 py-3 whitespace-nowrap">{fechaDe(c.creado)}</td>
                                    <td className="px-4 py-3">
                                        {c.cliente}
                                        {c.telefono && <span className="block text-xs text-[rgb(var(--color-gray-base))]">{c.telefono}</span>}
                                    </td>
                                    <td className="px-4 py-3">{c.vehiculo || '—'}</td>
                                    <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatoMoneda(c.total)}</td>
                                    <td className="px-4 py-3 whitespace-nowrap">{fechaDe(`${c.vigencia}T12:00:00Z`)}</td>
                                    <td className="px-4 py-3">
                                        <EstadoChip estado={c.estadoActual} />
                                        {c.folio_venta && <span className="block text-xs text-[rgb(var(--color-gray-base))]">{c.folio_venta}</span>}
                                    </td>
                                    <td className="px-4 py-3">{c.vendedor || '—'}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}

/* ------------------------------------------------------------------ detalle */

function QuoteDetail({ abierta, editable, onCerrar, onDuplicar, onCancelar }) {
    const { t } = useTranslation();
    const documento = useRef(null);
    const [confirmando, setConfirmando] = useState(false);
    const [ocupado, setOcupado] = useState(false);
    const cotizacion = abierta.cotizacion;
    const imprimir = useReactToPrint({
        contentRef: documento,
        documentTitle: cotizacion ? `Cotizacion ${cotizacion.folio} ${cotizacion.cliente}` : 'Cotizacion',
    });

    useEffect(() => {
        const alEscape = (e) => { if (e.key === 'Escape') onCerrar(); };
        window.addEventListener('keydown', alEscape);
        return () => window.removeEventListener('keydown', alEscape);
    }, [onCerrar]);

    const estado = cotizacion ? estadoCotizacion(cotizacion) : null;
    const mensaje = cotizacion
        ? t('panel.quotes.whatsappMessage', {
            name: cotizacion.cliente.split(/\s+/)[0],
            folio: cotizacion.folio,
            total: formatoMoneda(cotizacion.total),
            until: fechaLarga(cotizacion.vigencia),
        })
        : '';

    return (
        <PopPortal>
            <div className="fixed inset-0 z-[70] flex justify-end bg-black/50" role="dialog" aria-modal="true" aria-labelledby="cot-detalle" onClick={onCerrar}>
                <div className="flex h-full w-full max-w-2xl flex-col bg-[rgb(var(--color-card))] text-[rgb(var(--color-text))] shadow-2xl" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-start justify-between gap-4 border-b border-[rgb(var(--color-border))] p-5">
                        <div>
                            <p className="text-xs font-semibold uppercase tracking-wide text-[rgb(var(--color-gray-base))]">{t('panel.quotes.detailEyebrow')}</p>
                            <h2 id="cot-detalle" className="mt-1 font-mono text-2xl font-bold">{cotizacion?.folio ?? '…'}</h2>
                            {cotizacion && (
                                <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-[rgb(var(--color-gray-base))]">
                                    <EstadoChip estado={estado} />
                                    {fechaDe(cotizacion.creado)}
                                    {cotizacion.vendedor && <span>· {t('panel.quotes.byName', { name: cotizacion.vendedor })}</span>}
                                </p>
                            )}
                        </div>
                        <button type="button" onClick={onCerrar} aria-label={t('panel.quotes.close')} className="grid size-10 place-items-center rounded-full hover:bg-[rgb(var(--color-text))]/10">
                            <FaXmark className="size-4" />
                        </button>
                    </div>

                    {abierta.cargando || !cotizacion ? (
                        <p className="p-6 text-center text-sm text-[rgb(var(--color-gray-base))]">{t('panel.quotes.loading')}</p>
                    ) : (
                        <>
                            <div className="flex-1 space-y-5 overflow-y-auto p-5">
                                <dl className="grid gap-3 text-sm sm:grid-cols-2">
                                    <Dato etiqueta={t('panel.quotes.customer')} valor={cotizacion.cliente} />
                                    <Dato etiqueta={t('panel.quotes.phone')} valor={cotizacion.telefono} />
                                    <Dato etiqueta={t('panel.quotes.email')} valor={cotizacion.email} />
                                    <Dato etiqueta={t('panel.quotes.vehicle')} valor={cotizacion.vehiculo} />
                                    <Dato etiqueta={t('panel.quotes.vin')} valor={cotizacion.vin} mono />
                                    <Dato
                                        etiqueta={t('panel.quotes.validUntil')}
                                        valor={`${fechaLarga(cotizacion.vigencia)} · ${cotizacion.sucursal}`}
                                    />
                                </dl>
                                {estado === 'vendida' && (
                                    <p className="rounded-xl bg-sky-500/15 px-3 py-2 text-sm font-medium">
                                        {t('panel.quotes.soldIn', { folio: cotizacion.folio_venta })}
                                    </p>
                                )}
                                <ul className="divide-y divide-[rgb(var(--color-border))] rounded-xl border border-[rgb(var(--color-border))]">
                                    {cotizacion.conceptos.map((c) => (
                                        <li key={c.posicion} className="flex items-start gap-3 px-3 py-2.5 text-sm">
                                            <span className="w-10 shrink-0 tabular-nums text-[rgb(var(--color-gray-base))]">{c.cantidad}×</span>
                                            <span className="min-w-0 flex-1">
                                                {c.descripcion}
                                                {c.num_parte && <span className="block text-xs text-[rgb(var(--color-gray-base))]">{c.num_parte}</span>}
                                            </span>
                                            <span className="shrink-0 text-right tabular-nums">
                                                <span className="block font-semibold">{formatoMoneda(c.precio * c.cantidad)}</span>
                                                <span className="block text-xs text-[rgb(var(--color-gray-base))]">{formatoMoneda(c.precio)} c/u</span>
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                                <div className="flex items-center justify-between rounded-xl bg-[#C62828] px-4 py-3 text-white">
                                    <span className="font-bold">{t('panel.quotes.totalTax')}</span>
                                    <span className="text-xl font-extrabold tabular-nums">{formatoMoneda(cotizacion.total)}</span>
                                </div>
                                {cotizacion.notas && (
                                    <p className="whitespace-pre-line rounded-xl bg-[rgb(var(--color-bg))] px-3 py-2 text-sm">{cotizacion.notas}</p>
                                )}
                            </div>

                            <div className="space-y-2 border-t border-[rgb(var(--color-border))] p-4">
                                {confirmando ? (
                                    <div className="flex flex-col gap-2 rounded-xl bg-[rgb(var(--color-error))]/10 p-3 sm:flex-row sm:items-center sm:justify-between">
                                        <p className="text-sm font-medium">{t('panel.quotes.cancelConfirm', { folio: cotizacion.folio })}</p>
                                        <div className="flex gap-2">
                                            <button type="button" onClick={() => setConfirmando(false)} className="h-9 rounded-full px-4 text-sm font-semibold hover:bg-[rgb(var(--color-text))]/10">
                                                {t('panel.quotes.keep')}
                                            </button>
                                            <button
                                                type="button"
                                                disabled={ocupado}
                                                onClick={async () => { setOcupado(true); await onCancelar(cotizacion); setOcupado(false); }}
                                                className="h-9 rounded-full bg-[rgb(var(--color-error))] px-4 text-sm font-semibold text-white disabled:opacity-60"
                                            >
                                                {t('panel.quotes.cancel')}
                                            </button>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="flex flex-wrap gap-2">
                                        <Accion onClick={imprimir} icono={FaPrint} texto={t('panel.quotes.print')} />
                                        {cotizacion.telefono && (
                                            <Accion href={whatsappCliente(cotizacion.telefono, mensaje)} icono={FaWhatsapp} texto={t('panel.quotes.whatsapp')} />
                                        )}
                                        {editable && estado === 'vigente' && (
                                            <Link
                                                href={`/productivity?load=tickets&cotizacion=${cotizacion.idcotizacion}`}
                                                className="inline-flex h-10 items-center gap-2 rounded-full bg-amber-500 px-4 text-sm font-bold text-slate-900 shadow hover:bg-amber-400"
                                            >
                                                <IoTicket className="size-4" aria-hidden="true" />
                                                {t('panel.quotes.sell')}
                                            </Link>
                                        )}
                                        {editable && <Accion onClick={() => onDuplicar(cotizacion)} icono={FaCopy} texto={t('panel.quotes.duplicate')} />}
                                        {editable && (estado === 'vigente' || estado === 'vencida') && (
                                            <Accion onClick={() => setConfirmando(true)} icono={FaTrashCan} texto={t('panel.quotes.cancel')} peligro />
                                        )}
                                    </div>
                                )}
                                {estado === 'vencida' && <p className="text-xs text-[rgb(var(--color-gray-base))]">{t('panel.quotes.expiredHint')}</p>}
                            </div>
                            <div className="hidden">
                                <QuoteDocument ref={documento} cotizacion={cotizacion} />
                            </div>
                        </>
                    )}
                </div>
            </div>
        </PopPortal>
    );
}

function Dato({ etiqueta, valor, mono }) {
    return (
        <div>
            <dt className="text-xs text-[rgb(var(--color-gray-base))]">{etiqueta}</dt>
            <dd className={`mt-0.5 font-medium ${mono ? 'font-mono' : ''}`}>{valor || '—'}</dd>
        </div>
    );
}

function Accion({ onClick, href, icono: Icono, texto, peligro }) {
    const clase = `inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition ${peligro
        ? 'border-[rgb(var(--color-error))]/40 text-[rgb(var(--color-error))] hover:bg-[rgb(var(--color-error))]/10'
        : 'border-[rgb(var(--color-border))] hover:border-amber-400 hover:bg-amber-400/15'}`;
    if (href) {
        return (
            <a href={href} target="_blank" rel="noopener noreferrer" className={clase}>
                <Icono className="size-4" aria-hidden="true" />
                {texto}
            </a>
        );
    }
    return (
        <button type="button" onClick={onClick} className={clase}>
            <Icono className="size-4" aria-hidden="true" />
            {texto}
        </button>
    );
}
