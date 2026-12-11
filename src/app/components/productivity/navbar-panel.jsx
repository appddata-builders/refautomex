'use client';

/**
 * Menu del panel, como el de ztellarcar.
 *
 *   - Pantalla grande: columna fija a la izquierda que se contrae a iconos
 *     ("Contraer menu"). La preferencia queda en este navegador y se aplica
 *     como data-nav="collapsed" en <html>; globals.css recorre el contenido
 *     (--menu-panel) y la variante `contraido:` esconde los textos.
 *   - Celular: barra arriba con la campana y la cuenta; el menu se abre en un
 *     panel lateral, siempre completo.
 *
 * Que ve cada perfil se configura en Permisos > Permisos de perfil; `modulo`
 * es la clave de permisos-menu.js.
 */
import { useCallback, useContext, useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import {
  ArchiveBoxIcon, ArrowRightStartOnRectangleIcon, ArrowTopRightOnSquareIcon, ArrowUturnLeftIcon,
  ArrowsRightLeftIcon, Bars3Icon, BuildingStorefrontIcon, CalendarDaysIcon, ChartBarIcon,
  ChevronDoubleLeftIcon, ChevronDoubleRightIcon, ClipboardDocumentCheckIcon, ClockIcon, Cog6ToothIcon,
  DocumentCurrencyDollarIcon, DocumentPlusIcon, DocumentTextIcon, ExclamationCircleIcon, GlobeAltIcon,
  ShieldCheckIcon, Squares2X2Icon, TagIcon, TicketIcon, TruckIcon, XMarkIcon,
} from '@heroicons/react/24/outline';
import { StarIcon } from '@heroicons/react/24/solid';
import { AuthContext } from '@/app/lib/auth-tracker';
import { getStorageValue } from '@/app/lib/storage-values';
import { useTranslation } from '@/app/lib/text/text-provider';
import { perfilDeCategoria, puedeVer } from '@/app/lib/permisos-menu';
import { usePermisosMenu } from '@/app/lib/use-permisos-menu';
import RefautomexLogo from '@/app/components/refautomex-logo';
import NotificationBell from './notification-bell';
import ShiftModeButton from '../principal/shiftmode-button';

// Grupos del menu; `texto` y `pista` son keys de panel.nav.* y panel.nav.hint.*.
const MENU = [
  {
    grupo: null,
    items: [{ modulo: 'home', texto: 'start', icono: Squares2X2Icon }],
  },
  {
    grupo: 'sales',
    items: [
      { modulo: 'tickets', icono: TicketIcon },
      { modulo: 'quotes', icono: DocumentTextIcon },
      { modulo: 'devolution', icono: ArrowUturnLeftIcon },
      { modulo: 'history', icono: ClockIcon },
    ],
  },
  {
    grupo: 'orders',
    items: [
      { modulo: 'site', icono: BuildingStorefrontIcon },
      { modulo: 'delivery', icono: GlobeAltIcon },
    ],
  },
  {
    grupo: 'stock',
    items: [
      { modulo: 'inventories', icono: ClipboardDocumentCheckIcon },
      { modulo: 'warehouse', icono: ArchiveBoxIcon },
      { modulo: 'assignment', icono: ArrowsRightLeftIcon },
      { modulo: 'statistics', icono: ChartBarIcon },
    ],
  },
  {
    grupo: 'purchases',
    items: [
      { modulo: 'missing', icono: ExclamationCircleIcon },
      { modulo: 'capture', icono: DocumentPlusIcon },
      { modulo: 'providers', icono: TruckIcon },
    ],
  },
  {
    grupo: 'services',
    items: [
      { modulo: 'calendar', icono: CalendarDaysIcon },
      { modulo: 'invoice', icono: DocumentCurrencyDollarIcon },
      { modulo: 'promotions', icono: TagIcon },
    ],
  },
  {
    grupo: 'account',
    items: [
      { modulo: 'user-settings', texto: 'settings', icono: Cog6ToothIcon },
      { modulo: 'personal', icono: ShieldCheckIcon },
    ],
  },
];

/* ----------------------------------------------------- menu contraido --- */

const LLAVE = 'rfx-panel-menu';
const EVENTO = 'rfx-panel-menu';
const estaContraido = () => document.documentElement.dataset.nav === 'collapsed';
const suscribir = (fn) => {
  window.addEventListener(EVENTO, fn);
  return () => window.removeEventListener(EVENTO, fn);
};

let finAnimacion = null;

const contraer = (si) => {
  const raiz = document.documentElement;
  // globals.css anima el recorrido del contenido solo mientras dura el cambio.
  raiz.dataset.navCambiando = '';
  clearTimeout(finAnimacion);
  finAnimacion = setTimeout(() => delete raiz.dataset.navCambiando, 350);
  if (si) raiz.dataset.nav = 'collapsed';
  else delete raiz.dataset.nav;
  try {
    localStorage.setItem(LLAVE, si ? 'collapsed' : 'expanded');
  } catch {
    // Sin almacenamiento no se recuerda.
  }
  window.dispatchEvent(new Event(EVENTO));
};

// El menu solo existe con sesion (Navbar lo monta despues de revisarla), asi
// que la preferencia se aplica antes de pintarlo y no brinca.
function usePreferenciaMenu() {
  useLayoutEffect(() => {
    try {
      if (localStorage.getItem(LLAVE) === 'collapsed') document.documentElement.dataset.nav = 'collapsed';
    } catch {
      // Sin almacenamiento queda abierto.
    }
    window.dispatchEvent(new Event(EVENTO));
    return () => {
      delete document.documentElement.dataset.nav;
    };
  }, []);
}

const ESCRITORIO = '(min-width: 1024px)';

// La campana pregunta al servidor cada 2 minutos: se monta una sola, la de la
// columna o la de la barra del celular.
function useEsEscritorio() {
  return useSyncExternalStore(
    (fn) => {
      const consulta = window.matchMedia(ESCRITORIO);
      consulta.addEventListener('change', fn);
      return () => consulta.removeEventListener('change', fn);
    },
    () => window.matchMedia(ESCRITORIO).matches,
    () => true
  );
}

/* ----------------------------------------------------------- piezas --- */

const renglon = 'group relative flex items-center gap-3 rounded-lg px-3 py-2 transition-colors contraido:justify-center contraido:px-0';
const renglonInactivo = 'text-[rgb(var(--color-text))]/70 hover:bg-[rgb(var(--color-card))] hover:text-[rgb(var(--color-text))]';

function BotonContraer() {
  const { t } = useTranslation();
  const contraido = useSyncExternalStore(suscribir, estaContraido, () => false);
  const Icono = contraido ? ChevronDoubleRightIcon : ChevronDoubleLeftIcon;
  const texto = contraido ? t('panel.nav.expand') : t('panel.nav.collapse');
  return (
    <button
      type="button"
      onClick={() => contraer(!contraido)}
      aria-label={texto}
      title={texto}
      className="flex w-full items-center gap-3 rounded-lg bg-[rgb(var(--color-refautomex))] px-3 py-2.5 text-sm font-semibold text-neutral-900 shadow-sm transition hover:brightness-95 contraido:justify-center contraido:px-0"
    >
      <Icono className="size-5 shrink-0" aria-hidden="true" />
      <span className="contraido:sr-only">{t('panel.nav.collapse')}</span>
    </button>
  );
}

function Menu({ grupos, actual, lang, alElegir }) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('panel.nav.aria')} className="flex flex-col gap-5">
      {grupos.map((g, i) => (
        <div key={g.grupo || 'inicio'}>
          {g.grupo && (
            <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-wider text-[rgb(var(--color-text))]/45 contraido:sr-only">
              {t(`panel.nav.${g.grupo}`)}
            </p>
          )}
          {i > 0 && <span aria-hidden="true" className="mx-auto mb-3 hidden h-px w-6 bg-[rgb(var(--color-border))] contraido:block" />}
          <ul className="flex flex-col gap-0.5">
            {g.items.map(({ modulo, texto, icono: Icono }) => {
              const activo = actual === modulo;
              const nombre = t(`panel.nav.${texto || modulo}`);
              return (
                <li key={modulo}>
                  <Link
                    href={`/productivity?load=${modulo}&lang=${lang}`}
                    onClick={alElegir}
                    title={nombre}
                    aria-current={activo ? 'page' : undefined}
                    className={`${renglon} ${activo
                      ? 'bg-[rgb(var(--color-refautomex))]/15 text-[rgb(var(--color-text))] before:absolute before:inset-y-2 before:-left-3 before:w-1 before:rounded-r-full before:bg-[rgb(var(--color-refautomex))]'
                      : renglonInactivo}`}
                  >
                    <Icono
                      className={`size-5 shrink-0 ${activo ? 'text-[rgb(var(--color-text))]' : 'text-[rgb(var(--color-text))]/45 group-hover:text-[rgb(var(--color-text))]'}`}
                      aria-hidden="true"
                    />
                    <span className="flex min-w-0 flex-col contraido:sr-only">
                      <span className={`text-sm ${activo ? 'font-semibold' : ''}`}>{nombre}</span>
                      <span className="truncate text-[11px] text-[rgb(var(--color-text))]/45">{t(`panel.nav.hint.${modulo}`)}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

const iniciales = (nombre) =>
  String(nombre || '').trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('') || '·';

function Avatar({ foto, nombre, className = 'size-9' }) {
  return (
    <span className={`${className} grid shrink-0 place-items-center overflow-hidden rounded-full bg-[rgb(var(--color-refautomex))]/25 text-xs font-semibold text-[rgb(var(--color-text))] ring-1 ring-[rgb(var(--color-refautomex))]/50`}>
      {foto ? <img src={foto} alt="" className="size-full object-cover" /> : iniciales(nombre)}
    </span>
  );
}

function Pie({ usuario, foto, lang, alSalir, conCampana, alElegir }) {
  const { t } = useTranslation();
  const perfil = perfilDeCategoria(usuario?.categoria);

  return (
    <div className="flex flex-col gap-1">
      <a
        href={`/?lang=${lang}`}
        target="_blank"
        rel="noreferrer"
        title={t('panel.nav.store')}
        className={`${renglon} ${renglonInactivo} text-sm`}
      >
        <BuildingStorefrontIcon className="size-5 shrink-0 text-[rgb(var(--color-text))]/45" aria-hidden="true" />
        <span className="flex items-center gap-1.5 contraido:sr-only">
          {t('panel.nav.store')} <ArrowTopRightOnSquareIcon className="size-3.5 opacity-60" aria-hidden="true" />
        </span>
      </a>
      {conCampana && <NotificationBell lang={lang} variante="menu" />}
      <Link
        href={`/productivity?load=user-settings&lang=${lang}`}
        onClick={alElegir}
        title={t('panel.nav.settings')}
        className="mt-1 flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-[rgb(var(--color-card))] contraido:flex-col contraido:gap-1 contraido:px-0"
      >
        <Avatar foto={foto} nombre={usuario?.nombre} />
        <span className="min-w-0 flex-1 contraido:hidden">
          <span className="block truncate text-sm font-medium text-[rgb(var(--color-text))]">{usuario?.nombre}</span>
          <span className="block truncate text-[11px] text-[rgb(var(--color-text))]/50">{t(`panel.nav.profile.${perfil}`)}</span>
        </span>
      </Link>
      <div className="border-t border-[rgb(var(--color-border))] pt-2">
        <button
          type="button"
          onClick={alSalir}
          title={t('panel.nav.logout')}
          className={`${renglon} w-full text-sm font-medium text-[rgb(var(--color-error))] hover:bg-[rgb(var(--color-error-base))]/25`}
        >
          <ArrowRightStartOnRectangleIcon className="size-5 shrink-0" aria-hidden="true" />
          <span className="contraido:sr-only">{t('panel.nav.logout')}</span>
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- menu --- */

export default function NavbarPanel() {
  const { t } = useTranslation();
  const [abierto, setAbierto] = useState(false);
  const [foto, setFoto] = useState('');
  const multimediaSrc = process.env.NEXT_PUBLIC_S3;
  const cognitoUserSession = getStorageValue('CognitoUserSession');
  const username = cognitoUserSession?.idToken.payload['cognito:username'];
  const userData = getStorageValue(`user_${username}`);
  const id = userData?.idusuario;

  const router = useRouter();
  const { cerrarSesion } = useContext(AuthContext);
  const searchParams = useSearchParams();
  const lang = searchParams.get('lang') || 'es';
  const actual = searchParams.get('load') || 'home';

  usePreferenciaMenu();
  const escritorio = useEsEscritorio();

  const permisos = usePermisosMenu();
  const perfil = perfilDeCategoria(userData?.categoria);
  const grupos = MENU
    .map((g) => ({ ...g, items: g.items.filter((item) => puedeVer(permisos, item.modulo, perfil)) }))
    .filter((g) => g.items.length);

  // La foto de la cuenta, si la hay; si no, las iniciales.
  useEffect(() => {
    if (!id || !multimediaSrc) return;
    const url = `${multimediaSrc}usr/${id}.jpg`;
    const imagen = new Image();
    imagen.onload = () => setFoto(url);
    imagen.onerror = () => setFoto('');
    imagen.src = url;
  }, [id, multimediaSrc]);

  const cerrar = useCallback(() => setAbierto(false), []);
  const salir = () => {
    cerrarSesion();
    router.replace(`/calidad?lang=${lang}`);
  };

  if (userData && userData?.empleado === 0) return null;

  return (
    <>
      {/* Pantalla grande: completo o solo iconos */}
      <aside
        data-panel-nav=""
        className="fixed inset-y-0 left-0 z-30 hidden w-66 flex-col border-r border-[rgb(var(--color-border))] bg-[rgb(var(--color-bg))] transition-[width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] print:hidden lg:flex contraido:w-18"
      >
        <div className="flex shrink-0 flex-col justify-center gap-1 border-b border-[rgb(var(--color-border))] px-5 py-4 contraido:items-center contraido:px-0">
          {/* Shift mode a un lado del logo; con el menu contraido, debajo de la estrella. */}
          <div className="flex items-center justify-between gap-3 contraido:flex-col">
            <Link href={`/productivity?lang=${lang}`} aria-label={t('panel.nav.start')} className="w-fit">
              <span className="contraido:hidden">
                <RefautomexLogo classAttr="h-12 w-auto" />
              </span>
              <StarIcon className="hidden size-9 text-[rgb(var(--color-refautomex))] contraido:block" aria-hidden="true" />
            </Link>
            <ShiftModeButton compact />
          </div>
          <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-[rgb(var(--color-text))]/45 contraido:hidden">
            {t('panel.nav.tagline')}
          </p>
        </div>
        <div className="shrink-0 px-3 pb-2 pt-4">
          <BotonContraer />
        </div>
        <div className="flex-1 overflow-y-auto overflow-x-hidden px-3 pb-5 pt-3">
          <Menu grupos={grupos} actual={actual} lang={lang} />
        </div>
        <div className="border-t border-[rgb(var(--color-border))] p-3">
          <Pie usuario={userData} foto={foto} lang={lang} alSalir={salir} conCampana={escritorio} />
        </div>
      </aside>

      {/* Celular: barra arriba y menu lateral */}
      <header className="fixed inset-x-0 top-0 z-30 flex h-16 items-center justify-between border-b border-[rgb(var(--color-border))] bg-[rgb(var(--color-bg))]/95 px-4 backdrop-blur print:hidden lg:hidden">
        <div className="flex items-center gap-3">
          <Link href={`/productivity?lang=${lang}`} aria-label={t('panel.nav.start')}>
            <RefautomexLogo classAttr="h-10 w-auto" />
          </Link>
          <ShiftModeButton compact />
        </div>
        <div className="flex items-center gap-1">
          {!escritorio && <NotificationBell lang={lang} />}
          <Link href={`/productivity?load=user-settings&lang=${lang}`} aria-label={t('panel.nav.settings')} className="mr-2">
            <Avatar foto={foto} nombre={userData?.nombre} />
          </Link>
          <button
            type="button"
            onClick={() => setAbierto(true)}
            className="grid size-10 place-items-center rounded-full text-[rgb(var(--color-text))] hover:bg-[rgb(var(--color-card))]"
            aria-label={t('panel.nav.open')}
            aria-expanded={abierto}
          >
            <Bars3Icon className="size-6" aria-hidden="true" />
          </button>
        </div>
      </header>

      <Transition show={abierto}>
        <Dialog onClose={cerrar} className="relative z-50 lg:hidden">
          <TransitionChild
            enter="transition-opacity duration-200" enterFrom="opacity-0" enterTo="opacity-100"
            leave="transition-opacity duration-150" leaveFrom="opacity-100" leaveTo="opacity-0"
          >
            <div className="fixed inset-0 bg-black/40" aria-hidden="true" />
          </TransitionChild>
          <TransitionChild
            enter="transition duration-300 ease-out" enterFrom="translate-x-full" enterTo="translate-x-0"
            leave="transition duration-200 ease-in" leaveFrom="translate-x-0" leaveTo="translate-x-full"
          >
            <DialogPanel className="fixed inset-y-0 right-0 flex w-full max-w-sm flex-col bg-[rgb(var(--color-bg))] shadow-xl">
              <div className="flex h-16 shrink-0 items-center justify-between border-b border-[rgb(var(--color-border))] px-4">
                <DialogTitle as="div">
                  <RefautomexLogo classAttr="h-10 w-auto" />
                </DialogTitle>
                <button
                  type="button"
                  onClick={cerrar}
                  className="grid size-10 place-items-center rounded-full text-[rgb(var(--color-text))] hover:bg-[rgb(var(--color-card))]"
                  aria-label={t('panel.nav.close')}
                >
                  <XMarkIcon className="size-6" aria-hidden="true" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto px-3 py-5">
                <Menu grupos={grupos} actual={actual} lang={lang} alElegir={cerrar} />
              </div>
              <div className="border-t border-[rgb(var(--color-border))] p-3">
                <Pie usuario={userData} foto={foto} lang={lang} alSalir={salir} conCampana={false} alElegir={cerrar} />
              </div>
            </DialogPanel>
          </TransitionChild>
        </Dialog>
      </Transition>
    </>
  );
}
