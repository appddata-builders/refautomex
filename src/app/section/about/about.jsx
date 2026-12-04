'use client';
import MetaHead from '@/app/components/meta-head'
import OurScope from '@/app/components/principal/about/our-scope'
import OurTeam from '@/app/components/principal/about/our-team'
import OurValues from '@/app/components/principal/about/our-values'
import Contact from '@/app/section/contact/contact'
import { useTranslation } from '@/app/lib/text/text-provider';

// Contacto ya no esta en el menu: va al final de Nosotros (#contacto).
// /section/contact sigue existiendo para los enlaces viejos.
export default function About({ includeMeta = true, sectionId = 'about' }) {
    const { t } = useTranslation();
    return (
        <section id={sectionId} className="scroll-mt-32">
            {includeMeta && <MetaHead title={t('navbar.about')} />}
            <OurTeam />
            <OurValues />
            <OurScope />
            <Contact includeMeta={false} sectionId="contacto" />
        </section>
    )
}
