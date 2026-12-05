#!/usr/bin/env node
/**
 * Da de alta en refautomex la lista de precios de DAPESA y la publica en la
 * tienda (WEB) con las reglas de ztellarcar (src/app/lib/precios-tienda.mjs).
 *
 * La fuente es ztellarcar/data/dapesa/lista.tsv.gz (ztellarcar/scripts/
 * dapesa-lista.py la saca del Excel de DAPESA). Con una lista nueva, correr
 * esto otra vez actualiza costos y precios.
 *
 * Que hace:
 *   - Cada pieza de la lista es un producto con origen 'dapesa': num_parte el
 *     de DAPESA, la marca de la pieza en `fabricante` (y al final de la
 *     descripcion), grupo y categoria de la tienda (lib/dapesa.mjs) y un
 *     renglon de WEB sin existencia: costo = PRECIO PUBLICO de DAPESA (sin
 *     IVA) y precio de la tienda con la formula de ztellarcar.
 *   - Si refautomex ya tiene ese num_parte y es la misma pieza (numero largo o
 *     con letras, y del mismo tipo) no se toca. Si es otra pieza con el mismo
 *     codigo (los codigos internos cortos: "6382"), la de DAPESA entra como
 *     "6382-TOMCO".
 *   - Las que se importaron antes y ya no vienen en la lista dejan de verse
 *     (precio 0 en WEB) mientras no tengan existencia.
 *   - Vehiculos de cada pieza en `producto_vehiculo` (marca y modelo de la
 *     descripcion, con los nombres de vehiculos.js), para el filtro de la
 *     tienda. Los productos de WEB que no tenian vehiculos tambien los reciben.
 *   - Fotos: las de Optimo cuando la pieza es equivalente a una de su catalogo
 *     del mismo tipo (ya estan en el bucket como productos/optimo/<sha>.webp).
 *     Las de Optimo que ya no le tocan a una pieza de DAPESA se quitan.
 *   - Grupos en ingles (Direction, Brakes...): sus productos pasan al de
 *     espanol y se borran, o se renombran si no hay uno en espanol.
 *   - Columnas nuevas de `producto`: fabricante, origen y busqueda (texto para
 *     buscar, generado; con indice de trigramas si se puede crear pg_trgm).
 *
 *   node scripts/dapesa-importar.mjs                       # solo reporta
 *   node scripts/dapesa-importar.mjs --reporte /tmp/r.json # ademas guarda el detalle
 *   node scripts/dapesa-importar.mjs --aplicar             # escribe, en una transaccion
 *   node scripts/dapesa-importar.mjs --solo-esquema --aplicar
 *       solo las columnas e indices nuevos, sin productos. En produccion va
 *       antes del deploy (el codigo nuevo las usa) y la carga completa despues
 *       (el codigo viejo no aguanta 140 mil productos en la tienda).
 *
 * Opciones: --lista <tsv.gz> y --url <postgres://...> (por omision
 * DATABASE_URL o la de .env.local).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

import { precioTienda, sinIva, utilidadDe } from '../src/app/lib/precios-tienda.mjs';
import { CATEGORIAS_TIENDA, GRUPOS_EN_INGLES } from '../src/app/lib/categorias-tienda.mjs';
import { clasificarDapesa, fotoCompatible, mismaPieza, mismoLado, nombreDapesa, plano, vehiculosDapesa } from '../src/app/lib/dapesa.mjs';
import { marcaCanonica, modeloCanonico, vehiculosDe } from '../src/app/lib/vehiculos.js';

const require = createRequire(import.meta.url);
const { Client } = require('pg');

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (nombre) => {
    const i = process.argv.indexOf(nombre);
    return i === -1 ? null : process.argv[i + 1];
};
const APLICAR = process.argv.includes('--aplicar');
const SOLO_ESQUEMA = process.argv.includes('--solo-esquema');
const LISTA = resolve(arg('--lista') ?? join(RAIZ, '..', 'ztellarcar', 'data', 'dapesa', 'lista.tsv.gz'));
const OPTIMO = join(RAIZ, '..', 'ztellarcar', 'data', 'optimo', 'catalogo.json.gz');
const REPORTE = arg('--reporte');
const CANDADO = 742_118_303;
const SUCURSAL_WEB = 1;
const ORIGEN = 'dapesa';
const LOTE = 5000;

const urlDeBase = () => {
    if (arg('--url')) return arg('--url');
    if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
    const linea = readFileSync(join(RAIZ, '.env.local'), 'utf8').split('\n').find((l) => l.startsWith('DATABASE_URL='));
    return linea?.slice('DATABASE_URL='.length).trim().replace(/^['"]|['"]$/g, '');
};

const sinAcento = (s) => String(s).trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const lotes = (lista, n = LOTE) => Array.from({ length: Math.ceil(lista.length / n) }, (_, i) => lista.slice(i * n, (i + 1) * n));

/* ---------------------------------------------------------------- datos */

const leerLista = () => {
    const [encabezado, ...filas] = gunzipSync(readFileSync(LISTA)).toString('utf8').trim().split('\n').map((l) => l.split('\t'));
    const col = Object.fromEntries(encabezado.map((nombre, i) => [nombre, i]));
    for (const c of ['marca', 'linea_texto', 'sku', 'descripcion', 'publico']) {
        if (col[c] === undefined) throw new Error(`${LISTA} no trae la columna ${c}.`);
    }
    return filas
        .map((f) => ({
            fabricante: f[col.marca].trim().toUpperCase().slice(0, 60),
            linea: f[col.linea_texto].trim(),
            sku: f[col.sku].trim().slice(0, 80),
            descripcion: f[col.descripcion].replace(/\s+/g, ' ').trim().toUpperCase(),
            publico: Math.round(Number(f[col.publico]) * 100) / 100,
        }))
        .filter((p) => p.sku && p.publico > 0);
};

// Piezas de Optimo con foto, por cualquiera de sus numeros (SKU, OEM, equivalencias). Presta sus fotos una que sea la
// misma pieza (fotoCompatible y mismaPieza), del mismo lado si la hay; si ninguna lo es, la pieza se queda sin foto.
const leerFotosOptimo = () => {
    const llave = (s) => plano(s).replace(/ /g, '');
    const fotos = new Map();
    const { products } = JSON.parse(gunzipSync(readFileSync(OPTIMO)).toString('utf8'));
    for (const p of products) {
        if (!p.images?.length) continue;
        const pieza = { rutas: p.images.map((img) => `productos/optimo/${img.sha}.webp`), name: p.name, category: p.category, subcategory: p.subcategory };
        const numeros = [p.sku, ...(p.oem ?? []), ...(p.equivalents ?? []).flatMap((e) => String(e).split('/'))];
        for (const n of numeros) {
            const k = llave(n);
            if (k.length < 5) continue;
            if (fotos.has(k)) fotos.get(k).push(pieza);
            else fotos.set(k, [pieza]);
        }
    }
    return (sku, clase, nombre) => {
        const k = llave(sku);
        const misma = (fotos.get(k) ?? []).filter((pieza) => fotoCompatible(k, clase, pieza) && mismaPieza(nombre, pieza.name));
        return (misma.find((pieza) => mismoLado(nombre, pieza.name)) ?? misma[0])?.rutas ?? [];
    };
};
const esDeOptimo = (ruta) => ruta.startsWith('productos/optimo/');

/** "BOMBA AGUA TSURU 92-17" + "KNADIAN" -> "Bomba agua Nissan Tsuru 92-17 Knadian" (nombreDapesa), hasta 100 caracteres. */
const descripcionDe = (p, nombre) => {
    const marca = p.fabricante.split(' ').map((w) => (w.length <= 3 ? w : w.charAt(0) + w.slice(1).toLowerCase())).join(' ');
    if (plano(nombre).includes(plano(p.fabricante))) return nombre.slice(0, 100);
    const texto = `${nombre} ${marca}`;
    return texto.length <= 100 ? texto : `${nombre.slice(0, 99 - marca.length).trim()} ${marca}`;
};

const abreviatura = (fabricante) => plano(fabricante).replace(/ /g, '').slice(0, 12);

// Corto y numerico: codigo interno de refautomex, no el de una pieza.
const codigoInterno = (sku) => /^\d{1,6}$/.test(sku);
// 8 o mas caracteres con numeros: un numero de parte (OEM o del fabricante).
// Si refautomex ya lo tiene, es la misma pieza aunque la describan distinto.
const numeroDeParte = (sku) => {
    const limpio = sku.replace(/[^A-Za-z0-9]/g, '');
    return limpio.length >= 8 && /\d/.test(limpio);
};

/** Vehiculos de una descripcion con los nombres del selector: [{ marca, modelo, desde, hasta }]. */
const vehiculosDeTexto = (descripcion) => {
    const vistos = new Map();
    const agregar = (marca, modelo, desde, hasta) => {
        const m = marcaCanonica(marca);
        const mo = modeloCanonico(marca, modelo);
        const k = `${sinAcento(m)}|${sinAcento(mo)}`;
        if (!vistos.has(k)) vistos.set(k, { marca: m.slice(0, 40), modelo: mo.slice(0, 80), desde, hasta });
    };
    vehiculosDapesa(descripcion).forEach((v) => agregar(v.marca, v.modelo, v.desde, v.hasta));
    // El diccionario de refautomex sabe de generaciones de VW (A2, A3, A4...).
    vehiculosDe(descripcion).forEach((v) => {
        if (v.rangos?.length) v.rangos.forEach(([desde, hasta]) => agregar(v.marca, v.modelo, desde, hasta));
        else agregar(v.marca, v.modelo, null, null);
    });
    return [...vistos.values()].slice(0, 30);
};

// Optimo pone los Jeep y los Chrysler como Dodge.
const JEEP = new Set(['cherokee', 'grand cherokee', 'compass', 'liberty', 'patriot', 'renegade', 'wrangler']);
const CHRYSLER = new Set(['town & country', 'pacifica', 'voyager', 'pt-cruiser', 'cirrus']);
const marcaDeOptimo = (marca, modelo) => {
    if (sinAcento(marca) !== 'dodge') return marcaCanonica(marca);
    if (JEEP.has(sinAcento(modelo))) return 'Jeep';
    if (CHRYSLER.has(sinAcento(modelo))) return 'Chrysler';
    return 'Dodge';
};

/* ----------------------------------------------------------------- plan */

const planear = async (db, lista, fotoDe) => {
    const columnas = new Set((await db.query(
        "SELECT column_name FROM information_schema.columns WHERE table_name = 'producto' AND table_schema = current_schema()"
    )).rows.map((r) => r.column_name));
    const conOrigen = columnas.has('origen');
    const productos = await db.query(
        `SELECT num_parte, descripcion, status, ${conOrigen ? 'origen' : 'NULL::text AS origen'} FROM producto`
    );
    const web = await db.query('SELECT iddetalle, num_parte, precio, costo, existencia FROM detalle WHERE idsucursal = $1', [SUCURSAL_WEB]);
    const conExistencia = new Set((await db.query(
        'SELECT DISTINCT num_parte FROM detalle WHERE existencia > 0 OR idsucursal <> $1', [SUCURSAL_WEB]
    )).rows.map((r) => r.num_parte));
    const fotos = new Map();
    for (const r of (await db.query('SELECT num_parte, ruta FROM imagenes')).rows) {
        if (fotos.has(r.num_parte)) fotos.get(r.num_parte).push(r.ruta);
        else fotos.set(r.num_parte, [r.ruta]);
    }
    const grupos = await db.query('SELECT idgrupo, grupo FROM grupo ORDER BY idgrupo');
    const categorias = await db.query('SELECT idcategoria, categoria FROM categoria');
    const marcas = await db.query('SELECT idmarca, marca FROM marca');
    const proveedor = await db.query("SELECT idproveedor FROM proveedor WHERE upper(trim(empresa)) = 'DAPESA' ORDER BY idproveedor LIMIT 1");
    const localizacion = await db.query(`SELECT idlocalizacion FROM (
                SELECT d.idlocalizacion, count(*) AS n FROM detalle d WHERE d.idsucursal = $1 GROUP BY 1
                UNION ALL SELECT idlocalizacion, 0 FROM localizacion WHERE localizacion = '0'
              ) x ORDER BY n DESC, idlocalizacion LIMIT 1`, [SUCURSAL_WEB]);
    const tablaVehiculos = (await db.query("SELECT to_regclass('producto_vehiculo') IS NOT NULL AS hay")).rows[0].hay;
    const vehiculos = tablaVehiculos
        ? (await db.query('SELECT num_parte, posicion, marca, modelo FROM producto_vehiculo')).rows
        : [];

    const existentes = new Map(productos.rows.map((r) => [r.num_parte, r]));
    const webDe = new Map(web.rows.map((r) => [r.num_parte, r]));
    const conVehiculos = new Set(vehiculos.map((v) => v.num_parte));

    const plan = {
        lista: LISTA,
        idDapesa: proveedor.rows[0]?.idproveedor ?? null,
        idLocalizacionWeb: localizacion.rows[0]?.idlocalizacion ?? null,
        columnasNuevas: ['fabricante', 'origen', 'busqueda'].filter((c) => !columnas.has(c)),
        gruposFusionados: [],
        gruposRenombrados: [],
        gruposNuevos: [],
        categoriasNuevas: [],
        marcasNuevas: [],
        nuevos: [],
        actualizar: [],
        webNuevos: [],
        yaEstaban: [],
        renombrados: [],
        ocultar: [],
        fotos: [],
        fotosQuitar: [],
        vehiculos: [],
        vehiculosPropios: [],
        canonicos: [],
    };

    /* Grupos: los de ingles al de espanol, y uno por cada categoria de la tienda. */
    const porNombre = new Map(grupos.rows.map((g) => [sinAcento(g.grupo), g]));
    for (const [ingles, espanol] of Object.entries(GRUPOS_EN_INGLES)) {
        const viejo = porNombre.get(ingles);
        if (!viejo) continue;
        const destino = porNombre.get(sinAcento(espanol));
        if (destino) {
            plan.gruposFusionados.push({ de: viejo.idgrupo, a: destino.idgrupo, nombre: `${viejo.grupo} -> ${destino.grupo}` });
        } else {
            plan.gruposRenombrados.push({ idgrupo: viejo.idgrupo, grupo: espanol });
            porNombre.set(sinAcento(espanol), { ...viejo, grupo: espanol });
        }
        porNombre.delete(ingles);
    }
    let siguienteGrupo = Math.max(0, ...grupos.rows.map((g) => g.idgrupo)) + 1;
    const grupoDe = new Map();
    for (const c of CATEGORIAS_TIENDA) {
        let g = porNombre.get(sinAcento(c.nombre));
        if (!g) {
            g = { idgrupo: siguienteGrupo++, grupo: c.nombre };
            plan.gruposNuevos.push(g);
            porNombre.set(sinAcento(c.nombre), g);
        }
        grupoDe.set(c.slug, g.idgrupo);
    }

    const idCategoria = new Set(categorias.rows.map((c) => sinAcento(c.categoria)));
    const pedirCategoria = (nombre) => {
        if (!idCategoria.has(sinAcento(nombre))) {
            idCategoria.add(sinAcento(nombre));
            plan.categoriasNuevas.push(nombre);
        }
        return nombre;
    };
    const idMarca = new Set(marcas.rows.map((m) => sinAcento(m.marca)));
    const pedirMarca = (nombre) => {
        const mayus = nombre.toUpperCase();
        if (!idMarca.has(sinAcento(mayus))) {
            idMarca.add(sinAcento(mayus));
            plan.marcasNuevas.push(mayus);
        }
        return mayus;
    };

    /* Productos */
    const enLista = new Set();
    for (const p of lista) {
        const clase = clasificarDapesa({ linea: p.linea, descripcion: p.descripcion });
        let parte = p.sku;
        const previo = existentes.get(parte);
        if (previo && previo.origen !== ORIGEN) {
            const mismoTipo = clasificarDapesa({ linea: '', descripcion: previo.descripcion }).slug === clase.slug;
            if (numeroDeParte(parte) || (!codigoInterno(parte) && mismoTipo)) {
                plan.yaEstaban.push({ num_parte: parte, fabricante: p.fabricante });
                continue;
            }
            parte = `${p.sku}-${abreviatura(p.fabricante)}`.slice(0, 100);
            plan.renombrados.push({ sku: p.sku, num_parte: parte, suyo: previo.descripcion, dapesa: p.descripcion });
        }
        if (enLista.has(parte)) continue;
        enLista.add(parte);

        const { nombre } = nombreDapesa({ descripcion: p.descripcion, linea: p.linea, fabricante: p.fabricante, sku: p.sku, clase });
        const autos = vehiculosDeTexto(p.descripcion);
        const primero = autos[0];
        const fila = {
            num_parte: parte,
            descripcion: descripcionDe(p, nombre),
            fabricante: p.fabricante,
            idgrupo: grupoDe.get(clase.slug) ?? 0,
            categoria: pedirCategoria(clase.subcategoria),
            marca: primero ? pedirMarca(primero.marca) : 'TODAS',
            mod_ini: primero?.desde != null ? String(primero.desde) : null,
            mod_fin: primero?.hasta != null ? String(primero.hasta) : null,
            costo: p.publico,
            precio: precioTienda(p.publico),
        };
        const actual = existentes.get(parte);
        if (actual) plan.actualizar.push(fila);
        else plan.nuevos.push(fila);

        const renglon = webDe.get(parte);
        if (!renglon) plan.webNuevos.push({ num_parte: parte, costo: fila.costo, precio: fila.precio });
        else if (Math.abs(Number(renglon.costo) - fila.costo) >= 0.005 || Math.abs(Number(renglon.precio) - fila.precio) >= 0.005) {
            plan.webNuevos.push({ iddetalle: renglon.iddetalle, num_parte: parte, costo: fila.costo, precio: fila.precio });
        }

        // Las de Optimo que ya no le tocan se quitan (otra pieza con el mismo numero); sin fotos, recibe las suyas.
        const actuales = fotos.get(parte) ?? [];
        const rutas = fotoDe(p.sku, clase, nombre);
        const sobran = actuales.filter((ruta) => esDeOptimo(ruta) && !rutas.includes(ruta));
        sobran.forEach((ruta) => plan.fotosQuitar.push({ num_parte: parte, ruta }));
        if (actuales.length === sobran.length) rutas.forEach((ruta) => plan.fotos.push({ num_parte: parte, ruta }));
        if (autos.length) plan.vehiculos.push({ num_parte: parte, vehiculos: autos });
    }

    // Lo que se importo antes y ya no viene: deja de verse si no tiene existencia.
    for (const r of productos.rows) {
        if (r.origen !== ORIGEN || enLista.has(r.num_parte) || conExistencia.has(r.num_parte)) continue;
        const renglon = webDe.get(r.num_parte);
        if (renglon && Number(renglon.precio) > 0) plan.ocultar.push({ iddetalle: renglon.iddetalle, num_parte: r.num_parte });
    }

    // Productos de WEB que no son de DAPESA y no tienen vehiculos: los de su descripcion.
    for (const [parte] of webDe) {
        if (enLista.has(parte) || conVehiculos.has(parte) || existentes.get(parte)?.status !== 'A') continue;
        const autos = vehiculosDeTexto(existentes.get(parte).descripcion);
        if (autos.length) plan.vehiculosPropios.push({ num_parte: parte, vehiculos: autos });
    }

    // Los de Optimo con los nombres del selector ("Seat" -> "SEAT", Cherokee de Dodge -> Jeep).
    for (const v of vehiculos) {
        if (enLista.has(v.num_parte)) continue;
        const marca = marcaDeOptimo(v.marca, v.modelo);
        const modelo = modeloCanonico(marca, v.modelo);
        if (marca !== v.marca || modelo !== v.modelo) plan.canonicos.push({ num_parte: v.num_parte, posicion: v.posicion, marca, modelo });
    }
    return plan;
};

/* -------------------------------------------------------------- escribir */

const ESQUEMA = [
    'ALTER TABLE producto ADD COLUMN IF NOT EXISTS fabricante varchar(60)',
    'ALTER TABLE producto ADD COLUMN IF NOT EXISTS origen varchar(20)',
    `ALTER TABLE producto ADD COLUMN IF NOT EXISTS busqueda text GENERATED ALWAYS AS (
        lower(translate(descripcion || ' ' || num_parte || ' ' || COALESCE(fabricante, ''),
                        'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun'))) STORED`,
    'CREATE INDEX IF NOT EXISTS producto_origen_idx ON producto (origen)',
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
    'CREATE INDEX IF NOT EXISTS detalle_idsucursal_num_parte_idx ON detalle (idsucursal, num_parte)',
];

// pg_trgm hace rapida la busqueda con LIKE '%...%'; si la cuenta no puede
// crearla, se busca igual, solo que sin indice.
const indiceDeBusqueda = async (db) => {
    await db.query('SAVEPOINT trgm');
    try {
        await db.query('CREATE EXTENSION IF NOT EXISTS pg_trgm');
        await db.query('CREATE INDEX IF NOT EXISTS producto_busqueda_trgm_idx ON producto USING gin (busqueda gin_trgm_ops)');
        await db.query('RELEASE SAVEPOINT trgm');
        return true;
    } catch (error) {
        await db.query('ROLLBACK TO SAVEPOINT trgm');
        console.warn(`Sin indice de trigramas: ${error.message}`);
        return false;
    }
};

const escribirVehiculos = async (db, lista) => {
    if (!lista.length) return;
    for (const lote of lotes(lista, 2000)) {
        const filas = lote.flatMap((p) => p.vehiculos.map((v, i) => ({ num_parte: p.num_parte, posicion: i + 1, ...v })));
        await db.query('DELETE FROM producto_vehiculo WHERE num_parte = ANY($1::varchar[])', [lote.map((p) => p.num_parte)]);
        await db.query(
            `INSERT INTO producto_vehiculo (num_parte, posicion, marca, modelo, desde, hasta)
             SELECT * FROM unnest($1::varchar[], $2::int[], $3::varchar[], $4::varchar[], $5::int[], $6::int[])`,
            [
                filas.map((f) => f.num_parte), filas.map((f) => f.posicion), filas.map((f) => f.marca),
                filas.map((f) => f.modelo), filas.map((f) => f.desde), filas.map((f) => f.hasta),
            ]
        );
    }
};

const aplicar = async (db, plan) => {
    await db.query('BEGIN');
    try {
        await db.query('SELECT pg_advisory_xact_lock($1)', [CANDADO]);
        for (const sql of ESQUEMA) await db.query(sql);
        plan.indiceTrigramas = await indiceDeBusqueda(db);

        let idDapesa = plan.idDapesa;
        if (!idDapesa) {
            ({ rows: [{ idproveedor: idDapesa }] } = await db.query(
                "INSERT INTO proveedor (empresa, plazo_dias) VALUES ('DAPESA', 0) RETURNING idproveedor"
            ));
        }
        let idLocalizacion = plan.idLocalizacionWeb;
        if (!idLocalizacion) {
            ({ rows: [{ idlocalizacion: idLocalizacion }] } = await db.query(
                "INSERT INTO localizacion (localizacion) VALUES ('0') RETURNING idlocalizacion"
            ));
        }

        for (const g of plan.gruposFusionados) {
            await db.query('UPDATE producto SET idgrupo = $1 WHERE idgrupo = $2', [g.a, g.de]);
            await db.query('DELETE FROM grupo WHERE idgrupo = $1', [g.de]);
        }
        for (const g of plan.gruposRenombrados) await db.query('UPDATE grupo SET grupo = $1 WHERE idgrupo = $2', [g.grupo, g.idgrupo]);
        for (const g of plan.gruposNuevos) await db.query('INSERT INTO grupo (idgrupo, grupo) VALUES ($1, $2)', [g.idgrupo, g.grupo]);
        if (plan.categoriasNuevas.length) {
            await db.query('INSERT INTO categoria (categoria) SELECT unnest($1::varchar[])', [plan.categoriasNuevas]);
        }
        if (plan.marcasNuevas.length) {
            await db.query('INSERT INTO marca (marca) SELECT unnest($1::varchar[])', [plan.marcasNuevas]);
        }
        const mapa = async (sql) => new Map((await db.query(sql)).rows.map((r) => [sinAcento(r.nombre), r.id]));
        const categorias = await mapa('SELECT categoria AS nombre, min(idcategoria) AS id FROM categoria GROUP BY categoria');
        const marcas = await mapa('SELECT marca AS nombre, min(idmarca) AS id FROM marca GROUP BY marca');
        const columnas = (lista) => [
            lista.map((p) => p.num_parte), lista.map((p) => p.descripcion), lista.map((p) => p.idgrupo),
            lista.map((p) => marcas.get(sinAcento(p.marca)) ?? null), lista.map((p) => categorias.get(sinAcento(p.categoria)) ?? null),
            lista.map((p) => p.mod_ini), lista.map((p) => p.mod_fin), lista.map((p) => p.fabricante),
        ];

        for (const lote of lotes(plan.nuevos)) {
            await db.query(
                `INSERT INTO producto (num_parte, status, descripcion, modelo, idgrupo, idproveedor, idmarca, idcategoria,
                                       mod_ini, mod_fin, fabricante, origen)
                 SELECT u.num_parte, 'A', u.descripcion, '00', u.idgrupo, $9, u.idmarca, u.idcategoria,
                        u.mod_ini, u.mod_fin, u.fabricante, '${ORIGEN}'
                   FROM unnest($1::varchar[], $2::varchar[], $3::int[], $4::int[], $5::int[], $6::varchar[], $7::varchar[], $8::varchar[])
                     AS u(num_parte, descripcion, idgrupo, idmarca, idcategoria, mod_ini, mod_fin, fabricante)`,
                [...columnas(lote), idDapesa]
            );
        }
        for (const lote of lotes(plan.actualizar)) {
            await db.query(
                `UPDATE producto p
                    SET descripcion = u.descripcion, idgrupo = u.idgrupo, idmarca = u.idmarca, idcategoria = u.idcategoria,
                        mod_ini = u.mod_ini, mod_fin = u.mod_fin, fabricante = u.fabricante
                   FROM unnest($1::varchar[], $2::varchar[], $3::int[], $4::int[], $5::int[], $6::varchar[], $7::varchar[], $8::varchar[])
                     AS u(num_parte, descripcion, idgrupo, idmarca, idcategoria, mod_ini, mod_fin, fabricante)
                  WHERE p.num_parte = u.num_parte AND p.origen = '${ORIGEN}'`,
                columnas(lote)
            );
        }
        // La marca de la pieza en los que ya estaban, sin tocar nada mas.
        for (const lote of lotes(plan.yaEstaban)) {
            await db.query(
                `UPDATE producto p SET fabricante = u.fabricante
                   FROM unnest($1::varchar[], $2::varchar[]) AS u(num_parte, fabricante)
                  WHERE p.num_parte = u.num_parte AND p.fabricante IS NULL`,
                [lote.map((p) => p.num_parte), lote.map((p) => p.fabricante)]
            );
        }

        const crear = plan.webNuevos.filter((w) => !w.iddetalle);
        for (const lote of lotes(crear)) {
            await db.query(
                `INSERT INTO detalle (existencia, costo, aiva, precio, utilidad, idsucursal, num_parte, idlocalizacion)
                 SELECT 0, u.costo, u.aiva, u.precio, u.utilidad, $6, u.num_parte, $7
                   FROM unnest($1::real[], $2::real[], $3::real[], $4::real[], $5::varchar[]) AS u(costo, aiva, precio, utilidad, num_parte)`,
                [
                    lote.map((w) => w.costo), lote.map((w) => sinIva(w.precio)), lote.map((w) => w.precio),
                    lote.map((w) => utilidadDe(w.precio, w.costo)), lote.map((w) => w.num_parte), SUCURSAL_WEB, idLocalizacion,
                ]
            );
        }
        const cambiar = [
            ...plan.webNuevos.filter((w) => w.iddetalle),
            ...plan.ocultar.map((w) => ({ iddetalle: w.iddetalle, precio: 0, costo: null })),
        ];
        for (const lote of lotes(cambiar)) {
            await db.query(
                `UPDATE detalle d
                    SET precio = u.precio, aiva = u.aiva, costo = COALESCE(u.costo, d.costo),
                        utilidad = CASE WHEN COALESCE(u.costo, d.costo) > 0 THEN u.precio / (COALESCE(u.costo, d.costo) * 1.16) ELSE 0 END
                   FROM unnest($1::int[], $2::real[], $3::real[], $4::real[]) AS u(iddetalle, precio, aiva, costo)
                  WHERE d.iddetalle = u.iddetalle`,
                [lote.map((w) => w.iddetalle), lote.map((w) => w.precio), lote.map((w) => sinIva(w.precio)), lote.map((w) => w.costo)]
            );
        }

        for (const lote of lotes(plan.fotosQuitar)) {
            await db.query(
                `DELETE FROM imagenes i USING unnest($1::varchar[], $2::varchar[]) AS u(num_parte, ruta)
                  WHERE i.num_parte = u.num_parte AND i.ruta = u.ruta`,
                [lote.map((f) => f.num_parte), lote.map((f) => f.ruta)]
            );
        }
        for (const lote of lotes(plan.fotos)) {
            await db.query(
                `INSERT INTO imagenes (ruta, num_parte)
                 SELECT u.ruta, u.num_parte FROM unnest($1::varchar[], $2::varchar[], $3::int[]) AS u(ruta, num_parte, orden) ORDER BY u.orden`,
                [lote.map((f) => f.ruta), lote.map((f) => f.num_parte), lote.map((_, i) => i)]
            );
        }
        await escribirVehiculos(db, [...plan.vehiculos, ...plan.vehiculosPropios]);
        for (const lote of lotes(plan.canonicos)) {
            await db.query(
                `UPDATE producto_vehiculo v SET marca = u.marca, modelo = u.modelo
                   FROM unnest($1::varchar[], $2::int[], $3::varchar[], $4::varchar[]) AS u(num_parte, posicion, marca, modelo)
                  WHERE v.num_parte = u.num_parte AND v.posicion = u.posicion`,
                [lote.map((v) => v.num_parte), lote.map((v) => v.posicion), lote.map((v) => v.marca), lote.map((v) => v.modelo)]
            );
        }
        await db.query('COMMIT');
    } catch (error) {
        await db.query('ROLLBACK');
        throw error;
    }
    await db.query('ANALYZE producto; ANALYZE detalle; ANALYZE producto_vehiculo');
};

/* --------------------------------------------------------------- reporte */

const contar = (lista, campo) => {
    const m = new Map();
    lista.forEach((x) => m.set(x[campo], (m.get(x[campo]) || 0) + 1));
    return Object.fromEntries([...m].sort((a, b) => b[1] - a[1]));
};

const resumen = (plan, lista) => ({
    lista: plan.lista,
    renglonesEnLista: lista.length,
    productosNuevos: plan.nuevos.length,
    productosActualizados: plan.actualizar.length,
    yaEstabanEnRefautomex: plan.yaEstaban.length,
    codigoRepetidoConSufijo: plan.renombrados.length,
    renglonesWebNuevosOCambiados: plan.webNuevos.length,
    ocultosPorqueYaNoVienen: plan.ocultar.length,
    conFotoDeOptimo: new Set(plan.fotos.map((f) => f.num_parte)).size,
    fotosDeOtraPiezaQuitadas: new Set(plan.fotosQuitar.map((f) => f.num_parte)).size,
    conVehiculos: plan.vehiculos.length,
    propiosWebConVehiculosNuevos: plan.vehiculosPropios.length,
    vehiculosDeOptimoRenombrados: plan.canonicos.length,
    gruposFusionados: plan.gruposFusionados.map((g) => g.nombre),
    gruposRenombrados: plan.gruposRenombrados.map((g) => g.grupo),
    gruposNuevos: plan.gruposNuevos.map((g) => g.grupo),
    categoriasNuevas: plan.categoriasNuevas.length,
    marcasNuevas: plan.marcasNuevas,
    columnasNuevas: plan.columnasNuevas,
    porGrupo: contar([...plan.nuevos, ...plan.actualizar], 'idgrupo'),
});

const soloEsquema = async (db) => {
    await db.query('BEGIN');
    try {
        await db.query('SELECT pg_advisory_xact_lock($1)', [CANDADO]);
        for (const sql of ESQUEMA) await db.query(sql);
        const trigramas = await indiceDeBusqueda(db);
        await db.query('COMMIT');
        console.log(`Esquema listo (indice de trigramas: ${trigramas ? 'si' : 'no'}).`);
    } catch (error) {
        await db.query('ROLLBACK');
        throw error;
    }
};

const main = async () => {
    if (SOLO_ESQUEMA) {
        if (!APLICAR) {
            console.log('Con --solo-esquema --aplicar se crean columnas e indices.');
            return;
        }
        const db = new Client({ connectionString: urlDeBase() });
        await db.connect();
        try {
            await soloEsquema(db);
        } finally {
            await db.end();
        }
        return;
    }
    const lista = leerLista();
    const fotoDe = leerFotosOptimo();
    const db = new Client({ connectionString: urlDeBase() });
    await db.connect();
    try {
        const plan = await planear(db, lista, fotoDe);
        console.log(JSON.stringify(resumen(plan, lista), null, 2));
        if (REPORTE) writeFileSync(REPORTE, JSON.stringify(plan, null, 2));
        if (!APLICAR) {
            console.log('\nNo se escribio nada. Con --aplicar se escribe.');
            return;
        }
        const inicio = Date.now();
        await aplicar(db, plan);
        console.log(`\nListo: escrito en una transaccion (${Math.round((Date.now() - inicio) / 1000)} s).`);
    } finally {
        await db.end();
    }
};

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
