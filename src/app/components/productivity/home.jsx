'use client';

/**
 * Inicio del panel: el resumen de ztellarcar con los datos de refautomex
 * (/api/resumen, lib/resumen-panel-db.js).
 *
 * Quien ve Estadistico ve ventas, embudo de la tienda y lo mas vendido; todos
 * ven el flujo de pedidos y las alertas de los modulos que tienen.
 */
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowDownRightIcon, ArrowRightIcon, ArrowUpRightIcon, ExclamationTriangleIcon, InformationCircleIcon,
} from '@heroicons/react/24/outline';
import { obtenerIdToken } from '@/app/lib/cognito-manager';
import { getStorageValue } from '@/app/lib/storage-values';
import { resolveProductImage } from '@/app/lib/product-images';
import { useTranslation } from '@/app/lib/text/text-provider';
import DailySalesChart, { SERIES } from './home/daily-sales-chart';

const pesos = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });
const numero = new Intl.NumberFormat('es-MX');
const moneda = (v) => pesos.format(Number(v) || 0);
const porcentaje = (v) => (v === null || v === undefined ? '—' : `${(v * 100).toFixed(1)}%`);

const FECHA_CORTA = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const FECHA_LARGA = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const alMediodia = (d) => new Date(`${d}T12:00:00Z`);
const mayuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const dia = (d, largo = false) => (largo ? mayuscula(FECHA_LARGA.format(alMediodia(d))) : FECHA_CORTA.format(alMediodia(d)));

const nombresDeAviso = ({ nombres = [], extra = 0 } = {}) =>
  `${nombres.join(', ')}${extra > 0 ? ` +${extra}` : ''}`;

/* ------------------------------------------------------------ piezas --- */

function Tarjeta({ titulo, accion, children, className = '' }) {
  return (
    <section className={`overflow-hidden rounded-2xl border border-[rgb(var(--color-border))] bg-[rgb(var(--color-bg))] ${className}`}>
      {titulo && (
        <div className="flex items-center justify-between gap-4 border-b border-[rgb(var(--color-border))] px-5 py-3.5">
          <h2 className="text-sm font-semibold text-[rgb(var(--color-text))]">{titulo}</h2>
          {accion}
        </div>
      )}
      {children}
    </section>
  );
}

function Variacion({ valor }) {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) {
    return <span className="text-xs text-[rgb(var(--color-text))]/45">—</span>;
  }
  if (Math.abs(valor) < 0.0005) return <span className="text-xs tabular-nums text-[rgb(var(--color-text))]/55">0.0%</span>;
  const sube = valor > 0;
  const Icono = sube ? ArrowUpRightIcon : ArrowDownRightIcon;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums ${sube ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
      <Icono className="size-3.5" aria-hidden="true" />
      {sube ? '+' : '−'}{(Math.abs(valor) * 100).toFixed(1)}%
    </span>
  );
}

const enlaceModulo = (modulo, lang) => `/productivity?load=${modulo}&lang=${lang}`;

function Esqueleto() {
  const bloque = 'animate-pulse rounded-2xl bg-[rgb(var(--color-bg))]';
  return (
    <div className="flex flex-col gap-4" aria-hidden="true">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className={`${bloque} h-32`} />)}
      </div>
      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <div className={`${bloque} h-80`} />
        <div className={`${bloque} h-80`} />
      </div>
    </div>
  );
}

/* ---------------------------------------------------------- secciones --- */

function Indicadores({ kpis }) {
  const { t } = useTranslation();
  const lista = [
    { clave: 'revenue', valor: moneda(kpis.monto.valor), variacion: kpis.monto.variacion },
    { clave: 'sales', valor: numero.format(kpis.ventas.valor), variacion: kpis.ventas.variacion },
    { clave: 'ticket', valor: moneda(kpis.ticket.valor), variacion: kpis.ticket.variacion },
    { clave: 'conversion', valor: porcentaje(kpis.conversion.valor), variacion: kpis.conversion.variacion },
  ];
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-[rgb(var(--color-border))] bg-[rgb(var(--color-border))] xl:grid-cols-4">
      {lista.map((k) => (
        <div key={k.clave} className="bg-[rgb(var(--color-bg))] p-5 sm:p-6">
          <p className="text-sm text-[rgb(var(--color-text))]/60">{t(`panel.home.kpi.${k.clave}`)}</p>
          <p className="mt-3 text-[clamp(1.5rem,2.4vw,2.1rem)] font-semibold leading-tight text-[rgb(var(--color-text))]">{k.valor}</p>
          <p className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-[rgb(var(--color-text))]/50">
            <Variacion valor={k.variacion} /> {t('panel.home.kpi.vsLastWeek')}
          </p>
        </div>
      ))}
    </div>
  );
}

function VentasDiarias({ ventas }) {
  const { t } = useTranslation();
  const [tabla, setTabla] = useState(false);
  const nombres = { mostrador: t('panel.home.channel.counter'), web: t('panel.home.channel.web') };
  const { margen } = ventas;
  return (
    <Tarjeta
      titulo={t('panel.home.daily.title')}
      accion={margen && (
        <span className="text-right text-xs text-[rgb(var(--color-text))]/55" title={t('panel.home.daily.marginHint')}>
          {t('panel.home.daily.margin', { pct: porcentaje(margen.valor) })}
          <span className="block text-[11px] text-[rgb(var(--color-text))]/40">
            {t('panel.home.daily.marginCoverage', { pct: porcentaje(margen.cobertura) })}
          </span>
        </span>
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4">
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
          {SERIES.map((s) => (
            <li key={s.clave} className="flex items-center gap-2">
              <span className="size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden="true" />
              <span className="text-[rgb(var(--color-text))]/60">{nombres[s.clave]}</span>
              <span className="font-semibold text-[rgb(var(--color-text))]">{moneda(ventas.canales[s.clave].monto)}</span>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => setTabla((v) => !v)}
          className="rounded-full border border-[rgb(var(--color-border))] px-3 py-1 text-xs text-[rgb(var(--color-text))]/70 hover:bg-[rgb(var(--color-card))]"
          aria-pressed={tabla}
        >
          {tabla ? t('panel.home.daily.showChart') : t('panel.home.daily.showTable')}
        </button>
      </div>
      <div className="p-4 pt-2">
        {tabla ? (
          <div className="max-h-60 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-[rgb(var(--color-bg))]">
                <tr className="border-b border-[rgb(var(--color-border))] text-left text-xs text-[rgb(var(--color-text))]/55">
                  <th className="py-2 pr-3 font-normal">{t('panel.home.daily.day')}</th>
                  <th className="py-2 pr-3 text-right font-normal">{nombres.mostrador}</th>
                  <th className="py-2 pr-3 text-right font-normal">{nombres.web}</th>
                  <th className="py-2 pr-3 text-right font-normal">{t('panel.home.daily.total')}</th>
                  <th className="py-2 text-right font-normal">{t('panel.home.daily.count')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgb(var(--color-border))] tabular-nums text-[rgb(var(--color-text))]">
                {[...ventas.diario].reverse().map((d) => (
                  <tr key={d.dia}>
                    <td className="py-1.5 pr-3">{dia(d.dia)}</td>
                    <td className="py-1.5 pr-3 text-right">{moneda(d.mostrador)}</td>
                    <td className="py-1.5 pr-3 text-right">{moneda(d.web)}</td>
                    <td className="py-1.5 pr-3 text-right font-semibold">{moneda(d.mostrador + d.web)}</td>
                    <td className="py-1.5 text-right">{d.ventasMostrador + d.ventasWeb}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <DailySalesChart
            datos={ventas.diario}
            nombres={nombres}
            moneda={moneda}
            dia={dia}
            textos={{
              aria: t('panel.home.daily.aria'),
              ventas: (n) => t(n === 1 ? 'panel.home.daily.oneSale' : 'panel.home.daily.sales', { n }),
            }}
          />
        )}
      </div>
    </Tarjeta>
  );
}

function Alertas({ alertas, lang }) {
  const { t } = useTranslation();
  return (
    <Tarjeta titulo={t('panel.home.alerts.title')} accion={<span className="text-xs tabular-nums text-[rgb(var(--color-text))]/45">{alertas.length}</span>}>
      {alertas.length === 0 ? (
        <p className="p-5 text-sm text-[rgb(var(--color-text))]/60">{t('panel.home.alerts.empty')}</p>
      ) : (
        <ul className="divide-y divide-[rgb(var(--color-border))]">
          {alertas.map((a) => {
            const datos = { ...a.datos, nombres: nombresDeAviso(a.datos) };
            const propia = a.clave === 'promoEnds';
            const titulo = t(propia ? 'panel.home.alerts.promoEnds' : `panel.notices.${a.clave}.title`, datos);
            const detalle = propia ? null : t(`panel.notices.${a.clave}.detail`, datos);
            const urgente = a.nivel === 'alta' || a.nivel === 'media';
            const Icono = urgente ? ExclamationTriangleIcon : InformationCircleIcon;
            const contenido = (
              <>
                <Icono
                  className={`mt-0.5 size-5 shrink-0 ${a.nivel === 'alta' ? 'text-rose-600 dark:text-rose-400' : urgente ? 'text-amber-600 dark:text-amber-400' : 'text-sky-700 dark:text-sky-400'}`}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-[rgb(var(--color-text))]">{titulo}</span>
                  {detalle && <span className="block text-xs text-[rgb(var(--color-text))]/55">{detalle}</span>}
                </span>
                {a.modulo && (
                  <ArrowRightIcon className="mt-0.5 size-4 shrink-0 text-[rgb(var(--color-text))]/30 transition group-hover:translate-x-0.5 group-hover:text-[rgb(var(--color-text))]" aria-hidden="true" />
                )}
              </>
            );
            return (
              <li key={`${a.clave}:${a.datos?.titulo || ''}`}>
                {a.modulo ? (
                  <Link href={enlaceModulo(a.modulo, lang)} className="group flex items-start gap-3 px-5 py-3.5 text-sm hover:bg-[rgb(var(--color-card))]">
                    {contenido}
                  </Link>
                ) : (
                  <div className="flex items-start gap-3 px-5 py-3.5 text-sm">{contenido}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Tarjeta>
  );
}

function FlujoPedidos({ flujo, lang }) {
  const { t } = useTranslation();
  if (!flujo.length) return null;
  return (
    <Tarjeta titulo={t('panel.home.flow.title')}>
      <ol className="grid grid-cols-2">
        {flujo.map((paso, i) => {
          const contenido = (
            <>
              <p className="text-[10px] tabular-nums text-[rgb(var(--color-text))]/45">{String(i + 1).padStart(2, '0')}</p>
              <p className="mt-2 text-3xl font-semibold text-[rgb(var(--color-text))]">{numero.format(paso.valor)}</p>
              <p className="mt-1 text-xs text-[rgb(var(--color-text))]/65">{t(`panel.home.flow.${paso.clave}`)}</p>
              {paso.vencidos > 0 && (
                <p className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-rose-700 dark:text-rose-400">
                  <ExclamationTriangleIcon className="size-3.5" aria-hidden="true" />
                  {t('panel.home.flow.overdue', { n: paso.vencidos })}
                </p>
              )}
            </>
          );
          return (
            <li key={paso.clave} className="border-[rgb(var(--color-border))] p-4 [&:nth-child(-n+2)]:border-b [&:nth-child(odd)]:border-r">
              {paso.modulo ? (
                <Link href={enlaceModulo(paso.modulo, lang)} className="block rounded-lg transition hover:opacity-70">{contenido}</Link>
              ) : contenido}
            </li>
          );
        })}
      </ol>
    </Tarjeta>
  );
}

function Embudo({ embudo }) {
  const { t } = useTranslation();
  const tope = embudo[0]?.valor || Math.max(1, ...embudo.map((e) => e.valor));
  const sinVisitas = embudo[0]?.valor === 0;
  return (
    <Tarjeta titulo={t('panel.home.funnel.title')}>
      <ul className="flex flex-col gap-3 p-5">
        {embudo.map((paso, i) => {
          const previo = i > 0 ? embudo[i - 1].valor : null;
          return (
            <li key={paso.clave}>
              <div className="flex justify-between gap-3 text-xs">
                <span className="text-[rgb(var(--color-text))]/65">{t(`panel.home.funnel.${paso.clave}`)}</span>
                <span className="tabular-nums">
                  <span className="font-semibold text-[rgb(var(--color-text))]">{numero.format(paso.valor)}</span>
                  {i > 0 && (
                    <span className="ml-2 text-[rgb(var(--color-text))]/45" title={t('panel.home.funnel.ofPrevious')}>
                      {previo > 0 ? porcentaje(paso.valor / previo) : '—'}
                    </span>
                  )}
                </span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[rgb(var(--color-card))]">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${paso.valor > 0 ? Math.max(1.5, Math.min(100, (paso.valor / tope) * 100)) : 0}%`, background: 'var(--viz-2)' }}
                />
              </div>
            </li>
          );
        })}
      </ul>
      <p className="px-5 pb-5 text-xs text-[rgb(var(--color-text))]/50">
        {sinVisitas ? t('panel.home.funnel.noVisits') : t('panel.home.funnel.note')}
      </p>
    </Tarjeta>
  );
}

function Canales({ ventas, promociones, lang, verPromociones }) {
  const { t } = useTranslation();
  const { canales, cotizaciones } = ventas;
  const total = canales.mostrador.monto + canales.web.monto;
  const partes = SERIES.map((s) => ({ ...s, ...canales[s.clave] })).filter((p) => p.monto > 0);
  return (
    <Tarjeta titulo={t('panel.home.channel.title')}>
      <div className="p-5">
        <div
          className="flex h-2 gap-0.5"
          role="img"
          aria-label={SERIES.map((s) => `${t(`panel.home.channel.${s.clave === 'web' ? 'web' : 'counter'}`)}: ${moneda(canales[s.clave].monto)}`).join(', ')}
        >
          {total > 0 ? partes.map((p) => (
            <div key={p.clave} className="h-full rounded-full" style={{ width: `${(p.monto / total) * 100}%`, background: p.color }} />
          )) : <div className="h-full w-full rounded-full bg-[rgb(var(--color-card))]" />}
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-4">
          {SERIES.map((s) => (
            <div key={s.clave}>
              <dt className="flex items-center gap-2 text-xs text-[rgb(var(--color-text))]/60">
                <span className="size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden="true" />
                {t(`panel.home.channel.${s.clave === 'web' ? 'web' : 'counter'}`)}
              </dt>
              <dd className="mt-1 text-xl font-semibold text-[rgb(var(--color-text))]">{moneda(canales[s.clave].monto)}</dd>
              <dd className="text-xs text-[rgb(var(--color-text))]/50">
                {t(canales[s.clave].ventas === 1 ? 'panel.home.daily.oneSale' : 'panel.home.daily.sales', { n: numero.format(canales[s.clave].ventas) })}
                {total > 0 && ` · ${porcentaje(canales[s.clave].monto / total)}`}
              </dd>
            </div>
          ))}
        </dl>
        {cotizaciones && (
          <div className="mt-5 border-t border-[rgb(var(--color-border))] pt-4">
            <p className="text-xs text-[rgb(var(--color-text))]/60">{t('panel.home.channel.quotes')}</p>
            <p className="mt-1 text-sm text-[rgb(var(--color-text))]">
              {t('panel.home.channel.quotesLine', {
                creadas: numero.format(cotizaciones.creadas),
                vendidas: numero.format(cotizaciones.vendidas),
                pct: cotizaciones.creadas ? porcentaje(cotizaciones.vendidas / cotizaciones.creadas) : '—',
              })}
            </p>
            {cotizaciones.montoVendido > 0 && (
              <p className="text-xs text-[rgb(var(--color-text))]/50">{t('panel.home.channel.quotesSold', { monto: moneda(cotizaciones.montoVendido) })}</p>
            )}
          </div>
        )}
        {verPromociones && promociones !== null && (
          <Link href={enlaceModulo('promotions', lang)} className="mt-4 block text-xs text-[rgb(var(--color-text))]/55 underline-offset-4 hover:underline">
            {t(promociones === 1 ? 'panel.home.channel.promotionsOne' : 'panel.home.channel.promotions', { n: promociones })}
          </Link>
        )}
      </div>
    </Tarjeta>
  );
}

function MasVendidos({ productos, genericos, lang, verEstadistico }) {
  const { t } = useTranslation();
  return (
    <Tarjeta
      titulo={t('panel.home.top.title')}
      accion={verEstadistico && (
        <Link href={enlaceModulo('statistics', lang)} className="text-xs text-[rgb(var(--color-text))]/60 underline-offset-4 hover:underline">
          {t('panel.home.top.more')}
        </Link>
      )}
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[36rem] text-sm">
          <thead>
            <tr className="border-b border-[rgb(var(--color-border))] text-left text-xs text-[rgb(var(--color-text))]/55">
              <th className="px-5 py-2.5 font-normal">{t('panel.home.top.product')}</th>
              <th className="px-5 py-2.5 text-right font-normal">{t('panel.home.top.units')}</th>
              <th className="px-5 py-2.5 text-right font-normal">{t('panel.home.top.revenue')}</th>
              <th className="px-5 py-2.5 text-right font-normal" title={t('panel.home.top.markupHint')}>{t('panel.home.top.markup')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[rgb(var(--color-border))] text-[rgb(var(--color-text))]">
            {productos.length === 0 && (
              <tr>
                <td colSpan={4} className="px-5 py-6 text-sm text-[rgb(var(--color-text))]/55">{t('panel.home.top.empty')}</td>
              </tr>
            )}
            {productos.map((p) => (
              <tr key={p.num_parte}>
                <td className="px-5 py-3">
                  <span className="flex items-center gap-3">
                    <img
                      src={resolveProductImage(p.ruta)}
                      alt=""
                      className="size-10 shrink-0 rounded-lg border border-[rgb(var(--color-border))] bg-white object-contain"
                      loading="lazy"
                    />
                    <span className="min-w-0">
                      <span className="line-clamp-2">{p.descripcion}</span>
                      <span className="block text-xs text-[rgb(var(--color-text))]/50">{p.num_parte}</span>
                    </span>
                  </span>
                </td>
                <td className="px-5 py-3 text-right tabular-nums">{numero.format(p.piezas)}</td>
                <td className="px-5 py-3 text-right tabular-nums">{moneda(p.monto)}</td>
                <td className="px-5 py-3 text-right tabular-nums text-[rgb(var(--color-text))]/70">{porcentaje(p.utilidad)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {genericos !== null && genericos > 0 && (
        <p className="border-t border-[rgb(var(--color-border))] px-5 py-3 text-xs text-[rgb(var(--color-text))]/50">
          {t('panel.home.top.generics', { pct: porcentaje(genericos) })}
        </p>
      )}
    </Tarjeta>
  );
}

/* -------------------------------------------------------------- inicio --- */

export default function Home() {
  const { t } = useTranslation();
  const searchParams = useSearchParams();
  const lang = searchParams.get('lang') || 'es';
  // Solo en desarrollo: arma el tablero como si fuera ese dia (la API lo ignora en produccion).
  const fecha = searchParams.get('fecha');

  const sesion = getStorageValue('CognitoUserSession');
  const usuario = getStorageValue(`user_${sesion?.idToken?.payload?.['cognito:username']}`);

  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(true);
  const [sucursal, setSucursal] = useState('');

  const cargar = useCallback(async (elegida) => {
    setCargando(true);
    setError('');
    try {
      const token = await obtenerIdToken();
      const params = new URLSearchParams();
      if (elegida) params.set('sucursal', elegida);
      if (fecha) params.set('fecha', fecha);
      const respuesta = await fetch(`/api/resumen?${params}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      });
      const cuerpo = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) throw new Error(cuerpo.error || `Error ${respuesta.status}`);
      setDatos(cuerpo);
    } catch (e) {
      console.error('Error al leer el resumen:', e);
      setError(t('panel.home.loadError'));
    } finally {
      setCargando(false);
    }
  }, [fecha, t]);

  useEffect(() => {
    cargar(sucursal);
  }, [cargar, sucursal]);

  const ventas = datos?.ventas;
  const verModulo = (modulo) => Boolean(datos?.flujo?.some((p) => p.modulo === modulo));

  return (
    <div className="min-h-screen bg-[rgb(var(--color-card))] pt-16 lg:pt-0">
      <header className="flex flex-col gap-5 border-b border-[rgb(var(--color-border))] bg-[rgb(var(--color-bg))] px-5 pb-7 pt-8 sm:px-8 lg:flex-row lg:items-end lg:justify-between lg:px-10">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[rgb(var(--color-text))]/50">
            {datos?.hoy ? dia(datos.hoy, true) : t('panel.nav.start')}
          </p>
          <h1 className="mt-3 text-[clamp(1.8rem,3vw,2.5rem)] font-semibold leading-tight text-[rgb(var(--color-text))]">
            {usuario?.nombre ? t('panel.home.hello', { nombre: usuario.nombre.split(' ')[0] }) : t('panel.home.title')}
          </h1>
          <p className="mt-2 max-w-2xl text-[rgb(var(--color-text))]/60">
            {datos && !ventas ? t('panel.home.welcomeLine') : t('panel.home.description')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {datos?.sucursales?.length > 0 && (
            <label className="flex items-center gap-2 text-sm text-[rgb(var(--color-text))]/70">
              <span className="sr-only">{t('panel.home.branch')}</span>
              <select
                value={sucursal}
                onChange={(e) => setSucursal(e.target.value)}
                className="rounded-full border border-[rgb(var(--color-border))] bg-[rgb(var(--color-bg))] px-4 py-2 text-sm text-[rgb(var(--color-text))]"
              >
                <option value="">{t('panel.home.allBranches')}</option>
                {datos.sucursales.map((s) => (
                  <option key={s.id} value={s.id}>{s.nombre}</option>
                ))}
              </select>
            </label>
          )}
          {verModulo('site') && (
            <Link
              href={enlaceModulo('site', lang)}
              className="rounded-full border border-[rgb(var(--color-border))] px-4 py-2 text-sm font-medium text-[rgb(var(--color-text))] hover:bg-[rgb(var(--color-card))]"
            >
              {t('panel.home.seeOrders')}
            </Link>
          )}
          {verModulo('quotes') && (
            <Link
              href={enlaceModulo('quotes', lang)}
              className="rounded-full bg-[rgb(var(--color-refautomex))] px-4 py-2 text-sm font-semibold text-neutral-900 hover:brightness-95"
            >
              {t('panel.home.newQuote')}
            </Link>
          )}
        </div>
      </header>

      <div className="px-5 py-8 sm:px-8 lg:px-10">
        {!datos && cargando && <Esqueleto />}
        {error && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50 px-5 py-4 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            {error}
            <button type="button" onClick={() => cargar(sucursal)} className="rounded-full border border-current px-3 py-1 text-xs font-semibold">
              {t('panel.home.retry')}
            </button>
          </div>
        )}

        {datos && (
          // Al cambiar de sucursal se queda lo anterior, atenuado, hasta que llega lo nuevo.
          <div className={`flex flex-col gap-4 transition-opacity ${cargando ? 'opacity-60' : ''}`} aria-busy={cargando}>
            {ventas && <Indicadores kpis={ventas.kpis} />}

            <div className={`grid gap-4 ${ventas ? 'xl:grid-cols-[1.6fr_1fr]' : 'lg:grid-cols-2'}`}>
              {ventas ? <VentasDiarias ventas={ventas} /> : <FlujoPedidos flujo={datos.flujo} lang={lang} />}
              <Alertas alertas={datos.alertas} lang={lang} />
            </div>

            {ventas && (
              <div className={`grid gap-4 ${ventas.embudo ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
                <FlujoPedidos flujo={datos.flujo} lang={lang} />
                {ventas.embudo && <Embudo embudo={ventas.embudo} />}
                <Canales ventas={ventas} promociones={datos.promociones} lang={lang} verPromociones={datos.promociones !== null} />
              </div>
            )}

            {ventas && (
              <MasVendidos productos={ventas.masVendidos} genericos={ventas.genericos} lang={lang} verEstadistico />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
