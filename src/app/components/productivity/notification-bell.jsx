'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { CloseButton, Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { BellIcon } from '@heroicons/react/24/outline';
import { useTranslation } from '@/app/lib/text/text-provider';
import { obtenerIdToken } from '@/app/lib/cognito-manager';

// Sin ventanas emergentes ni sonido: solo el numero en la campana. Se revisa
// al cargar, cada 5 minutos con la pestana visible y al abrirla.
// Cada 2 minutos y al volver a la pestana: un pedido web no debe esperar.
const CADA_MS = 2 * 60_000;

const PUNTO = {
  alta: 'bg-rose-500',
  media: 'bg-amber-500',
  info: 'bg-sky-500',
};

const llamarAvisos = async (opciones = {}) => {
  const token = await obtenerIdToken();
  const respuesta = await fetch('/api/avisos', {
    ...opciones,
    cache: 'no-store',
    headers: { ...(opciones.headers || {}), Authorization: `Bearer ${token}` },
  });
  if (!respuesta.ok) throw new Error(`Error ${respuesta.status}`);
  return respuesta.json();
};

const textoNombres = ({ nombres = [], extra = 0 }) =>
  `${nombres.join(', ')}${extra > 0 ? ` +${extra}` : ''}`;

// Monta solo con el panel abierto: abrir la campana cuenta como ver los avisos.
function AlAbrir({ alAbrir }) {
  useEffect(() => {
    alAbrir();
  }, [alAbrir]);
  return null;
}

// `menu`: renglon del menu lateral del panel (navbar-panel.jsx), con el texto
// "Avisos" que se esconde con el menu contraido; el panel se abre a la derecha.
// Sin variante, el boton redondo de la barra de arriba.
export default function NotificationBell({ lang, variante = 'redondo' }) {
  const { t } = useTranslation();
  const [avisos, setAvisos] = useState([]);
  const [cargado, setCargado] = useState(false);
  const [fallo, setFallo] = useState(false);
  // Firmas que se marcaron como vistas en esta sesion: apagan el numero al
  // momento, sin esperar a la siguiente consulta.
  const [vistos, setVistos] = useState(() => new Set());
  const pidiendo = useRef(null);

  const cargar = useCallback(() => {
    pidiendo.current ??= llamarAvisos()
      .then((datos) => {
        setAvisos(datos.avisos || []);
        setFallo(false);
        return datos.avisos || [];
      })
      .catch((error) => {
        console.error('Error al leer avisos:', error);
        setFallo(true);
        return null;
      })
      .finally(() => {
        setCargado(true);
        pidiendo.current = null;
      });
    return pidiendo.current;
  }, []);

  useEffect(() => {
    cargar();
    const alGuardarCalendario = async () => {
      // Si habia una lectura anterior al guardado, esperar y pedir datos nuevos.
      if (pidiendo.current) await pidiendo.current;
      cargar();
    };
    window.addEventListener('refautomex:calendario-actualizado', alGuardarCalendario);
    const id = setInterval(() => {
      if (!document.hidden) cargar();
    }, CADA_MS);
    const alVolver = () => {
      if (!document.hidden) cargar();
    };
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', alVolver);
      window.removeEventListener('refautomex:calendario-actualizado', alGuardarCalendario);
    };
  }, [cargar]);

  const alAbrir = useCallback(async () => {
    const actuales = await cargar();
    const nuevos = (actuales || []).filter((a) => a.nuevo);
    if (!nuevos.length) return;
    setVistos((prev) => new Set([...prev, ...nuevos.map((a) => `${a.clave}:${a.firma}`)]));
    try {
      await llamarAvisos({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vistos: nuevos.map(({ clave, firma }) => ({ clave, firma })) }),
      });
    } catch (error) {
      console.error('Error al marcar avisos:', error);
    }
  }, [cargar]);

  const sinVer = avisos.filter((a) => a.nuevo && !vistos.has(`${a.clave}:${a.firma}`)).length;

  const textos = (aviso) => {
    const datos = { ...aviso.datos, nombres: textoNombres(aviso.datos || {}) };
    return {
      titulo: t(`panel.notices.${aviso.clave}.title`, datos),
      detalle: t(`panel.notices.${aviso.clave}.detail`, datos),
    };
  };

  const filaClase = 'flex w-full gap-3 px-4 py-3 text-left';

  return (
    <Popover className="relative">
      {variante === 'menu' ? (
        <PopoverButton
          title={t('panel.notices.title')}
          className="relative flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-[rgb(var(--color-text))]/70 outline-none transition-colors hover:bg-[rgb(var(--color-card))] hover:text-[rgb(var(--color-text))] focus-visible:ring-2 focus-visible:ring-[rgb(var(--color-text))]/60 contraido:justify-center contraido:px-0"
          aria-label={sinVer ? t('panel.notices.openWithCount', { n: sinVer }) : t('panel.notices.open')}
        >
          <span className="relative">
            <BellIcon className="size-5 shrink-0" aria-hidden="true" />
            {sinVer > 0 && (
              <span className="absolute -right-1.5 -top-1.5 hidden h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white contraido:flex">
                {sinVer > 9 ? '9+' : sinVer}
              </span>
            )}
          </span>
          <span className="flex-1 text-left contraido:sr-only">{t('panel.notices.title')}</span>
          {sinVer > 0 && (
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white contraido:hidden">
              {sinVer > 9 ? '9+' : sinVer}
            </span>
          )}
        </PopoverButton>
      ) : (
        <PopoverButton
          className="relative my-auto mr-3 rounded-full p-1.5 text-[rgb(var(--color-gray-base))] bg-[rgb(var(--color-card))] shadow shadow-[rgb(var(--color-galaxy))] outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--color-text))]/60"
          aria-label={sinVer ? t('panel.notices.openWithCount', { n: sinVer }) : t('panel.notices.open')}
        >
          <BellIcon className="h-6 w-6 2xl:h-8 2xl:w-8" aria-hidden="true" />
          {sinVer > 0 && (
            <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
              {sinVer > 9 ? '9+' : sinVer}
            </span>
          )}
        </PopoverButton>
      )}

      <PopoverPanel
        anchor={variante === 'menu' ? { to: 'right end', gap: 12, padding: 16 } : { to: 'bottom end', gap: 10, padding: 16 }}
        className="z-50 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-[rgb(var(--color-border))] bg-[rgb(var(--color-card))] text-[rgb(var(--color-text))] shadow-xl"
      >
        <AlAbrir alAbrir={alAbrir} />
        <div className="border-b border-[rgb(var(--color-border))] px-4 py-3">
          <p className="text-sm font-semibold">{t('panel.notices.title')}</p>
        </div>

        <ul className="max-h-[70vh] divide-y divide-[rgb(var(--color-border))] overflow-y-auto">
          {avisos.map((aviso) => {
            const { titulo, detalle } = textos(aviso);
            const contenido = (
              <>
                <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${PUNTO[aviso.nivel] || PUNTO.info}`} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                    {titulo}
                    {aviso.nuevo && (
                      <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-rose-700">
                        {t('panel.notices.new')}
                      </span>
                    )}
                  </span>
                  <span className="block text-xs opacity-75">{detalle}</span>
                </span>
              </>
            );
            return (
              <li key={aviso.clave}>
                {aviso.modulo ? (
                  <CloseButton
                    as={Link}
                    href={`/productivity?load=${aviso.modulo}&lang=${lang}`}
                    className={`${filaClase} transition hover:bg-[rgb(var(--color-bg))]`}
                  >
                    {contenido}
                  </CloseButton>
                ) : (
                  <div className={filaClase}>{contenido}</div>
                )}
              </li>
            );
          })}
        </ul>

        {avisos.length === 0 && (
          <p className="px-4 py-6 text-sm opacity-70">
            {!cargado ? t('panel.notices.loading') : fallo ? t('panel.notices.loadError') : t('panel.notices.empty')}
          </p>
        )}
      </PopoverPanel>
    </Popover>
  );
}
