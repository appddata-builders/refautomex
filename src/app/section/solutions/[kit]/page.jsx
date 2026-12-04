import { notFound } from 'next/navigation';
import Kit from './kit';
import { buscarKit } from '@/app/lib/soluciones';
import { getServerT, resolveLocale } from '@/app/lib/text/server-text';

// Dinamica, como las demas secciones: ?vehiculo= y ?lang= se leen en cada
// visita. Con generateStaticParams quedaba estatica y los ignoraba.
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params, searchParams }) {
    const [{ kit: slug }, query] = await Promise.all([params, searchParams]);
    const t = await getServerT(resolveLocale(query && query.lang));
    if (!buscarKit(slug)) return { title: t('meta.solutions.title') };
    return {
        title: `${t(`solutions.kits.${slug}.name`)} · ${t(`solutions.kits.${slug}.tagline`)}`,
        description: t(`solutions.kits.${slug}.pitch`),
    };
}

export default async function KitPage({ params, searchParams }) {
    const [{ kit: slug }, query] = await Promise.all([params, searchParams]);
    if (!buscarKit(slug)) notFound();
    return <Kit slug={slug} vehiculoParam={query?.vehiculo ?? ''} />;
}
