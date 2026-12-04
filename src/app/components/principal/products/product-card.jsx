'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CgMoreO } from 'react-icons/cg';
import { FaCheck, FaPlus } from 'react-icons/fa6';
import { avisarAgregado, carritoUi } from '@/app/lib/carrito-ui';
import Countdown from '@/app/components/principal/promotions/countdown';
import OfferRibbon from '@/app/components/principal/promotions/offer-ribbon';
import { OFERTA } from '@/app/components/principal/promotions/oferta-estilos';
import { formatoPrecio } from '@/app/lib/ofertas-tienda';
import { PRODUCT_FALLBACK_IMAGE, resolveProductImage } from '@/app/lib/product-images';
import { useCart } from '@/app/lib/shopping-context';
import { useTranslation } from '@/app/lib/text/text-provider';

export const MIN_QTY = 1;
export const MAX_QTY = 20;

export const normalizeGrupo = (grupo) => (grupo || '').toLowerCase().trim();

// `emptyLabel` llega desde el componente porque este helper vive fuera del
// arbol de React y no puede leer los textos con el hook.
export const displayGrupo = (grupo, emptyLabel = '') => {
    const g = normalizeGrupo(grupo);
    if (!g) return emptyLabel;
    return g.charAt(0).toUpperCase() + g.slice(1);
};


// La entrada escalonada del catalogo (la orquesta la cuadricula de
// card-products con gridVariants).
export const cardVariants = {
    hidden: { opacity: 0, y: 30, scale: 0.9, rotate: -1 },
    show: (i) => ({
        opacity: 1,
        y: 0,
        scale: 1,
        rotate: 0,
        transition: {
            delay: i * 0.0005,
            duration: 0.05,
            ease: [0.25, 0.8, 0.5, 1],
            type: 'spring',
            stiffness: 500,
            damping: 8,
        },
    }),
};

/** En el celular las tarjetas van sin animacion (se sentia lento al deslizar). */
export const useEsMovil = () => {
    const [esMovil, setEsMovil] = useState(false);
    useEffect(() => {
        const detectar = () => setEsMovil(window.innerWidth < 640);
        detectar();
        window.addEventListener('resize', detectar);
        return () => window.removeEventListener('resize', detectar);
    }, []);
    return esMovil;
};

/**
 * La tarjeta de producto de la tienda: la de Productos, y la misma en el
 * inicio (promociones y Lo mas vendido) y en Promociones. Grupo, detalle (los
 * tres puntos), foto, precio y el boton de agregar de ztellarcar: cada toque
 * suma una pieza; la cantidad se ajusta en el carrito (CartDrawer). Si el
 * producto esta en una promocion vigente (conOferta), lleva la banda OFERTA,
 * el "-15 %", el precio de antes tachado, cuanto se ahorra y el conteo.
 *
 *   product        producto del catalogo (getProducts), ya con conOferta
 *   onOpenDetails  abre el detalle (ProductDetailsModal)
 *   desfase        del reloj del servidor, para el conteo (useOfertas)
 *   animado        animaciones de framer-motion (no en el celular)
 *   index          orden en la cuadricula, para la entrada escalonada
 */
export default function ProductCard({ product, onOpenDetails, desfase = 0, animado = true, index = 0, className = '' }) {
    const { t } = useTranslation();
    const { cart } = useCart();

    const enCarrito = cart.find((item) => item.num_parte === product.num_parte);
    const inCart = Boolean(enCarrito);
    const img = resolveProductImage(product.rutasParsed?.[0] ?? product.rutas?.[0]);
    const groupLabel = displayGrupo(product.grupo, t('products.noGroup'));

    const Card = animado ? motion.div : 'div';
    const ImageWrapper = animado ? motion.div : 'div';
    const ProductImage = animado ? motion.img : 'img';

    return (
        <Card
            {...(animado ? { custom: index, variants: cardVariants } : {})}
            className={`group relative flex flex-col justify-between rounded-3xl shadow-lg overflow-hidden transition-all duration-500 hover:shadow-[rgb(var(--color-med))]/30 hover:-translate-y-1 hover:scale-[1.02)] bg-[rgb(var(--color-card))] ${product.oferta ? `ring-2 ${OFERTA.contorno}` : ''} ${className}`}
        >
            {product.oferta && <OfferRibbon />}
            <ImageWrapper
                className="relative w-full aspect-square overflow-hidden"
                {...(animado ? { whileHover: { scale: 1.05 }, transition: { duration: 0.3 } } : {})}
            >
                {/* Con oferta, la esquina es de la banda: el grupo baja. */}
                <span className={`absolute ${product.oferta ? 'bottom-3' : 'top-3'} left-3 z-10 inline-flex items-center px-3 py-1 text-xs font-semibold rounded-full bg-[rgb(var(--color-gray))]/70 text-[rgb(var(--color-text))] shadow`}>
                    {groupLabel}
                </span>
                {product.oferta && (
                    <span className={`absolute bottom-3 right-3 z-10 rounded-full px-2.5 py-1 text-xs font-extrabold tabular-nums ${OFERTA.etiqueta}`}>
                        -{product.oferta.ahorro} %
                    </span>
                )}
                {onOpenDetails && (
                    <button
                        type="button"
                        onClick={() => onOpenDetails(product)}
                        className="absolute top-3 right-3 z-10 flex items-center justify-center h-9 w-9 rounded-full bg-[rgb(var(--color-bg))]/80 shadow text-[rgb(var(--color-text))] hover:scale-105 transition-all"
                        aria-label={t('products.details')}
                    >
                        <CgMoreO />
                    </button>
                )}
                <ProductImage
                    src={img}
                    alt={product.descripcion}
                    loading="lazy"
                    className="h-full w-full object-contain object-center bg-white"
                    // Una ruta que ya no existe en S3 dejaba el texto
                    // alternativo encima de la etiqueta de la tarjeta.
                    onError={(evento) => {
                        if (!evento.currentTarget.src.endsWith('no-img.png')) evento.currentTarget.src = PRODUCT_FALLBACK_IMAGE;
                    }}
                />
            </ImageWrapper>

            <div className="flex flex-col justify-between flex-1 p-4">
                <h4 className="text-lg font-semibold linear-text-title text-center line-clamp-2" title={product.descripcion}>
                    {product.descripcion}
                </h4>
                {/* El precio exacto que se cobra (el de Stripe), con la oferta si la hay. */}
                {product.oferta ? (
                    <div className="mt-2 flex flex-col items-center tabular-nums">
                        <span className="text-sm text-[rgb(var(--color-text))]/60 line-through">{formatoPrecio(product.precioRegular)}</span>
                        <span className={`text-lg sm:text-xl font-extrabold ${OFERTA.precio}`}>{formatoPrecio(product.precio)} MXN</span>
                        <span className="text-xs font-medium text-[rgb(var(--color-success))]">
                            {t('promotions.youSave', { amount: formatoPrecio(product.precioRegular - product.precio) })}
                        </span>
                        <Countdown fin={product.oferta.fin} desfase={desfase} variant="chica" className="mt-1 text-[rgb(var(--color-text))]/70" />
                    </div>
                ) : (
                    <div className="flex items-center justify-center mt-2">
                        <span className="mt-1 text-base sm:text-lg font-semibold tabular-nums text-[rgb(var(--color-success))]">
                            {formatoPrecio(product.precio)} MXN
                        </span>
                    </div>
                )}
                {/* Como ztellarcar: aqui solo se agrega (de una en una); la
                    cantidad se ajusta en el carrito. */}
                <div className="mt-6 flex items-center justify-between gap-2 border-t border-[rgb(var(--color-text))]/10 pt-4">
                    {inCart ? (
                        <button
                            type="button"
                            onClick={carritoUi.abrir}
                            className="truncate rounded-full bg-[rgb(var(--color-galaxy))]/20 px-3 py-1.5 text-xs font-semibold text-[rgb(var(--color-text))] hover:bg-[rgb(var(--color-galaxy))]/35"
                        >
                            {t('cart.inCart', { count: enCarrito.quantity || MIN_QTY })}
                        </button>
                    ) : (
                        <span className="truncate font-mono text-xs text-[rgb(var(--color-text))]/50">{product.num_parte}</span>
                    )}
                    <BotonAgregar product={product} />
                </div>
            </div>
        </Card>
    );
}

/**
 * El boton de agregar de ztellarcar: cada toque suma una pieza al carrito,
 * cambia a palomita un momento y la pieza vuela al icono del carrito.
 */
function BotonAgregar({ product }) {
    const { t } = useTranslation();
    const { addToCart } = useCart();
    const boton = useRef(null);
    const [listo, setListo] = useState(false);
    const reloj = useRef(0);
    useEffect(() => () => window.clearTimeout(reloj.current), []);

    return (
        <button
            ref={boton}
            type="button"
            onClick={() => {
                addToCart(product, 1);
                avisarAgregado(product, 1, boton.current);
                setListo(true);
                window.clearTimeout(reloj.current);
                reloj.current = window.setTimeout(() => setListo(false), 1400);
            }}
            aria-label={t('cart.addAria', { name: product.descripcion })}
            title={t('products.add')}
            className={`relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-full border transition-colors duration-300 ${listo
                ? 'border-[rgb(var(--color-galaxy))] bg-[rgb(var(--color-galaxy))] text-[rgb(var(--color-text))]'
                : 'border-[rgb(var(--color-text))] bg-[rgb(var(--color-text))] text-[rgb(var(--color-bg))] hover:bg-[rgb(var(--color-bg))] hover:text-[rgb(var(--color-text))]'}`}
        >
            <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                    key={listo ? 'ok' : 'mas'}
                    initial={{ y: 14, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: -14, opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                >
                    {listo ? <FaCheck className="size-4" /> : <FaPlus className="size-4" />}
                </motion.span>
            </AnimatePresence>
        </button>
    );
}
