'use client';

/**
 * Ventas diarias de 30 dias, una columna por dia apilada por canal: mostrador
 * abajo y tienda en linea arriba. Una sola escala (pesos); las ventas de cada
 * dia van en el tooltip y en la tabla, no en un segundo eje.
 *
 * Colores --viz-1 y --viz-2 de globals.css (validados en claro y oscuro). El
 * naranja queda debajo de 3:1 en claro, por eso siempre hay leyenda con
 * totales y vista de tabla.
 */
import { useEffect, useRef, useState } from 'react';

const ALTO = 240;
const M = { t: 12, r: 8, b: 28, l: 48 };
const HUECO = 2;
const RADIO = 4;

export const SERIES = [
  { clave: 'mostrador', ventas: 'ventasMostrador', color: 'var(--viz-1)' },
  { clave: 'web', ventas: 'ventasWeb', color: 'var(--viz-2)' },
];

// 1, 2, 2.5 o 5 por una potencia de diez: escalones redondos para el eje.
const escalon = (crudo) => {
  const p = 10 ** Math.floor(Math.log10(crudo));
  const n = crudo / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
};

const entero = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 });
const corto = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 });

// Columna con la punta redondeada y la base cuadrada.
const columna = (x, abajo, arriba, ancho, redondo) => {
  const alto = abajo - arriba;
  const r = redondo ? Math.min(RADIO, alto, ancho / 2) : 0;
  return `M${x},${abajo} V${arriba + r} Q${x},${arriba} ${x + r},${arriba} H${x + ancho - r} Q${x + ancho},${arriba} ${x + ancho},${arriba + r} V${abajo} Z`;
};

export default function DailySalesChart({ datos, nombres, moneda, dia, textos }) {
  const caja = useRef(null);
  const [ancho, setAncho] = useState(0);
  const [activo, setActivo] = useState(null);

  useEffect(() => {
    const el = caja.current;
    if (!el) return undefined;
    const medir = () => setAncho(el.clientWidth);
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    return () => observador.disconnect();
  }, []);

  const n = datos.length;
  const total = (d) => SERIES.reduce((s, serie) => s + d[serie.clave], 0);
  const tope = escalon(Math.max(1000, ...datos.map((d) => total(d) * 1.1)) / 4) * 4;
  const marcas = [0, 0.25, 0.5, 0.75, 1].map((f) => f * tope);
  // Una sola forma por eje: completo si no llega a 10,000, compacto si llega.
  const compacto = tope >= 10_000;
  const marca = (v) => (compacto && v ? `${corto.format(v / 1000)}K` : entero.format(v));

  const iw = Math.max(0, ancho - M.l - M.r);
  const ih = ALTO - M.t - M.b;
  const ranura = n ? iw / n : 0;
  const barra = Math.min(24, Math.max(3, ranura - 4));
  const xDe = (i) => M.l + i * ranura + (ranura - barra) / 2;
  const yDe = (v) => M.t + ih - (v / tope) * ih;
  const base = M.t + ih;

  const mover = (paso) => setActivo((i) => Math.max(0, Math.min(n - 1, (i ?? n - 1) + paso)));
  const alTeclado = (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); mover(-1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); mover(1); }
    if (e.key === 'Home') { e.preventDefault(); setActivo(0); }
    if (e.key === 'End') { e.preventDefault(); setActivo(n - 1); }
    if (e.key === 'Escape') setActivo(null);
  };

  const elegido = activo !== null ? datos[activo] : null;
  const xTooltip = activo !== null ? xDe(activo) + barra / 2 : 0;
  const aLaIzquierda = xTooltip > ancho * 0.6;

  return (
    <div ref={caja} className="relative" style={{ height: ALTO }}>
      {ancho > 0 && (
        <svg
          width={ancho}
          height={ALTO}
          role="img"
          aria-label={textos.aria}
          tabIndex={0}
          onKeyDown={alTeclado}
          onFocus={() => setActivo((i) => i ?? n - 1)}
          onBlur={() => setActivo(null)}
          onPointerLeave={() => setActivo(null)}
          className="block rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--color-text))]/40"
        >
          {marcas.map((v) => (
            <g key={v}>
              <line
                x1={M.l} x2={ancho - M.r} y1={yDe(v)} y2={yDe(v)}
                stroke={v === 0 ? 'var(--viz-axis)' : 'var(--viz-grid)'} strokeWidth="1" shapeRendering="crispEdges"
              />
              <text x={M.l - 8} y={yDe(v) + 4} textAnchor="end" className="fill-[rgb(var(--color-text))]/55 text-[11px] tabular-nums">
                {marca(v)}
              </text>
            </g>
          ))}

          {datos.map((d, i) => {
            const x = xDe(i);
            const tenue = activo !== null && activo !== i;
            // De abajo hacia arriba; la punta redonda va en el ultimo con monto.
            const conMonto = SERIES.filter((s) => d[s.clave] > 0);
            let acumulado = 0;
            let abajo = base;
            return (
              <g key={d.dia} opacity={tenue ? 0.45 : 1} className="transition-opacity duration-150">
                {conMonto.map((s, k) => {
                  acumulado += d[s.clave];
                  const arriba = yDe(acumulado);
                  const desde = k === 0 ? base : abajo - HUECO;
                  abajo = arriba;
                  if (desde - arriba < 0.5) return null;
                  return <path key={s.clave} d={columna(x, desde, arriba, barra, k === conMonto.length - 1)} fill={s.color} />;
                })}
              </g>
            );
          })}

          {/* Una fecha por semana, terminando en hoy; la ultima se alinea a la derecha para no salirse. */}
          {datos.map((d, i) => ((n - 1 - i) % 7 === 0 ? (
            <text
              key={d.dia}
              x={i === n - 1 ? xDe(i) + barra : xDe(i) + barra / 2}
              y={ALTO - 8}
              textAnchor={i === n - 1 ? 'end' : 'middle'}
              className="fill-[rgb(var(--color-text))]/55 text-[11px]"
            >
              {dia(d.dia)}
            </text>
          ) : null))}

          {/* Toda la ranura del dia responde, no solo la columna. */}
          {datos.map((d, i) => (
            <rect
              key={d.dia}
              x={M.l + i * ranura} y={M.t} width={ranura} height={ih}
              fill="transparent"
              onPointerEnter={() => setActivo(i)}
              onPointerDown={() => setActivo(i)}
            />
          ))}
        </svg>
      )}

      {elegido && (
        <div
          role="status"
          className="pointer-events-none absolute top-1 z-10 min-w-44 rounded-xl border border-[rgb(var(--color-border))] bg-[rgb(var(--color-bg))] px-3 py-2.5 text-xs shadow-lg"
          style={aLaIzquierda ? { right: ancho - xTooltip + 12 } : { left: xTooltip + 12 }}
        >
          <p className="text-[rgb(var(--color-text))]/55">{dia(elegido.dia, true)}</p>
          <p className="mt-0.5 text-base font-semibold text-[rgb(var(--color-text))]">{moneda(total(elegido))}</p>
          <ul className="mt-1.5 flex flex-col gap-1">
            {SERIES.map((s) => (
              <li key={s.clave} className="flex items-center gap-2">
                <span className="h-0.5 w-3 rounded-full" style={{ background: s.color }} aria-hidden="true" />
                <span className="font-semibold text-[rgb(var(--color-text))]">{moneda(elegido[s.clave])}</span>
                <span className="text-[rgb(var(--color-text))]/55">{nombres[s.clave]} · {textos.ventas(elegido[s.ventas])}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
