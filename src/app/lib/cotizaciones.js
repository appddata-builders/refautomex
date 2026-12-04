/**
 * Cotizaciones (Ventas > Cotizaciones), las reglas que comparten el panel, la
 * API (/api/cotizaciones) y Tickets. Como las de ztellarcar: congelan los
 * precios del dia en que se hacen y los respetan VIGENCIA_DIAS naturales.
 *
 * Cada cotizacion es de una sucursal (la de quien la hace) y sus precios son
 * los de esa sucursal. Un renglon es un producto del catalogo (num_parte) o un
 * concepto libre (mano de obra, alineacion...), como los renglones nuevos de
 * Tickets. Al venderla se abre Tickets con sus renglones y su folio queda
 * ligado a la venta.
 */

export const VIGENCIA_DIAS = 30;
export const MAX_RENGLONES = 60;
export const MAX_CANTIDAD = 999;
export const MAX_PRECIO = 500_000;

const DIA_MX = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' });

/** Hoy en CDMX, "2026-12-03". */
export const hoyMx = (ms = Date.now()) => DIA_MX.format(new Date(ms));

/** Dias naturales: hecha el 3 de diciembre, vale hasta el 2 de enero. */
export const vigenciaDesde = (ms = Date.now()) => {
    const [anio, mes, dia] = hoyMx(ms).split('-').map(Number);
    return new Date(Date.UTC(anio, mes - 1, dia + VIGENCIA_DIAS)).toISOString().slice(0, 10);
};

/** "COT-00012". El folio sale del id; no se guarda aparte. */
export const folioCotizacion = (id) => `COT-${String(id).padStart(5, '0')}`;

/** Acepta "COT-00012", "cot-12" o "12". */
export const idDeFolio = (texto) => {
    const numero = Number(String(texto ?? '').trim().replace(/^COT-?/i, ''));
    return Number.isInteger(numero) && numero > 0 ? numero : null;
};

export const ESTADOS_COTIZACION = ['vigente', 'vendida', 'vencida', 'cancelada'];

/** vigente / vendida / vencida / cancelada: sale del registro y de la fecha. */
export const estadoCotizacion = ({ estado, idventa, vigencia }, hoy = hoyMx()) => {
    if (estado === 'cancelada') return 'cancelada';
    if (idventa) return 'vendida';
    return hoy > vigencia ? 'vencida' : 'vigente';
};

export const redondear = (valor) => Math.round(Number(valor) * 100) / 100;

export const totalDe = (renglones) => redondear(renglones
    .reduce((suma, r) => suma + redondear(r.precio) * Number(r.cantidad), 0));

export const formatoMoneda = (valor) => (Number(valor) || 0)
    .toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });

/** "3 de diciembre de 2026" de "2026-12-03". */
export const fechaLarga = (dia) => new Intl.DateTimeFormat('es-MX', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
}).format(new Date(`${String(dia).slice(0, 10)}T12:00:00Z`));

/** "03/12/2026", como en la cotizacion impresa. */
export const fechaCorta = (dia) => new Intl.DateTimeFormat('es-MX', {
    day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC',
}).format(new Date(`${String(dia).slice(0, 10)}T12:00:00Z`));

/** El chat de WhatsApp con el cliente, con lada de Mexico. */
export const whatsappCliente = (telefono, texto) => {
    const digitos = String(telefono ?? '').replace(/\D/g, '').replace(/^521?(?=\d{10}$)/, '');
    return `https://wa.me/${/^\d{10}$/.test(digitos) ? `52${digitos}` : ''}?text=${encodeURIComponent(texto)}`;
};
