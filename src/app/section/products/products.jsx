'use client';
import MetaHead from "@/app/components/meta-head";
import CardProducts from "@/app/components/principal/products/card-products";
import { useTranslation } from '@/app/lib/text/text-provider';

export default function Products({ includeMeta = true, sectionId = 'products' }) {
    const { t } = useTranslation();
    return(
        <section id={sectionId} className="bg-[rgb(var(--color-card))] py-0.5 scroll-mt-32">
            {includeMeta && <MetaHead title={t('navbar.products')}/>}
            <CardProducts />
        </section>
    )
}
