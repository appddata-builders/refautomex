'use client';

import { forwardRef, useEffect, useState } from 'react';
import { prefetchBranchData } from './component-print';
import { VIGENCIA_DIAS, fechaCorta, formatoMoneda, hoyMx } from '@/app/lib/cotizaciones';
import { useTranslation } from '@/app/lib/text/text-provider';

// Los de la cotizacion de referencia de Refautomex: azul marino y rojo.
const AZUL = '#1B2A4A';
const ROJO = '#C62828';
const GRIS_CELDA = '#F1F4F8';
const BORDE = '#DCE2EA';

const CONDICIONES = ['cond1', 'cond2', 'cond3', 'cond4', 'cond5'];

const formatoTelefono = (valor) => {
    const d = String(valor ?? '').replace(/\D/g, '');
    return d.length === 10 ? `${d.slice(0, 2)} ${d.slice(2, 6)} ${d.slice(6)}` : String(valor ?? '');
};

/**
 * La cotizacion para imprimir o guardar en PDF (react-to-print), tamano carta.
 * Sigue la cotizacion de referencia: encabezado con la sucursal, datos del
 * cliente y la unidad, conceptos, total con IVA y condiciones.
 *
 * Direccion y telefonos salen de la sucursal (Permisos > Sucursales); si la
 * sucursal no los tiene, los de la matriz (panel.quotes.doc.*).
 */
const QuoteDocument = forwardRef(({ cotizacion }, ref) => {
    const { t } = useTranslation();
    const [sucursal, setSucursal] = useState(null);

    useEffect(() => {
        if (!cotizacion?.idsucursal) return;
        let vigente = true;
        prefetchBranchData(cotizacion.idsucursal)
            .then((datos) => { if (vigente) setSucursal(datos); })
            .catch(() => { if (vigente) setSucursal(null); });
        return () => { vigente = false; };
    }, [cotizacion?.idsucursal]);

    if (!cotizacion) return <div ref={ref} />;

    const direccion = sucursal?.address
        ? [sucursal.address]
        : [t('panel.quotes.doc.address1'), t('panel.quotes.doc.address2')];
    const telefonos = [sucursal?.phone1, sucursal?.phone2].filter(Boolean).map(formatoTelefono);
    const lineaTelefonos = telefonos.length ? `Tel. ${telefonos.join(' / ')}` : t('panel.quotes.doc.phones');
    const celda = { background: GRIS_CELDA, border: `1px solid ${BORDE}` };

    return (
        <div
            ref={ref}
            className="mx-auto w-full max-w-[816px] bg-white px-10 py-10 font-sans text-[13px] text-[#1f2937]"
            style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
        >
            <style>{'@page { size: letter; margin: 12mm; }'}</style>
            <header className="flex items-start justify-between gap-6 pb-3" style={{ borderBottom: `3px solid ${ROJO}` }}>
                <div>
                    <p className="text-[34px] font-extrabold leading-none tracking-tight" style={{ color: AZUL }}>REFAUTOMEX</p>
                    <p className="mt-1 text-[12px] font-bold uppercase" style={{ color: ROJO }}>{t('panel.quotes.doc.tagline')}</p>
                </div>
                <div className="text-right text-[11px] leading-snug text-[#6b7280]">
                    <p className="font-bold text-[#4b5563]">{direccion[0]}</p>
                    {direccion.slice(1).map((linea) => <p key={linea}>{linea}</p>)}
                    <p>{lineaTelefonos}</p>
                    <p>{t('panel.quotes.doc.email')}</p>
                </div>
            </header>

            <h1 className="my-5 text-center text-[24px] font-extrabold" style={{ color: AZUL }}>{t('panel.quotes.doc.title')}</h1>

            <table className="w-full border-collapse text-[13px]">
                <tbody>
                    <tr>
                        <td className="w-[62%] px-3 py-2.5" style={celda}><strong>{t('panel.quotes.doc.customer')}:</strong> {cotizacion.cliente}</td>
                        <td className="px-3 py-2.5" style={celda}><strong>{t('panel.quotes.doc.date')}:</strong> {fechaCorta(hoyMx(new Date(cotizacion.creado).getTime()))}</td>
                    </tr>
                    <tr>
                        <td className="px-3 py-2.5" style={celda}><strong>{t('panel.quotes.doc.vehicle')}:</strong> {cotizacion.vehiculo || '—'}</td>
                        <td className="px-3 py-2.5" style={celda}><strong>{t('panel.quotes.doc.validity')}:</strong> {t('panel.quotes.doc.validityDays', { days: VIGENCIA_DIAS })}</td>
                    </tr>
                    <tr>
                        <td className="px-3 py-2.5" style={celda}><strong>{t('panel.quotes.doc.vin')}:</strong> {cotizacion.vin || '—'}</td>
                        <td className="px-3 py-2.5" style={celda}><strong>{t('panel.quotes.doc.folio')}:</strong> {cotizacion.folio}</td>
                    </tr>
                </tbody>
            </table>

            <table className="mt-4 w-full border-collapse text-[13px]">
                <thead>
                    <tr style={{ background: AZUL, color: '#fff' }}>
                        <th className="w-[8%] px-3 py-2 text-left font-semibold">{t('panel.quotes.doc.qty')}</th>
                        <th className="px-3 py-2 text-left font-semibold">{t('panel.quotes.doc.description')}</th>
                        <th className="w-[17%] px-3 py-2 text-left font-semibold">{t('panel.quotes.doc.unitPrice')}</th>
                        <th className="w-[17%] px-3 py-2 text-left font-semibold">{t('panel.quotes.doc.amount')}</th>
                    </tr>
                </thead>
                <tbody>
                    {cotizacion.conceptos.map((c) => (
                        <tr key={c.posicion} className="break-inside-avoid">
                            <td className="px-3 py-2" style={{ border: `1px solid ${BORDE}` }}>{c.cantidad}</td>
                            <td className="px-3 py-2" style={{ border: `1px solid ${BORDE}` }}>
                                {c.descripcion}
                                {c.num_parte && <span className="ml-2 text-[11px] text-[#6b7280]">{c.num_parte}</span>}
                            </td>
                            <td className="px-3 py-2 tabular-nums" style={{ border: `1px solid ${BORDE}` }}>{formatoMoneda(c.precio)}</td>
                            <td className="px-3 py-2 tabular-nums" style={{ border: `1px solid ${BORDE}` }}>{formatoMoneda(c.precio * c.cantidad)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>

            <div className="mt-3 flex items-center justify-end gap-10 px-4 py-2.5 text-[19px] font-extrabold text-white" style={{ background: ROJO }}>
                <span>{t('panel.quotes.doc.total')}</span>
                <span className="tabular-nums">{formatoMoneda(cotizacion.total)} MXN</span>
            </div>

            {cotizacion.notas && (
                <section className="mt-5 break-inside-avoid">
                    <p className="text-[12px] font-bold uppercase" style={{ color: AZUL }}>{t('panel.quotes.doc.notes')}</p>
                    <p className="mt-1 whitespace-pre-line text-[12px]">{cotizacion.notas}</p>
                </section>
            )}

            <section className="mt-5 break-inside-avoid">
                <p className="text-[12px] font-bold uppercase" style={{ color: AZUL }}>{t('panel.quotes.doc.conditions')}</p>
                <ul className="mt-1 text-[11.5px] leading-relaxed">
                    {CONDICIONES.map((clave) => (
                        <li key={clave}>• {t(`panel.quotes.doc.${clave}`, { days: VIGENCIA_DIAS })}</li>
                    ))}
                </ul>
            </section>

            <p className="mt-6 text-center text-[14px] font-bold" style={{ color: AZUL }}>{t('panel.quotes.doc.thanks')}</p>
            <p className="text-center text-[11px] text-[#6b7280]">{t('panel.quotes.doc.signature')}</p>
            {cotizacion.vendedor && (
                <p className="mt-1 text-center text-[11px] text-[#6b7280]">{t('panel.quotes.doc.attendedBy', { name: cotizacion.vendedor })}</p>
            )}

            <footer className="mt-10 border-t pt-2 text-right text-[10px] text-[#6b7280]" style={{ borderColor: BORDE }}>
                REFAUTOMEX | {t('panel.quotes.doc.titleShort')} {cotizacion.folio}
            </footer>
        </div>
    );
});

QuoteDocument.displayName = 'QuoteDocument';

export default QuoteDocument;
