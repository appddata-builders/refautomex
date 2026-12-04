#!/usr/bin/env node
/**
 * Trae el catalogo y la lista de precios de Optimo de ztellarcar a la base de
 * refautomex y los publica en la tienda en linea (WEB) con las reglas de
 * ztellarcar (src/app/lib/precios-tienda.mjs).
 *
 * La fuente es ztellarcar/data/optimo (catalogo.json.gz, precios.json.gz y
 * precios-ajustes.json), la misma que carga ztellarcar en cada deploy: con una
 * lista nueva alla, correr esto otra vez deja refautomex igual.
 *
 * Que hace:
 *   - Producto de Optimo que ya esta en refautomex (num_parte = SKU, o el SKU
 *     escrito en la descripcion): pone el costo de Optimo (sin IVA) en sus
 *     renglones de sucursal SIN tocar el precio de mostrador, y le crea o
 *     actualiza su renglon de WEB con el precio de la tienda. Si no tiene
 *     fotos, le pone las de Optimo.
 *   - Producto nuevo: lo da de alta (num_parte = SKU, proveedor OPTIMO, grupo
 *     y categoria de ztellarcar) con su renglon de WEB, fotos y vehiculos. Si
 *     Optimo no le da precio queda en WEB con precio 0: la tienda no lo muestra.
 *   - Los demas productos de WEB (los propios): su precio en linea se
 *     recalcula desde su costo con la misma formula.
 *   - Vehiculos de cada pieza en `producto_vehiculo` (para el filtro de la tienda).
 *
 * Las fotos ya deben estar en el bucket de refautomex como
 * productos/optimo/<sha>.webp (se copian aparte del de ztellarcar).
 *
 *   node scripts/optimo-importar.mjs                       # solo reporta, no escribe
 *   node scripts/optimo-importar.mjs --reporte /tmp/r.json # ademas guarda el detalle
 *   node scripts/optimo-importar.mjs --aplicar             # escribe, en una transaccion
 *
 * Opciones: --datos <dir> (por omision ../ztellarcar/data/optimo) y --url
 * <postgres://...> (por omision DATABASE_URL o la de .env.local).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

import { precioTienda, sinIva, utilidadDe } from '../src/app/lib/precios-tienda.mjs';
import { CATEGORIAS_TIENDA } from '../src/app/lib/categorias-tienda.mjs';

const require = createRequire(import.meta.url);
const { Client } = require('pg');

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (nombre) => {
    const i = process.argv.indexOf(nombre);
    return i === -1 ? null : process.argv[i + 1];
};
const APLICAR = process.argv.includes('--aplicar');
const DATOS = resolve(arg('--datos') ?? join(RAIZ, '..', 'ztellarcar', 'data', 'optimo'));
const REPORTE = arg('--reporte');
const CANDADO = 742_118_302;
const SUCURSAL_WEB = 1;
const RUTA_FOTO = (sha) => `productos/optimo/${sha}.webp`;
const SKU = /\b[A-Z]{4}\d{4}\b/g;

const urlDeBase = () => {
    if (arg('--url')) return arg('--url');
    if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
    const linea = readFileSync(join(RAIZ, '.env.local'), 'utf8').split('\n').find((l) => l.startsWith('DATABASE_URL='));
    return linea?.slice('DATABASE_URL='.length).trim().replace(/^['"]|['"]$/g, '');
};

/* ---------------------------------------------------------------- datos */

const leerOptimo = () => {
    const catalogo = JSON.parse(gunzipSync(readFileSync(join(DATOS, 'catalogo.json.gz'))).toString('utf8'));
    const lista = JSON.parse(gunzipSync(readFileSync(join(DATOS, 'precios.json.gz'))).toString('utf8'));
    const ajustes = JSON.parse(readFileSync(join(DATOS, 'precios-ajustes.json'), 'utf8'));
    if (!catalogo.products?.length || !lista.items?.length || lista.taxIncluded !== false) {
        throw new Error(`${DATOS} no trae productos o la lista no es la de precios.py (sin IVA).`);
    }
    const porCodigo = new Map(lista.items.map((i) => [i.code, i]));
    // Como optimo-sync.ts de ztellarcar: `excluir` deja sin precio, `equivalencias` toma el de otro codigo.
    const ofertaDe = (sku) => {
        if (ajustes.excluir?.[sku]) return null;
        const item = porCodigo.get(ajustes.equivalencias?.[sku] ?? sku);
        return item && item.price > 0 ? { costo: Math.round(item.price * 100) / 100, existencia: Math.max(0, Math.trunc(item.stock ?? 0)) } : null;
    };
    return { productos: catalogo.products, fecha: lista.date, ofertaDe };
};

const nombreVehiculo = (marca, modelo) => (modelo.toLowerCase().startsWith(marca.toLowerCase()) ? modelo : `${marca} ${modelo}`);
const anios = (f) => (f.from == null ? '' : f.to == null || f.to === f.from ? String(f.from) : `${f.from}-${f.to}`);

/** "AMORTIGUADOR DELANTERO DERECHO GAS KIA RIO 2018-2023", hasta 100 caracteres. */
const descripcionDe = (p) => {
    const f = p.fits[0];
    const auto = f ? [nombreVehiculo(f.make, f.model), anios(f)].filter(Boolean).join(' ') : '';
    const extra = p.fits.length > 1 ? ` Y ${p.fits.length - 1} MAS` : '';
    const texto = `${p.name} ${auto}${extra}`.replace(/\s+/g, ' ').trim().toUpperCase();
    if (texto.length <= 100) return texto;
    return texto.slice(0, 100).replace(/\s+\S*$/, '').trim();
};

const corto = (texto, max) => (texto == null || texto === '' ? null : String(texto).slice(0, max));

/* ----------------------------------------------------------------- plan */

const planear = async (db, optimo) => {
    // Una tras otra: un solo cliente de pg no corre consultas en paralelo.
    const productos = await db.query('SELECT num_parte, descripcion, idproveedor, status FROM producto');
    const detalles = await db.query('SELECT iddetalle, num_parte, idsucursal, precio, costo, existencia FROM detalle');
    const fotos = await db.query('SELECT num_parte, count(*)::int AS n FROM imagenes GROUP BY num_parte');
    const grupos = await db.query('SELECT idgrupo, grupo FROM grupo');
    const categorias = await db.query('SELECT idcategoria, categoria FROM categoria');
    const marcas = await db.query('SELECT idmarca, marca FROM marca');
    const proveedor = await db.query("SELECT idproveedor FROM proveedor WHERE upper(trim(empresa)) = 'OPTIMO' ORDER BY idproveedor LIMIT 1");
    // La de los renglones de WEB que ya hay ('0'); si no, cualquier '0'.
    const localizacion = await db.query(`SELECT idlocalizacion FROM (
                SELECT d.idlocalizacion, count(*) AS n FROM detalle d WHERE d.idsucursal = $1 GROUP BY 1
                UNION ALL SELECT idlocalizacion, 0 FROM localizacion WHERE localizacion = '0'
              ) x ORDER BY n DESC, idlocalizacion LIMIT 1`, [SUCURSAL_WEB]);
    const tablaVehiculos = await db.query("SELECT to_regclass('producto_vehiculo') IS NOT NULL AS hay");

    const existentes = new Map(productos.rows.map((r) => [r.num_parte, r]));
    const renglones = new Map();
    for (const d of detalles.rows) {
        if (!renglones.has(d.num_parte)) renglones.set(d.num_parte, []);
        renglones.get(d.num_parte).push(d);
    }
    const conFotos = new Map(fotos.rows.map((r) => [r.num_parte, r.n]));
    const idOptimo = proveedor.rows[0]?.idproveedor ?? null;
    const skus = new Set(optimo.productos.map((p) => p.sku));

    // El SKU escrito en la descripcion de un producto propio ("... SANV1100").
    const reclamos = new Map();
    for (const r of productos.rows) {
        if (r.status !== 'A' || skus.has(r.num_parte)) continue;
        const enDescripcion = [...new Set([...String(r.descripcion).toUpperCase().matchAll(SKU)].map((m) => m[0]))]
            .filter((s) => skus.has(s) && !existentes.has(s));
        if (enDescripcion.length !== 1) continue;
        const sku = enDescripcion[0];
        if (!reclamos.has(sku)) reclamos.set(sku, []);
        reclamos.get(sku).push(r.num_parte);
    }
    const ambiguos = [...reclamos].filter(([, partes]) => partes.length > 1).map(([sku, partes]) => ({ sku, partes }));
    const destinoDe = (sku) => (existentes.has(sku) ? sku : reclamos.get(sku)?.length === 1 ? reclamos.get(sku)[0] : null);

    const plan = {
        fecha: optimo.fecha,
        idOptimo,
        idLocalizacionWeb: localizacion.rows[0]?.idlocalizacion ?? null,
        tablaVehiculos: tablaVehiculos.rows[0].hay,
        gruposNuevos: [],
        categoriasNuevas: [],
        marcasNuevas: [],
        nuevos: [],
        costos: [],
        web: [],
        ocultar: [],
        fotos: [],
        vehiculos: [],
        propiosWeb: [],
        ambiguos,
        existentesSinPrecio: [],
    };

    // Catalogos de apoyo: lo que falta se da de alta.
    const sinAcento = (s) => String(s).trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const idGrupo = new Map(grupos.rows.map((g) => [sinAcento(g.grupo), g.idgrupo]));
    let siguienteGrupo = Math.max(0, ...grupos.rows.map((g) => g.idgrupo)) + 1;
    const grupoDe = new Map();
    for (const c of CATEGORIAS_TIENDA) {
        let id = idGrupo.get(sinAcento(c.nombre));
        if (id === undefined) {
            id = siguienteGrupo++;
            plan.gruposNuevos.push({ idgrupo: id, grupo: c.nombre });
        }
        grupoDe.set(c.slug, id);
    }
    const idCategoria = new Map(categorias.rows.map((c) => [sinAcento(c.categoria), c.idcategoria]));
    const idMarca = new Map(marcas.rows.map((m) => [sinAcento(m.marca), m.idmarca]));
    const pedirCategoria = (nombre) => {
        const k = sinAcento(nombre);
        if (!idCategoria.has(k)) {
            idCategoria.set(k, null);
            plan.categoriasNuevas.push(nombre);
        }
        return nombre;
    };
    const pedirMarca = (nombre) => {
        const k = sinAcento(nombre);
        if (!idMarca.has(k)) {
            idMarca.set(k, null);
            plan.marcasNuevas.push(nombre.toUpperCase());
        }
        return nombre.toUpperCase();
    };

    const destinos = new Set();
    for (const p of optimo.productos) {
        const oferta = optimo.ofertaDe(p.sku);
        const destino = destinoDe(p.sku);
        const vehiculos = p.fits.map((f, i) => ({
            posicion: i + 1,
            marca: corto(f.make, 40),
            modelo: corto(f.model, 80),
            variante: corto(f.variant, 80),
            motor: corto(f.engine, 80),
            desde: f.from ?? null,
            hasta: f.to ?? null,
        }));

        if (destino) {
            destinos.add(destino);
            const propios = renglones.get(destino) ?? [];
            const web = propios.find((d) => d.idsucursal === SUCURSAL_WEB);
            if (oferta) {
                for (const d of propios) {
                    if (d.idsucursal === SUCURSAL_WEB) continue;
                    if (Math.abs(Number(d.costo) - oferta.costo) >= 0.005) {
                        plan.costos.push({ iddetalle: d.iddetalle, num_parte: destino, sku: p.sku, idsucursal: d.idsucursal, antes: Number(d.costo), despues: oferta.costo });
                    }
                }
                const precio = precioTienda(oferta.costo);
                plan.web.push({
                    num_parte: destino,
                    sku: p.sku,
                    iddetalle: web?.iddetalle ?? null,
                    precio,
                    costo: oferta.costo,
                    existencia: oferta.existencia,
                    antes: web ? Number(web.precio) : null,
                });
            } else {
                // Lo que se importo y Optimo ya no vende: deja de verse (precio 0), como en ztellarcar.
                const importado = destino === p.sku && existentes.get(destino)?.idproveedor === idOptimo;
                if (importado && web && Number(web.precio) > 0) plan.ocultar.push({ iddetalle: web.iddetalle, num_parte: destino });
                if (!importado) plan.existentesSinPrecio.push({ num_parte: destino, sku: p.sku });
            }
            if (!conFotos.get(destino) && p.images.length) {
                p.images.forEach((img) => plan.fotos.push({ num_parte: destino, ruta: RUTA_FOTO(img.sha) }));
            }
            if (vehiculos.length) plan.vehiculos.push({ num_parte: destino, vehiculos });
            continue;
        }

        const primera = p.fits[0];
        plan.nuevos.push({
            num_parte: p.sku,
            descripcion: descripcionDe(p),
            idgrupo: grupoDe.get(p.category) ?? 0,
            categoria: pedirCategoria(p.subcategory || 'Sin categoría'),
            marca: primera ? pedirMarca(primera.make) : 'TODAS',
            mod_ini: primera?.from != null ? String(primera.from) : null,
            mod_fin: primera?.to != null ? String(primera.to) : null,
            precio: oferta ? precioTienda(oferta.costo) : 0,
            costo: oferta?.costo ?? 0,
            existencia: oferta?.existencia ?? 0,
        });
        p.images.forEach((img) => plan.fotos.push({ num_parte: p.sku, ruta: RUTA_FOTO(img.sha) }));
        if (vehiculos.length) plan.vehiculos.push({ num_parte: p.sku, vehiculos });
    }

    // Los propios en WEB: su precio en linea sale de su costo con la formula.
    for (const [parte, propios] of renglones) {
        if (destinos.has(parte) || existentes.get(parte)?.status !== 'A') continue;
        const web = propios.find((d) => d.idsucursal === SUCURSAL_WEB);
        if (!web) continue;
        const costo = Number(web.costo);
        if (!(costo > 0)) {
            plan.propiosWeb.push({ iddetalle: web.iddetalle, num_parte: parte, costo, antes: Number(web.precio), despues: null });
            continue;
        }
        const despues = precioTienda(costo);
        if (Math.abs(despues - Number(web.precio)) >= 0.005) {
            plan.propiosWeb.push({ iddetalle: web.iddetalle, num_parte: parte, costo, antes: Number(web.precio), despues });
        }
    }
    return plan;
};

/* -------------------------------------------------------------- escribir */

const CREAR_VEHICULOS = [
    `CREATE TABLE IF NOT EXISTS producto_vehiculo (
        num_parte varchar(100) NOT NULL,
        posicion integer NOT NULL,
        marca varchar(40) NOT NULL,
        modelo varchar(80) NOT NULL,
        variante varchar(80),
        motor varchar(80),
        desde integer,
        hasta integer,
        CONSTRAINT producto_vehiculo_pk PRIMARY KEY (num_parte, posicion),
        CONSTRAINT producto_vehiculo_num_parte_producto_num_parte_fk FOREIGN KEY (num_parte)
            REFERENCES producto (num_parte) ON UPDATE CASCADE ON DELETE CASCADE
    )`,
    'CREATE INDEX IF NOT EXISTS producto_vehiculo_marca_modelo_idx ON producto_vehiculo (marca, modelo)',
];

const aplicar = async (db, plan) => {
    await db.query('BEGIN');
    try {
        await db.query('SELECT pg_advisory_xact_lock($1)', [CANDADO]);
        for (const sql of CREAR_VEHICULOS) await db.query(sql);

        let idOptimo = plan.idOptimo;
        if (!idOptimo) {
            ({ rows: [{ idproveedor: idOptimo }] } = await db.query(
                "INSERT INTO proveedor (empresa, plazo_dias) VALUES ('OPTIMO', 0) RETURNING idproveedor"
            ));
        }
        let idLocalizacion = plan.idLocalizacionWeb;
        if (!idLocalizacion) {
            ({ rows: [{ idlocalizacion: idLocalizacion }] } = await db.query(
                "INSERT INTO localizacion (localizacion) VALUES ('0') RETURNING idlocalizacion"
            ));
        }
        for (const g of plan.gruposNuevos) await db.query('INSERT INTO grupo (idgrupo, grupo) VALUES ($1, $2)', [g.idgrupo, g.grupo]);
        if (plan.categoriasNuevas.length) {
            await db.query('INSERT INTO categoria (categoria) SELECT unnest($1::varchar[])', [plan.categoriasNuevas]);
        }
        if (plan.marcasNuevas.length) {
            await db.query('INSERT INTO marca (marca) SELECT unnest($1::varchar[])', [plan.marcasNuevas]);
        }
        const mapa = async (sql) => new Map((await db.query(sql)).rows.map((r) => [String(r.nombre).trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''), r.id]));
        const categorias = await mapa('SELECT categoria AS nombre, min(idcategoria) AS id FROM categoria GROUP BY categoria');
        const marcas = await mapa('SELECT marca AS nombre, min(idmarca) AS id FROM marca GROUP BY marca');
        const llave = (s) => String(s).trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

        const n = plan.nuevos;
        if (n.length) {
            await db.query(
                `INSERT INTO producto (num_parte, status, descripcion, modelo, idgrupo, idproveedor, idmarca, idcategoria, mod_ini, mod_fin)
                 SELECT u.num_parte, 'A', u.descripcion, '00', u.idgrupo, $9, u.idmarca, u.idcategoria, u.mod_ini, u.mod_fin
                   FROM unnest($1::varchar[], $2::varchar[], $3::int[], $4::int[], $5::int[], $6::varchar[], $7::varchar[], $8::int[])
                     AS u(num_parte, descripcion, idgrupo, idmarca, idcategoria, mod_ini, mod_fin, orden)
                  ORDER BY u.orden`,
                [
                    n.map((p) => p.num_parte), n.map((p) => p.descripcion), n.map((p) => p.idgrupo),
                    n.map((p) => marcas.get(llave(p.marca)) ?? null), n.map((p) => categorias.get(llave(p.categoria)) ?? null),
                    n.map((p) => p.mod_ini), n.map((p) => p.mod_fin), n.map((_, i) => i), idOptimo,
                ]
            );
        }

        // Renglones de WEB: los nuevos y los de productos que ya estaban.
        const crear = [
            ...n.map((p) => ({ num_parte: p.num_parte, precio: p.precio, costo: p.costo, existencia: p.existencia })),
            ...plan.web.filter((w) => !w.iddetalle),
        ];
        if (crear.length) {
            await db.query(
                `INSERT INTO detalle (existencia, costo, aiva, precio, utilidad, idsucursal, num_parte, idlocalizacion)
                 SELECT u.existencia, u.costo, u.aiva, u.precio, u.utilidad, $7, u.num_parte, $8
                   FROM unnest($1::int[], $2::real[], $3::real[], $4::real[], $5::real[], $6::varchar[])
                     AS u(existencia, costo, aiva, precio, utilidad, num_parte)`,
                [
                    crear.map((w) => w.existencia), crear.map((w) => w.costo), crear.map((w) => sinIva(w.precio)),
                    crear.map((w) => w.precio), crear.map((w) => utilidadDe(w.precio, w.costo)), crear.map((w) => w.num_parte),
                    SUCURSAL_WEB, idLocalizacion,
                ]
            );
        }
        const actualizarWeb = [
            ...plan.web.filter((w) => w.iddetalle).map((w) => ({ ...w })),
            ...plan.propiosWeb.filter((w) => w.despues !== null).map((w) => ({ iddetalle: w.iddetalle, precio: w.despues, costo: w.costo, existencia: null })),
            ...plan.ocultar.map((w) => ({ iddetalle: w.iddetalle, precio: 0, costo: null, existencia: 0 })),
        ];
        if (actualizarWeb.length) {
            await db.query(
                `UPDATE detalle d
                    SET precio = u.precio, aiva = u.aiva,
                        costo = COALESCE(u.costo, d.costo),
                        utilidad = CASE WHEN COALESCE(u.costo, d.costo) > 0 THEN u.precio / (COALESCE(u.costo, d.costo) * 1.16) ELSE 0 END,
                        existencia = COALESCE(u.existencia, d.existencia)
                   FROM unnest($1::int[], $2::real[], $3::real[], $4::real[], $5::int[]) AS u(iddetalle, precio, aiva, costo, existencia)
                  WHERE d.iddetalle = u.iddetalle`,
                [
                    actualizarWeb.map((w) => w.iddetalle), actualizarWeb.map((w) => w.precio), actualizarWeb.map((w) => sinIva(w.precio)),
                    actualizarWeb.map((w) => w.costo), actualizarWeb.map((w) => w.existencia),
                ]
            );
        }
        // Costo de Optimo en sucursal; el precio de mostrador no cambia.
        if (plan.costos.length) {
            await db.query(
                `UPDATE detalle d SET costo = u.costo
                   FROM unnest($1::int[], $2::real[]) AS u(iddetalle, costo)
                  WHERE d.iddetalle = u.iddetalle`,
                [plan.costos.map((c) => c.iddetalle), plan.costos.map((c) => c.despues)]
            );
        }
        if (plan.fotos.length) {
            await db.query(
                `INSERT INTO imagenes (ruta, num_parte)
                 SELECT u.ruta, u.num_parte FROM unnest($1::varchar[], $2::varchar[], $3::int[]) AS u(ruta, num_parte, orden) ORDER BY u.orden`,
                [plan.fotos.map((f) => f.ruta), plan.fotos.map((f) => f.num_parte), plan.fotos.map((_, i) => i)]
            );
        }
        if (plan.vehiculos.length) {
            const filas = plan.vehiculos.flatMap((p) => p.vehiculos.map((v) => ({ num_parte: p.num_parte, ...v })));
            await db.query('DELETE FROM producto_vehiculo WHERE num_parte = ANY($1::varchar[])', [plan.vehiculos.map((p) => p.num_parte)]);
            await db.query(
                `INSERT INTO producto_vehiculo (num_parte, posicion, marca, modelo, variante, motor, desde, hasta)
                 SELECT * FROM unnest($1::varchar[], $2::int[], $3::varchar[], $4::varchar[], $5::varchar[], $6::varchar[], $7::int[], $8::int[])`,
                [
                    filas.map((f) => f.num_parte), filas.map((f) => f.posicion), filas.map((f) => f.marca), filas.map((f) => f.modelo),
                    filas.map((f) => f.variante), filas.map((f) => f.motor), filas.map((f) => f.desde), filas.map((f) => f.hasta),
                ]
            );
        }
        await db.query('COMMIT');
    } catch (error) {
        await db.query('ROLLBACK');
        throw error;
    }
};

/* --------------------------------------------------------------- reporte */

const resumen = (plan) => {
    const conPrecio = plan.nuevos.filter((p) => p.precio > 0).length;
    const cambiosWeb = plan.propiosWeb.filter((w) => w.despues !== null);
    const sube = cambiosWeb.filter((w) => w.despues > w.antes).length;
    const baja = cambiosWeb.filter((w) => w.despues < w.antes).length;
    return {
        lista: plan.fecha,
        productosNuevos: plan.nuevos.length,
        nuevosConPrecio: conPrecio,
        nuevosSinPrecioOcultos: plan.nuevos.length - conPrecio,
        yaEstabanEnRefautomex: new Set(plan.web.map((w) => w.num_parte).concat(plan.existentesSinPrecio.map((w) => w.num_parte))).size,
        costosDeSucursalQueCambian: plan.costos.length,
        renglonesWebDeOptimo: plan.web.length,
        ocultosPorqueOptimoYaNoLosVende: plan.ocultar.length,
        propiosWebRecalculados: cambiosWeb.length,
        propiosWebSuben: sube,
        propiosWebBajan: baja,
        propiosWebSinCosto: plan.propiosWeb.length - cambiosWeb.length,
        fotos: plan.fotos.length,
        productosConVehiculos: plan.vehiculos.length,
        gruposNuevos: plan.gruposNuevos.map((g) => g.grupo),
        categoriasNuevas: plan.categoriasNuevas.length,
        marcasNuevas: plan.marcasNuevas.length,
        skuEnDescripcionAmbiguo: plan.ambiguos.length,
        tablaVehiculosExiste: plan.tablaVehiculos,
    };
};

const main = async () => {
    const optimo = leerOptimo();
    const db = new Client({ connectionString: urlDeBase() });
    await db.connect();
    try {
        const plan = await planear(db, optimo);
        console.log(JSON.stringify(resumen(plan), null, 2));
        if (REPORTE) writeFileSync(REPORTE, JSON.stringify(plan, null, 2));
        if (!APLICAR) {
            console.log('\nNo se escribio nada. Con --aplicar se escribe.');
            return;
        }
        await aplicar(db, plan);
        console.log('\nListo: escrito en una transaccion.');
    } finally {
        await db.end();
    }
};

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
