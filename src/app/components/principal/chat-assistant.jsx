'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { PiCarProfileFill, PiChatCircleDotsFill } from 'react-icons/pi';
import { FaArrowUp, FaRotateLeft, FaWhatsapp, FaXmark } from 'react-icons/fa6';
import { pedirArbol } from '@/app/components/principal/vehicle-garage';
import { formatoPrecio } from '@/app/lib/ofertas-tienda';
import { resolveProductImage } from '@/app/lib/product-images';
import { enlaceWhatsappTienda } from '@/app/lib/soluciones';
import { guardarVehiculo, useVehiculo } from '@/app/lib/use-vehiculo';
import { etiquetaVehiculo, vehiculoAParametro } from '@/app/lib/vehiculos';
import { useTranslation } from '@/app/lib/text/text-provider';

/**
 * El asistente de contacto de ztellarcar (components/chat-assistant.tsx),
 * para refautomex: averigua que necesita el cliente y para que auto, le
 * sugiere piezas de la tienda (/api/piezas) y le arma una ficha que manda por
 * WhatsApp a un asesor. No usa IA: es un guion con respuestas rapidas.
 */

const INTENCIONES = ['pieza', 'compatibilidad', 'taller', 'pedido', 'asesor'];

const plano = (texto) => String(texto ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const escapar = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const marcasDe = (arbol) => arbol.map((m) => m.marca);
const modelosDe = (arbol, marca) => arbol.find((m) => m.marca === marca)?.modelos.map((x) => x.modelo) ?? [];
const aniosDeArbol = (arbol, marca, modelo) => arbol.find((m) => m.marca === marca)?.modelos.find((x) => x.modelo === modelo)?.anios ?? [];

/** "Tengo un jetta 2012" -> { marca: 'Volkswagen', modelo: 'Jetta', anio: 2012 } (lo que se reconozca). */
const leerVehiculo = (texto, arbol) => {
    const t = plano(texto);
    const salida = { crudo: texto.trim() };
    for (const { marca, modelos } of arbol) {
        const lista = modelos.map((x) => x.modelo).sort((a, b) => b.length - a.length);
        const modelo = lista.find((m) => new RegExp(`\\b${escapar(plano(m))}\\b`).test(t));
        if (modelo) {
            salida.marca = marca;
            salida.modelo = modelo;
            break;
        }
        if (!salida.marca && new RegExp(`\\b${escapar(plano(marca))}\\b`).test(t)) salida.marca = marca;
    }
    const anio = t.match(/\b(19[5-9]\d|20[0-3]\d)\b/);
    if (anio) salida.anio = Number(anio[1]);
    return salida;
};

const completo = (v) => Boolean(v?.marca && v?.modelo && v?.anio);

export default function ChatAssistant({ lang = 'es' }) {
    const { t } = useTranslation();
    const vehiculo = useVehiculo();
    const [abierto, setAbierto] = useState(false);
    const [usado, setUsado] = useState(false);
    const [arbol, setArbol] = useState([]);
    const [mensajes, setMensajes] = useState([]);
    const [respuestas, setRespuestas] = useState([]);
    const [etapa, setEtapa] = useState('intencion');
    const [datos, setDatos] = useState({});
    const [escribiendo, setEscribiendo] = useState(false);
    const [entrada, setEntrada] = useState('');
    const secuencia = useRef(0);
    const relojes = useRef([]);
    const registro = useRef(null);
    const campo = useRef(null);

    const etiqueta = useCallback((v) => (v ? (completo(v) ? etiquetaVehiculo(v) : [v.marca, v.modelo, v.anio].filter(Boolean).join(' ') || v.crudo) : '') || t('chat.unspecified'), [t]);

    const limpiarRelojes = () => {
        relojes.current.forEach((r) => window.clearTimeout(r));
        relojes.current = [];
    };
    useEffect(() => limpiarRelojes, []);

    useEffect(() => {
        if (!abierto) return;
        pedirArbol().then(setArbol);
    }, [abierto]);

    // El bot "escribe" un momento antes de cada mensaje, como en ztellarcar.
    const decir = useCallback((piezas, siguiente) => {
        setRespuestas([]);
        setEtapa(siguiente.etapa);
        let espera = 0;
        piezas.forEach((pieza, i) => {
            espera += 380 + Math.min(700, (pieza.texto?.length ?? 60) * 9);
            relojes.current.push(
                window.setTimeout(() => setEscribiendo(true), espera - 340),
                window.setTimeout(() => {
                    setMensajes((m) => [...m, { ...pieza, id: ++secuencia.current, de: 'bot' }]);
                    if (i === piezas.length - 1) {
                        setEscribiendo(false);
                        setRespuestas(siguiente.respuestas ?? []);
                    }
                }, espera)
            );
        });
    }, []);

    const usuarioDice = (texto) => setMensajes((m) => [...m, { id: ++secuencia.current, de: 'usuario', texto }]);

    const opcionesMarca = useCallback(() => marcasDe(arbol).slice(0, 6).map((m) => ({ texto: m, valor: m })), [arbol]);

    const pedirVehiculo = useCallback((intencion) => {
        if (vehiculo?.anio) {
            decir([{ texto: t('chat.confirmVehicle', { vehicle: etiquetaVehiculo(vehiculo) }) }], {
                etapa: 'confirmar-auto',
                respuestas: [{ texto: t('chat.yes'), valor: 'si' }, { texto: t('chat.otherCar'), valor: 'no' }],
            });
            return;
        }
        decir([{ texto: t(intencion === 'taller' ? 'chat.askVehicleService' : 'chat.askVehicle') }], {
            etapa: 'auto',
            respuestas: opcionesMarca(),
        });
    }, [decir, opcionesMarca, t, vehiculo]);

    const empezar = useCallback((intencion) => {
        setDatos({ intencion });
        if (intencion === 'pedido') {
            decir([{ texto: t('chat.orderInfo1') }, { texto: t('chat.orderInfo2') }], { etapa: 'pedido' });
        } else if (intencion === 'asesor') {
            decir([{ texto: t('chat.advisorAsk') }], { etapa: 'necesidad' });
        } else {
            pedirVehiculo(intencion);
        }
    }, [decir, pedirVehiculo, t]);

    const saludar = useCallback(() => {
        decir([{ texto: t('chat.greet1') }, { texto: t('chat.greet2') }], {
            etapa: 'intencion',
            respuestas: INTENCIONES.map((i) => ({ texto: t(`chat.intent.${i}`), valor: i })),
        });
    }, [decir, t]);

    const pedirNecesidad = (intencion) => {
        const clave = intencion === 'compatibilidad' ? 'chat.needFit' : intencion === 'taller' ? 'chat.needService' : 'chat.needPart';
        decir([{ texto: t(clave) }], { etapa: 'necesidad' });
    };

    const pedirNombre = () => decir([{ texto: t('chat.askName') }], {
        etapa: 'nombre',
        respuestas: [{ texto: t('chat.skipName'), valor: '__omitir' }],
    });

    const mostrarFicha = () => decir([{ texto: t('chat.summaryIntro') }, { ficha: true }], {
        etapa: 'ficha',
        respuestas: [{ texto: t('chat.restart'), valor: '__reiniciar' }],
    });

    const autoListo = (v) => {
        setDatos((d) => ({ ...d, vehiculo: v }));
        if (completo(v) && !vehiculo) guardarVehiculo({ marca: v.marca, modelo: v.modelo, anio: v.anio });
        pedirNecesidad(datos.intencion);
    };

    useEffect(() => {
        if (!abierto) return undefined;
        const id = window.setTimeout(() => {
            if (secuencia.current === 0) saludar();
            if (window.matchMedia('(pointer: fine)').matches) campo.current?.focus({ preventScroll: true });
        }, 120);
        const alEscape = (e) => { if (e.key === 'Escape') setAbierto(false); };
        window.addEventListener('keydown', alEscape);
        return () => {
            window.clearTimeout(id);
            window.removeEventListener('keydown', alEscape);
        };
    }, [abierto, saludar]);

    useEffect(() => {
        registro.current?.scrollTo({ top: registro.current.scrollHeight, behavior: 'smooth' });
    }, [mensajes, escribiendo, respuestas]);

    // En el celular el chat ocupa la pantalla: la pagina de atras no se desplaza.
    useEffect(() => {
        if (!abierto || !window.matchMedia('(max-width: 639px)').matches) return undefined;
        const raiz = document.documentElement;
        const antes = raiz.style.overflow;
        raiz.style.overflow = 'hidden';
        return () => { raiz.style.overflow = antes; };
    }, [abierto]);

    const reiniciar = () => {
        limpiarRelojes();
        setMensajes([]);
        setDatos({});
        setEscribiendo(false);
        secuencia.current = 0;
        saludar();
    };

    const buscar = async (texto, d) => {
        if (d.intencion === 'asesor') {
            setDatos({ ...d, necesidad: texto });
            pedirNombre();
            return;
        }
        const params = new URLSearchParams({ q: texto, ...(completo(d.vehiculo) ? { vehiculo: vehiculoAParametro(d.vehiculo) } : {}) });
        const piezas = await fetch(`/api/piezas?${params}`).then((r) => (r.ok ? r.json() : { piezas: [] })).then((r) => r.piezas ?? []).catch(() => []);
        setDatos({ ...d, necesidad: texto, piezas });
        if (d.intencion === 'taller') {
            decir([
                { texto: t('chat.serviceFound') },
                ...(piezas.length ? [{ texto: t('chat.serviceParts'), piezas }] : []),
                { texto: t('chat.askZip') },
            ], { etapa: 'cp' });
            return;
        }
        if (piezas.length) {
            decir([{ texto: t('chat.found'), piezas }, { texto: t('chat.confirmAdvisor') }], {
                etapa: 'despues',
                respuestas: [{ texto: t('chat.continue'), valor: 'seguir' }, { texto: t('chat.again'), valor: 'otra' }],
            });
            return;
        }
        decir([{ texto: t('chat.notFound') }], {
            etapa: 'despues',
            respuestas: [{ texto: t('chat.contactMe'), valor: 'seguir' }, { texto: t('chat.again'), valor: 'otra' }],
        });
    };

    const elegir = (r) => {
        if (r.valor === '__reiniciar') return reiniciar();
        usuarioDice(r.texto);
        const d = datos;
        switch (etapa) {
            case 'intencion':
                return empezar(r.valor);
            case 'confirmar-auto':
                if (r.valor === 'si' && vehiculo) return autoListo(vehiculo);
                return decir([{ texto: t('chat.otherVehicle') }], { etapa: 'auto', respuestas: opcionesMarca() });
            case 'auto':
                setDatos({ ...d, vehiculo: { marca: r.valor } });
                return decir([{ texto: t('chat.askModel', { make: r.valor }) }], {
                    etapa: 'modelo',
                    respuestas: modelosDe(arbol, r.valor).slice(0, 12).map((m) => ({ texto: m, valor: m })),
                });
            case 'modelo':
                setDatos({ ...d, vehiculo: { ...d.vehiculo, modelo: r.valor } });
                return decir([{ texto: t('chat.askYear') }], {
                    etapa: 'anio',
                    respuestas: aniosDeArbol(arbol, d.vehiculo?.marca, r.valor).slice(0, 8).map((a) => ({ texto: String(a), valor: String(a) })),
                });
            case 'anio':
                return autoListo({ ...d.vehiculo, anio: Number(r.valor) });
            case 'despues':
                if (r.valor === 'otra') return pedirNecesidad(d.intencion);
                return pedirNombre();
            case 'nombre':
                setDatos({ ...d, nombre: undefined });
                return mostrarFicha();
            default:
                return undefined;
        }
    };

    const enviar = () => {
        const texto = entrada.trim();
        if (!texto || escribiendo) return undefined;
        setEntrada('');
        usuarioDice(texto);
        const d = datos;
        switch (etapa) {
            case 'intencion': {
                // Escribir de entrada es buscar una pieza; si nombra el auto, se toma.
                const v = leerVehiculo(texto, arbol);
                const conAuto = v.marca || v.modelo ? v : undefined;
                setDatos({ intencion: 'pieza', vehiculo: conAuto });
                return buscar(texto, { intencion: 'pieza', vehiculo: conAuto });
            }
            case 'confirmar-auto':
            case 'auto':
            case 'modelo':
            case 'anio': {
                const leido = leerVehiculo(texto, arbol);
                const junto = { ...d.vehiculo, ...Object.fromEntries(Object.entries(leido).filter(([, valor]) => valor)) };
                if (completo(junto) || etapa === 'anio' || !junto.marca) return autoListo(junto);
                setDatos({ ...d, vehiculo: junto });
                if (!junto.modelo) {
                    return decir([{ texto: t('chat.askModel', { make: junto.marca }) }], {
                        etapa: 'modelo',
                        respuestas: modelosDe(arbol, junto.marca).slice(0, 12).map((m) => ({ texto: m, valor: m })),
                    });
                }
                return decir([{ texto: t('chat.askYear') }], {
                    etapa: 'anio',
                    respuestas: aniosDeArbol(arbol, junto.marca, junto.modelo).slice(0, 8).map((a) => ({ texto: String(a), valor: String(a) })),
                });
            }
            case 'necesidad':
            case 'despues':
                return buscar(texto, d);
            case 'cp':
                setDatos({ ...d, cp: texto.replace(/\D/g, '').slice(0, 5) || texto });
                return pedirNombre();
            case 'pedido':
                setDatos({ ...d, pedido: texto.toUpperCase() });
                return pedirNombre();
            case 'nombre':
                setDatos({ ...d, nombre: texto.split(/\s+/).slice(0, 3).join(' ') });
                return mostrarFicha();
            default:
                return reiniciar();
        }
    };

    const aceptaTexto = etapa !== 'ficha' && !escribiendo;

    return (
        <>
            <div className={`pointer-events-auto fixed bottom-3 right-3 z-[60] sm:bottom-6 sm:right-6 ${abierto ? 'max-sm:hidden' : ''}`}>
                <button
                    type="button"
                    onClick={() => { setAbierto((a) => !a); setUsado(true); }}
                    aria-expanded={abierto}
                    aria-controls="chat-asistente"
                    className="relative flex h-14 items-center gap-2 rounded-full bg-[rgb(var(--color-galaxy))] px-4 text-sm font-bold text-[rgb(var(--color-text))] shadow-lg shadow-[rgb(var(--color-galaxy))]/50 transition hover:-translate-y-0.5"
                >
                    {!abierto && !usado && (
                        <span aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 rounded-full bg-[rgb(var(--color-galaxy))] motion-safe:animate-ping opacity-40" />
                    )}
                    <span className="relative">
                        {abierto ? <FaXmark className="size-4" /> : <PiChatCircleDotsFill className="size-6" />}
                        {!abierto && !usado && <span className="absolute -right-1 -top-1 size-3 rounded-full border-2 border-white bg-red-600" />}
                    </span>
                    <span className="hidden sm:inline">{t('chat.launcher')}</span>
                    <span className="sr-only">{t(abierto ? 'chat.close' : 'chat.open')}</span>
                </button>
            </div>

            <AnimatePresence>
                {abierto && (
                    <motion.div
                        id="chat-asistente"
                        role="dialog"
                        aria-label={t('chat.dialog')}
                        initial={{ opacity: 0, y: 16, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 12, scale: 0.98 }}
                        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                        style={{ transformOrigin: 'bottom right' }}
                        className="pointer-events-auto fixed inset-0 z-[60] flex h-[100dvh] flex-col bg-[rgb(var(--color-bg))] text-[rgb(var(--color-text))] sm:inset-auto sm:bottom-24 sm:right-6 sm:h-[min(76svh,640px)] sm:w-[400px] sm:rounded-3xl sm:border sm:border-[rgb(var(--color-text))]/10 sm:shadow-2xl"
                    >
                        <div className="flex items-center gap-3 border-b border-[rgb(var(--color-text))]/10 px-4 py-3.5">
                            <span className="grid size-10 place-items-center rounded-full bg-[rgb(var(--color-galaxy))]">
                                <PiCarProfileFill className="size-5" aria-hidden="true" />
                            </span>
                            <div className="min-w-0 flex-1">
                                <p className="text-sm font-bold">Refautomex</p>
                                <p className="flex items-center gap-1.5 text-xs text-[rgb(var(--color-text))]/60">
                                    <span className="size-1.5 rounded-full bg-emerald-500" /> {t('chat.online')}
                                </p>
                            </div>
                            <button type="button" onClick={reiniciar} aria-label={t('chat.restartAria')} className="grid size-9 place-items-center rounded-full text-[rgb(var(--color-text))]/60 hover:bg-[rgb(var(--color-text))]/10">
                                <FaRotateLeft className="size-3.5" />
                            </button>
                            <button type="button" onClick={() => setAbierto(false)} aria-label={t('chat.close')} className="grid size-9 place-items-center rounded-full text-[rgb(var(--color-text))]/60 hover:bg-[rgb(var(--color-text))]/10">
                                <FaXmark className="size-4" />
                            </button>
                        </div>

                        <div ref={registro} role="log" aria-live="polite" className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain bg-[rgb(var(--color-card))] px-4 py-5">
                            {mensajes.map((m) => (m.ficha ? (
                                <Ficha key={m.id} datos={datos} etiqueta={etiqueta} />
                            ) : m.piezas ? (
                                <div key={m.id} className="space-y-2">
                                    {m.texto && <Burbuja de="bot">{m.texto}</Burbuja>}
                                    <div className="space-y-1.5">
                                        {m.piezas.map((p) => <Pieza key={p.num_parte} pieza={p} lang={lang} />)}
                                    </div>
                                </div>
                            ) : (
                                <Burbuja key={m.id} de={m.de}>{m.texto}</Burbuja>
                            )))}
                            {escribiendo && <Escribiendo />}
                        </div>

                        {respuestas.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 border-t border-[rgb(var(--color-text))]/10 px-4 py-3">
                                {respuestas.map((r) => (
                                    <button
                                        key={r.valor}
                                        type="button"
                                        onClick={() => elegir(r)}
                                        className="rounded-full border border-[rgb(var(--color-text))]/20 px-3 py-1.5 text-[13px] transition hover:border-[rgb(var(--color-galaxy))] hover:bg-[rgb(var(--color-galaxy))]"
                                    >
                                        {r.texto}
                                    </button>
                                ))}
                            </div>
                        )}

                        <form
                            onSubmit={(e) => { e.preventDefault(); enviar(); }}
                            className="flex items-center gap-2 border-t border-[rgb(var(--color-text))]/10 p-2.5"
                        >
                            <label htmlFor="chat-entrada" className="sr-only">{t('chat.inputLabel')}</label>
                            <input
                                id="chat-entrada"
                                ref={campo}
                                value={entrada}
                                onChange={(e) => setEntrada(e.target.value)}
                                disabled={!aceptaTexto}
                                placeholder={etapa === 'ficha' ? t('chat.ended') : t('chat.placeholder')}
                                autoComplete="off"
                                enterKeyHint="send"
                                className="h-11 min-w-0 flex-1 bg-transparent px-2 text-[15px] outline-none placeholder:text-[rgb(var(--color-text))]/40 disabled:opacity-50"
                            />
                            <button
                                type="submit"
                                disabled={!entrada.trim() || !aceptaTexto}
                                aria-label={t('chat.send')}
                                className="grid size-10 shrink-0 place-items-center rounded-full bg-[rgb(var(--color-galaxy))] transition disabled:opacity-30"
                            >
                                <FaArrowUp className="size-4" />
                            </button>
                        </form>
                    </motion.div>
                )}
            </AnimatePresence>
        </>
    );
}

function Burbuja({ de, children }) {
    return (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className={`flex ${de === 'usuario' ? 'justify-end' : 'justify-start'}`}>
            <p className={`max-w-[85%] whitespace-pre-line px-3.5 py-2.5 text-[14px] leading-relaxed ${de === 'usuario'
                ? 'rounded-2xl rounded-br-sm bg-[rgb(var(--color-text))] text-[rgb(var(--color-bg))]'
                : 'rounded-2xl rounded-bl-sm border border-[rgb(var(--color-text))]/10 bg-[rgb(var(--color-bg))]'}`}
            >
                {children}
            </p>
        </motion.div>
    );
}

function Escribiendo() {
    const { t } = useTranslation();
    return (
        <div className="flex">
            <span className="flex gap-1 rounded-2xl rounded-bl-sm border border-[rgb(var(--color-text))]/10 bg-[rgb(var(--color-bg))] px-3.5 py-3" aria-label={t('chat.typing')}>
                {[0, 1, 2].map((i) => (
                    <span key={i} className="size-1.5 rounded-full bg-[rgb(var(--color-text))]/40 motion-safe:animate-bounce" style={{ animationDelay: `${i * 120}ms`, animationDuration: '0.9s' }} />
                ))}
            </span>
        </div>
    );
}

function Pieza({ pieza, lang }) {
    const { t } = useTranslation();
    return (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-3 rounded-2xl border border-[rgb(var(--color-text))]/10 bg-[rgb(var(--color-bg))] p-2 pr-3">
            <img src={resolveProductImage(pieza.ruta)} alt="" loading="lazy" className="size-12 shrink-0 rounded-xl bg-white object-contain p-1" />
            <div className="min-w-0 flex-1">
                <Link href={`/section/products?${new URLSearchParams({ lang, q: pieza.num_parte })}`} className="block truncate text-[13px] font-semibold hover:underline">
                    {pieza.descripcion}
                </Link>
                <p className="flex items-center gap-2 text-xs text-[rgb(var(--color-text))]/60">
                    <span className="tabular-nums">{formatoPrecio(pieza.precio)}</span>
                    {pieza.compatible !== null && (
                        <span className={`flex items-center gap-1 ${pieza.compatible ? 'text-emerald-600' : ''}`}>
                            <span className={`size-1.5 rounded-full ${pieza.compatible ? 'bg-emerald-500' : 'bg-[rgb(var(--color-text))]/30'}`} />
                            {t(pieza.compatible ? 'chat.compatible' : 'chat.toConfirm')}
                        </span>
                    )}
                </p>
            </div>
        </motion.div>
    );
}

function Ficha({ datos, etiqueta }) {
    const { t } = useTranslation();
    const motivo = datos.intencion ? t(`chat.title.${datos.intencion}`) : t('chat.title.consulta');
    const filas = [
        [t('chat.row.intent'), motivo],
        ...(datos.vehiculo ? [[t('chat.row.vehicle'), etiqueta(datos.vehiculo)]] : []),
        ...(datos.necesidad ? [[t(datos.intencion === 'taller' ? 'chat.row.service' : 'chat.row.need'), datos.necesidad]] : []),
        ...(datos.piezas?.length ? [[t('chat.row.parts'), datos.piezas.map((p) => p.num_parte).join(', ')]] : []),
        ...(datos.cp ? [[t('chat.row.zip'), datos.cp]] : []),
        ...(datos.pedido ? [[t('chat.row.order'), datos.pedido]] : []),
        ...(datos.nombre ? [[t('chat.row.name'), datos.nombre]] : []),
    ];
    // Como el de ztellarcar: el nombre va en el saludo y las piezas con su nombre y clave.
    const linea = (label, value) => t('chat.msg.line', { label, value });
    const mensaje = [
        datos.nombre ? t('chat.msg.helloName', { name: datos.nombre }) : t('chat.msg.hello'),
        linea(t('chat.row.intent'), motivo),
        ...(datos.vehiculo ? [linea(t('chat.row.vehicle'), etiqueta(datos.vehiculo))] : []),
        ...(datos.necesidad ? [linea(t(datos.intencion === 'taller' ? 'chat.row.service' : 'chat.row.need'), datos.necesidad)] : []),
        ...(datos.piezas?.length ? [linea(t('chat.row.interest'), datos.piezas.map((p) => `${p.descripcion} (${p.num_parte})`).join('; '))] : []),
        ...(datos.cp ? [linea(t('chat.row.zip'), datos.cp)] : []),
        ...(datos.pedido ? [linea(t('chat.row.order'), datos.pedido)] : []),
        '',
        t('chat.msg.footer'),
    ].join('\n');

    return (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="overflow-hidden rounded-2xl border border-[rgb(var(--color-text))]/20 bg-[rgb(var(--color-bg))]">
            <dl className="divide-y divide-[rgb(var(--color-text))]/10 text-[13px]">
                {filas.map(([k, v]) => (
                    <div key={k} className="flex gap-3 px-3.5 py-2.5">
                        <dt className="w-20 shrink-0 text-[rgb(var(--color-text))]/55">{k}</dt>
                        <dd className="min-w-0 flex-1 break-words">{v}</dd>
                    </div>
                ))}
            </dl>
            <div className="border-t border-[rgb(var(--color-text))]/10 p-3">
                <a
                    href={enlaceWhatsappTienda(mensaje)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex h-12 w-full items-center justify-center gap-2.5 rounded-full bg-emerald-500 text-sm font-bold text-white transition hover:bg-emerald-600"
                >
                    <FaWhatsapp className="size-5" aria-hidden="true" />
                    {t('chat.openWhatsapp')}
                </a>
                <p className="mt-2 text-center text-[11px] text-[rgb(var(--color-text))]/50">{t('chat.whatsappHint')}</p>
            </div>
        </motion.div>
    );
}
