/**
 * Esquema de la base de refautomex (Postgres), para drizzle-kit.
 *
 * POR QUE EXISTE
 * El 2026-10-01 se perdio la base de produccion, y con ella el unico lugar
 * donde estaba definido el esquema: las tablas venian de MySQL y nunca
 * estuvieron en el codigo. Se reconstruyo desde los dumps de noviembre de 2024
 * mas lo que usan las consultas de src/app/api/refautomex (ver
 * infrastructure-terraform-appddata/resources/refautomex-2024). Con este
 * archivo una base vacia vuelve a tener la estructura completa con
 * `npm run db:pg:push`.
 *
 * Lo genero `drizzle-kit pull` contra produccion, con los nombres tal como
 * estan en la base (por eso conviven `idVenta` y `num_parte`). La app no lo
 * importa: sus consultas son SQL a mano en refautomex-db.js. Si una consulta
 * nueva necesita una columna, se agrega aqui y se aplica con
 * `npm run db:pg:push`.
 *
 * LLAVES FORANEAS
 * La copia desde MySQL solo trajo llaves primarias. Las foraneas (cada
 * `.references()`) y sus indices se agregaron despues, a partir de los joins
 * de las consultas. En una base con datos NO se crean con push: la base
 * reconstruida tiene renglones huerfanos y push fallaria. Primero
 * `npm run db:pg:llaves -- --aplicar` (ver scripts/db-pg-llaves.mjs), que las
 * crea NOT VALID y valida las que ya estan limpias; despues push solo agrega
 * los indices. En una base vacia push crea todo.
 *
 * Relaciones que existen pero NO son llave foranea, a proposito:
 *   - concepto.num_parte: los renglones comodin del ticket guardan 'NEW-1' o
 *     'SEMI-2', que no son productos.
 *   - producto.idelemento: la liga kit-producto es `elemento`; esta columna la
 *     duplicaria y cerraria un ciclo producto <-> elemento.
 *   - factura.folio: la factura apunta a su venta por idventa; el folio queda
 *     para buscarla.
 *   - cantidad: catalogo de valores para los selectores de existencia.
 *   - permiso_menu: una columna por perfil, que es usuario.categoria.
 *
 * `hydrate` NO va aqui: vive en la base de appddata (lib/hydrate/schema.pg.js).
 *
 * OJO con `db:pg:push`: aplica los cambios sin preguntar (solo pide
 * confirmacion si van a borrarse datos). Correrlo contra produccion es
 * aplicar en produccion.
 *
 * Diferencia fantasma conocida: cada push "aplica" `SET CACHE 1` sobre
 * idCantidad, idImagen e idVenta. Es un error de drizzle-kit al leer
 * secuencias con mayusculas en el nombre; la cache ya vale 1 y no cambia nada.
 */

import { sql } from 'drizzle-orm';
import {
  boolean, date, index, integer, numeric, pgTable, primaryKey, real, text, timestamp, uniqueIndex, varchar,
} from 'drizzle-orm/pg-core';

// No vino de `drizzle-kit pull`: los niveles de cada anaquel en Asignacion de
// productos ("A,B,C,ENC"). /patchShelfLevels la crea con el mismo DDL
// (TABLA_NIVELES en api/refautomex/[...path]/localizaciones.js) al guardar por
// primera vez. La llave es "<idsucursal>:<anaquel>".
export const anaquel_niveles = pgTable('anaquel_niveles', {
  id: varchar({ length: 20 }).primaryKey().notNull(),
  idsucursal: integer().notNull().references(() => sucursal.idsucursal, { onDelete: 'cascade' }),
  anaquel: varchar({ length: 2 }).notNull(),
  niveles: varchar({ length: 200 }).notNull(),
});

// No vino de `drizzle-kit pull`: es lo que cada usuario ya vio en la campana
// de avisos. lib/avisos.js la crea con el mismo DDL al marcar por primera vez.
export const aviso_visto = pgTable('aviso_visto', {
  id: varchar({ length: 80 }).primaryKey().notNull(),
  idusuario: integer().notNull().references(() => usuario.idusuario, { onDelete: 'cascade' }),
  clave: varchar({ length: 45 }).notNull(),
  firma: varchar({ length: 64 }).notNull(),
});

export const banco = pgTable('banco', {
  idbanco: integer().primaryKey().generatedByDefaultAsIdentity(),
  banco: varchar({ length: 100 }).notNull(),
});

// No vino de `drizzle-kit pull`: es el calendario de cada sucursal.
// /api/calendario la crea con el mismo DDL al guardar por primera vez. `fin` es
// el ultimo dia del evento, inclusivo.
export const calendario_evento = pgTable('calendario_evento', {
  id: varchar({ length: 40 }).primaryKey().notNull(),
  idsucursal: integer().notNull().references(() => sucursal.idsucursal, { onDelete: 'cascade' }),
  etiqueta: varchar({ length: 30 }).notNull(),
  titulo: varchar({ length: 120 }).notNull(),
  nota: varchar({ length: 500 }),
  inicio: date().notNull(),
  fin: date().notNull(),
  actualizado_por: integer().references(() => usuario.idusuario, { onDelete: 'set null' }),
  creado: timestamp({ precision: 3, mode: 'string' }).defaultNow().notNull(),
});

export const cantidad = pgTable('cantidad', {
  idCantidad: integer().primaryKey().generatedByDefaultAsIdentity(),
  cantidad: integer().notNull(),
});

export const categoria = pgTable('categoria', {
  idcategoria: integer().primaryKey().generatedByDefaultAsIdentity(),
  categoria: varchar({ length: 100 }).notNull(),
});

export const cfdi = pgTable('cfdi', {
  idcfdi: integer().primaryKey().notNull(),
  cfdi: varchar({ length: 100 }).notNull(),
});

export const cliente = pgTable('cliente', {
  idcliente: integer().primaryKey().generatedByDefaultAsIdentity(),
  email: varchar({ length: 100 }),
  nombre: varchar({ length: 150 }),
  telefono: varchar({ length: 45 }),
  rfc: varchar({ length: 80 }),
  domicilio: varchar({ length: 255 }),
});

// `idsucursal` no vino de `drizzle-kit pull`: la sucursal que recibe la compra
// (y a la que se le suma la existencia). COLUMNAS_COMPRAS en
// api/refautomex/[...path]/compras.js la agrega con el mismo DDL.
export const compra = pgTable('compra', {
  idcompra: integer().primaryKey().generatedByDefaultAsIdentity(),
  num_factura: varchar({ length: 100 }),
  fecha_compra: date(),
  fecha_pago: date(),
  total: real().default(0).notNull(),
  descuento_total: real().default(0).notNull(),
  subtotal: real().default(0).notNull(),
  neto_total: real().default(0).notNull(),
  status: text(),
  idproveedor: integer().references(() => proveedor.idproveedor),
  idpoliza: integer().references(() => poliza.idpoliza, { onDelete: 'set null' }),
  idsucursal: integer().references(() => sucursal.idsucursal),
}, (t) => [
  index('compra_idproveedor_idx').on(t.idproveedor),
]);

// idventa era varchar y guardaba dos cosas: el folio de la venta ('T0001', los
// de 2024) o su idVenta. db-pg-llaves cambia los folios por el id y la pasa a
// integer. num_parte no es llave: ver la cabecera.
export const concepto = pgTable('concepto', {
  idconcepto: integer().primaryKey().generatedByDefaultAsIdentity(),
  precio_venta: real().notNull(),
  monto_venta: real().notNull(),
  cantidad: integer().notNull(),
  num_parte: varchar({ length: 100 }).notNull(),
  idventa: integer().notNull().references(() => venta.idVenta),
  type: text().default('N').notNull(),
  concepto_comodin: varchar({ length: 150 }),
  pedido: text().default('E').notNull(),
}, (t) => [
  index('concepto_idventa_idx').on(t.idventa),
  index('concepto_num_parte_idx').on(t.num_parte),
]);

// Ventas > Cotizaciones. La crea lib/cotizaciones-db.js al guardar la primera
// (el despliegue no corre db:pg:push): las dos definiciones van iguales, con
// los CHECK de `estado`, `cantidad` y `precio` que alla se escriben a mano.
// El folio (COT-00012) sale del id; `idventa` es el ticket que la vendio.
export const cotizacion = pgTable('cotizacion', {
  idcotizacion: integer().primaryKey().generatedByDefaultAsIdentity(),
  idsucursal: integer().notNull().references(() => sucursal.idsucursal),
  idusuario: integer().references(() => usuario.idusuario, { onDelete: 'set null' }),
  cliente: varchar({ length: 120 }).notNull(),
  telefono: varchar({ length: 20 }),
  email: varchar({ length: 120 }),
  vehiculo: varchar({ length: 120 }),
  vin: varchar({ length: 17 }),
  notas: varchar({ length: 500 }),
  vigencia: date({ mode: 'string' }).notNull(),
  total: numeric({ precision: 12, scale: 2 }).notNull(),
  estado: varchar({ length: 12 }).default('abierta').notNull(),
  idventa: integer().references(() => venta.idVenta, { onDelete: 'set null' }),
  creado: timestamp({ precision: 3, withTimezone: true, mode: 'string' }).defaultNow().notNull(),
  actualizado: timestamp({ precision: 3, withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (t) => [
  index('cotizacion_sucursal_creado_idx').on(t.idsucursal, t.creado),
]);

// Un renglon: un producto (num_parte) o un concepto libre (num_parte nulo).
// Sin llave a `producto`: es historia.
export const cotizacion_concepto = pgTable('cotizacion_concepto', {
  idcotizacion: integer().notNull().references(() => cotizacion.idcotizacion, { onDelete: 'cascade' }),
  posicion: integer().notNull(),
  num_parte: varchar({ length: 100 }),
  descripcion: varchar({ length: 150 }).notNull(),
  cantidad: integer().notNull(),
  precio: numeric({ precision: 12, scale: 2 }).notNull(),
}, (t) => [
  primaryKey({ name: 'cotizacion_concepto_pk', columns: [t.idcotizacion, t.posicion] }),
]);

export const detalle = pgTable('detalle', {
  iddetalle: integer().primaryKey().generatedByDefaultAsIdentity(),
  existencia: integer().notNull(),
  costo: real().notNull(),
  aiva: real().notNull(),
  precio: real().notNull(),
  utilidad: real().notNull(),
  fecha_compra: date(),
  idsucursal: integer().notNull().references(() => sucursal.idsucursal),
  num_parte: varchar({ length: 100 }).notNull().references(() => producto.num_parte, { onUpdate: 'cascade' }),
  idlocalizacion: integer().notNull().references(() => localizacion.idlocalizacion),
}, (t) => [
  index('detalle_num_parte_idx').on(t.num_parte),
  index('detalle_idsucursal_idx').on(t.idsucursal),
  index('detalle_idlocalizacion_idx').on(t.idlocalizacion),
  // La tienda lee los renglones de WEB por producto (scripts/dapesa-importar.mjs).
  index('detalle_idsucursal_num_parte_idx').on(t.idsucursal, t.num_parte),
]);

// Los productos de un kit: tabla puente kit <-> producto.
export const elemento = pgTable('elemento', {
  idelemento: integer().primaryKey().generatedByDefaultAsIdentity(),
  idkit: integer().references(() => kit.idkit, { onDelete: 'cascade' }),
  num_parte: varchar({ length: 100 }).references(() => producto.num_parte, { onUpdate: 'cascade' }),
}, (t) => [
  index('elemento_idkit_idx').on(t.idkit),
  index('elemento_num_parte_idx').on(t.num_parte),
]);

export const factura = pgTable('factura', {
  idfactura: integer().primaryKey().generatedByDefaultAsIdentity(),
  folio: varchar({ length: 150 }),
  idventa: integer().references(() => venta.idVenta),
  idcfdi: integer().references(() => cfdi.idcfdi),
  idregimen: integer().references(() => regimen.idregimen),
  idusuario: integer().references(() => usuario.idusuario),
  idcliente: integer().references(() => cliente.idcliente),
  emitida: text().default('P').notNull(),
  // Datos fiscales tal como los escribio el cliente al pedirla (2026-10). Las
  // facturas anteriores no los tienen y getInvoices cae a usuario/cliente.
  nombre: varchar({ length: 150 }),
  rfc: varchar({ length: 20 }),
  email: varchar({ length: 100 }),
  telefono: varchar({ length: 45 }),
  domicilio: varchar({ length: 255 }),
  cp: varchar({ length: 10 }),
}, (t) => [
  index('factura_idventa_idx').on(t.idventa),
  index('factura_folio_idx').on(t.folio),
]);

export const grupo = pgTable('grupo', {
  idgrupo: integer().primaryKey().notNull(),
  grupo: varchar({ length: 45 }).notNull(),
});

// No vinieron de `drizzle-kit pull`: compras, pagos y ventas del sistema
// anterior (isaacodr_refautomex, 2020-05 a 2024-11), que el dump de 2024 de
// esta base no trae. Las usa Faltantes para saber que se vende y a quien se le
// compra. scripts/db-historial.mjs las crea con el mismo DDL y las llena desde
// el dump; nadie mas les escribe. Los ids son los del sistema anterior.
//
// Los dos sistemas convivieron de 2024-02 a 2024-11 y las ventas de `venta` de
// esas fechas tambien estan aqui, completas. El analisis toma el historial
// hasta su ultima fecha y las tablas vivas despues, para no contarlas dos veces.
export const historial_poliza = pgTable('historial_poliza', {
  idpoliza: integer().primaryKey().notNull(),
  fecha_poliza: date().notNull(),
  importe: real().notNull(),
  tipo: varchar({ length: 20 }).notNull(),
  idbanco: integer().references(() => banco.idbanco),
});

export const historial_compra = pgTable('historial_compra', {
  idcompra: integer().primaryKey().notNull(),
  num_factura: varchar({ length: 100 }).notNull(),
  fecha_compra: date().notNull(),
  fecha_pago: date(),
  total: real().notNull(),
  subtotal: real().notNull(),
  descuento_total: real().notNull(),
  neto_total: real().notNull(),
  idproveedor: integer().notNull().references(() => proveedor.idproveedor),
  idpoliza: integer().references(() => historial_poliza.idpoliza),
}, (t) => [
  index('historial_compra_idproveedor_idx').on(t.idproveedor),
]);

// costo_nuevo es el costo unitario ya con descuento; `descuento` es en pesos
// (el sistema anterior guardaba montos, no fracciones como `registro`).
// num_parte no es llave: hay refacciones de entonces que ya no estan en el catalogo.
export const historial_registro = pgTable('historial_registro', {
  idregistro: integer().primaryKey().notNull(),
  idcompra: integer().notNull().references(() => historial_compra.idcompra),
  num_parte: varchar({ length: 100 }).notNull(),
  existencia: integer().notNull(),
  cantidad: integer().notNull(),
  costo_anterior: real().notNull(),
  costo_nuevo: real().notNull(),
  descuento: real().notNull(),
  importe: real().notNull(),
  neto: real().notNull(),
}, (t) => [
  index('historial_registro_idcompra_idx').on(t.idcompra),
  index('historial_registro_num_parte_idx').on(t.num_parte),
]);

// Un renglon por producto vendido, solo de ventas activas. El sistema anterior
// era de una sola tienda: idsucursal es la sucursal a la que se atribuye.
export const historial_venta = pgTable('historial_venta', {
  idregistro: integer().primaryKey().notNull(),
  folio: varchar({ length: 100 }).notNull(),
  fecha: date().notNull(),
  num_parte: varchar({ length: 100 }).notNull(),
  cantidad: integer().notNull(),
  precio: real().notNull(),
  idsucursal: integer(),
}, (t) => [
  index('historial_venta_fecha_idx').on(t.fecha),
  index('historial_venta_num_parte_idx').on(t.num_parte),
]);

export const imagenes = pgTable('imagenes', {
  idImagen: integer().primaryKey().generatedByDefaultAsIdentity(),
  ruta: varchar({ length: 100 }).notNull(),
  num_parte: varchar({ length: 100 }).notNull()
    .references(() => producto.num_parte, { onUpdate: 'cascade', onDelete: 'cascade' }),
}, (t) => [
  index('imagenes_num_parte_idx').on(t.num_parte),
]);

export const kit = pgTable('kit', {
  idkit: integer().primaryKey().generatedByDefaultAsIdentity(),
  nombre: varchar({ length: 255 }),
  descripcion: text(),
  precio_total: numeric({ precision: 10, scale: 2 }),
});

export const localizacion = pgTable('localizacion', {
  idlocalizacion: integer().primaryKey().generatedByDefaultAsIdentity(),
  localizacion: varchar({ length: 45 }).notNull(),
});

export const marca = pgTable('marca', {
  idmarca: integer().primaryKey().generatedByDefaultAsIdentity(),
  marca: varchar({ length: 100 }).notNull(),
});

export const metodo = pgTable('metodo', {
  idmetodo: integer().primaryKey().notNull(),
  metodopago: varchar({ length: 45 }).notNull(),
});

// Un pedido por venta (newSale con isOrder). idventa tenia el mismo doble uso
// que concepto.idventa. idconcepto no lo escribe nadie.
export const pedidos = pgTable('pedidos', {
  idpedido: integer().primaryKey().generatedByDefaultAsIdentity(),
  idconcepto: integer().references(() => concepto.idconcepto, { onDelete: 'set null' }),
  idusuario: integer().references(() => usuario.idusuario),
  f_pedido: date().notNull(),
  f_entrega: date(),
  status: text().notNull(),
  email: varchar({ length: 100 }),
  telefono: varchar({ length: 45 }).notNull(),
  idventa: integer().references(() => venta.idVenta),
  nombre: varchar({ length: 150 }),
}, (t) => [
  index('pedidos_idventa_idx').on(t.idventa),
]);

// No vino de `drizzle-kit pull`: es de Permisos de perfil. /api/permisos-menu
// la crea con el mismo DDL al guardar por primera vez. Cada columna es el
// nivel del perfil (0 no, 1 lectura, 2 total; ver lib/permisos-menu.js).
export const permiso_menu = pgTable('permiso_menu', {
  modulo: varchar({ length: 45 }).primaryKey().notNull(),
  admin: integer().default(0).notNull(),
  empleado: integer().default(0).notNull(),
  supervisor: integer().default(0).notNull(),
});

// El pago de una o varias compras de un proveedor. `tipo` es la forma de pago
// (TRANSFERENCIA, EFECTIVO, CHEQUE, TARJETA). `referencia` no vino de
// `drizzle-kit pull`: el folio de la transferencia o el numero de cheque;
// COLUMNAS_COMPRAS en api/refautomex/[...path]/compras.js la agrega.
export const poliza = pgTable('poliza', {
  idpoliza: integer().primaryKey().generatedByDefaultAsIdentity(),
  fecha_poliza: date(),
  importe: real(),
  tipo: text(),
  idbanco: integer().references(() => banco.idbanco),
  referencia: varchar({ length: 60 }),
});

// `fabricante`, `origen` y `busqueda` no vinieron de `drizzle-kit pull`: los
// agrega scripts/dapesa-importar.mjs (con el mismo DDL). `fabricante` es la
// marca de la pieza (GATES, MONROE); `marca` (idmarca) es la del auto.
// `origen` = 'dapesa' marca lo que llego de la lista de precios de DAPESA.
// `busqueda` es el texto en minusculas sin acentos que busca la tienda, con
// indice de trigramas (pg_trgm).
export const producto = pgTable('producto', {
  num_parte: varchar({ length: 100 }).primaryKey().notNull(),
  status: text().notNull(),
  descripcion: varchar({ length: 100 }).notNull(),
  modelo: varchar({ length: 100 }),
  idgrupo: integer().notNull().references(() => grupo.idgrupo),
  idproveedor: integer().default(152).notNull().references(() => proveedor.idproveedor),
  idmarca: integer().references(() => marca.idmarca),
  idcategoria: integer().references(() => categoria.idcategoria),
  mod_ini: varchar({ length: 45 }),
  mod_fin: varchar({ length: 45 }),
  idelemento: integer(),
  fabricante: varchar({ length: 60 }),
  origen: varchar({ length: 20 }),
  busqueda: text().generatedAlwaysAs(sql`lower(translate(descripcion || ' ' || num_parte || ' ' || COALESCE(fabricante, ''), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun'))`),
}, (t) => [
  index('producto_origen_idx').on(t.origen),
  index('producto_busqueda_trgm_idx').using('gin', t.busqueda.op('gin_trgm_ops')),
]);

// No vino de `drizzle-kit pull`: los autos de cada pieza para el filtro de la
// tienda. La crean scripts/optimo-importar.mjs (compatibilidades de Optimo) y
// scripts/dapesa-importar.mjs (lo que dice la descripcion), con el mismo DDL.
// Marca y modelo con los nombres de vehiculos.js; desde/hasta null = cualquier anio.
export const producto_vehiculo = pgTable('producto_vehiculo', {
  num_parte: varchar({ length: 100 }).notNull().references(() => producto.num_parte, { onUpdate: 'cascade', onDelete: 'cascade' }),
  posicion: integer().notNull(),
  marca: varchar({ length: 40 }).notNull(),
  modelo: varchar({ length: 80 }).notNull(),
  variante: varchar({ length: 80 }),
  motor: varchar({ length: 80 }),
  desde: integer(),
  hasta: integer(),
}, (t) => [
  primaryKey({ columns: [t.num_parte, t.posicion], name: 'producto_vehiculo_pk' }),
  index('producto_vehiculo_marca_modelo_idx').on(t.marca, t.modelo),
]);

// Servicios > Promociones. La crea lib/promociones-db.js al guardar la primera
// (el despliegue no corre db:pg:push): las dos definiciones van iguales.
// `foto` es la llave relativa en S3 (promocion/<id>/...), como imagenes.ruta.
export const promocion = pgTable('promocion', {
  idpromocion: integer().primaryKey().generatedByDefaultAsIdentity(),
  titulo: varchar({ length: 120 }).notNull(),
  descripcion: varchar({ length: 500 }),
  foto: varchar({ length: 300 }),
  inicio: timestamp({ precision: 3, withTimezone: true, mode: 'string' }).notNull(),
  fin: timestamp({ precision: 3, withTimezone: true, mode: 'string' }).notNull(),
  activa: boolean().default(true).notNull(),
  creado_por: integer().references(() => usuario.idusuario, { onDelete: 'set null' }),
  actualizado_por: integer().references(() => usuario.idusuario, { onDelete: 'set null' }),
  creado: timestamp({ precision: 3, mode: 'string' }).defaultNow().notNull(),
  actualizado: timestamp({ precision: 3, mode: 'string' }).defaultNow().notNull(),
}, (t) => [
  index('promocion_vigencia_idx').on(t.inicio, t.fin),
]);

// El descuento de cada producto: `tipo` 'porcentaje' o 'precio' (fijo, con
// IVA). El precio de oferta se calcula al leer (lib/promociones.js).
export const promocion_producto = pgTable('promocion_producto', {
  idpromocion: integer().notNull().references(() => promocion.idpromocion, { onDelete: 'cascade' }),
  num_parte: varchar({ length: 100 }).notNull()
    .references(() => producto.num_parte, { onUpdate: 'cascade', onDelete: 'cascade' }),
  tipo: varchar({ length: 12 }).notNull(),
  valor: numeric({ precision: 10, scale: 2 }).notNull(),
}, (t) => [
  primaryKey({ name: 'promocion_producto_pk', columns: [t.idpromocion, t.num_parte] }),
  index('promocion_producto_num_parte_idx').on(t.num_parte),
]);

export const proveedor = pgTable('proveedor', {
  idproveedor: integer().primaryKey().generatedByDefaultAsIdentity(),
  empresa: varchar({ length: 100 }).notNull(),
  agente: varchar({ length: 200 }),
  descuento: real(),
  plazo_dias: integer().notNull(),
});

export const regimen = pgTable('regimen', {
  idregimen: integer().primaryKey().generatedByDefaultAsIdentity(),
  regimen: varchar({ length: 150 }).notNull(),
});

// Renglones de una compra. deleteCapture los borra antes que la compra, despues
// de devolver la existencia: por eso la llave no borra en cascada.
export const registro = pgTable('registro', {
  idregistro: integer().primaryKey().generatedByDefaultAsIdentity(),
  cantidad_solicitada: integer(),
  ultimo_costo: real(),
  costo_actual: real(),
  descuento_uno: real().default(0).notNull(),
  descuento_dos: real().default(0).notNull(),
  descuento_tres: real().default(0).notNull(),
  importe: real(),
  neto: real(),
  idcompra: integer().references(() => compra.idcompra),
  num_parte: varchar({ length: 100 }).references(() => producto.num_parte, { onUpdate: 'cascade' }),
}, (t) => [
  index('registro_idcompra_idx').on(t.idcompra),
  index('registro_num_parte_idx').on(t.num_parte),
]);

export const sucursal = pgTable('sucursal', {
  idsucursal: integer().primaryKey().generatedByDefaultAsIdentity(),
  sucursal: varchar({ length: 45 }).notNull(),
  telefono_uno: varchar({ length: 45 }),
  telefono_dos: varchar({ length: 45 }),
  whats_uno: varchar({ length: 45 }),
  whats_dos: varchar({ length: 45 }),
  direccion: varchar({ length: 255 }),
});

// No vino de `drizzle-kit pull`: el embudo de la tienda por dia de la Ciudad
// de Mexico (visitas, agregaron al carrito, abrieron el pago). /api/metricas
// la crea con el mismo DDL (lib/metricas-db.js) con la primera visita.
export const trafico_dia = pgTable('trafico_dia', {
  dia: date().primaryKey().notNull(),
  visitas: integer().default(0).notNull(),
  carrito: integer().default(0).notNull(),
  pago: integer().default(0).notNull(),
});

// `username` no vino de `drizzle-kit pull`: es el usuario para entrar sin el
// correo (lib/usuario-acceso.js), siempre en minusculas. /api/acceso crea la
// columna y su indice con el mismo DDL la primera vez que alguien lo guarda.
export const usuario = pgTable('usuario', {
  idusuario: integer().primaryKey().generatedByDefaultAsIdentity(),
  email: varchar({ length: 100 }).notNull(),
  cognitoid: varchar({ length: 150 }).notNull(),
  nombre: varchar({ length: 45 }).notNull(),
  apellido: varchar({ length: 45 }).notNull(),
  telefono: varchar({ length: 45 }).notNull(),
  f_nacimiento: date(),
  genero: text().notNull(),
  rfc: varchar({ length: 80 }).notNull(),
  domicilio: varchar({ length: 255 }).notNull(),
  categoria: varchar({ length: 45 }).notNull(),
  empleado: integer().notNull(),
  idsucursal: integer().references(() => sucursal.idsucursal, { onDelete: 'set null' }),
  username: varchar({ length: 30 }),
}, (t) => [
  uniqueIndex('usuario_username_unique').on(t.username),
]);

// No vinieron de `drizzle-kit pull`: vacaciones de los empleados.
// /api/vacaciones las crea con el mismo DDL al escribir por primera vez.
// `vacacion` es un renglon por dia tomado ("<idusuario>:<fecha>");
// `vacacion_dias`, los dias que le tocan por ano ("<idusuario>:<anio>").
export const vacacion = pgTable('vacacion', {
  id: varchar({ length: 30 }).primaryKey().notNull(),
  idusuario: integer().notNull().references(() => usuario.idusuario, { onDelete: 'cascade' }),
  fecha: date().notNull(),
});

export const vacacion_dias = pgTable('vacacion_dias', {
  id: varchar({ length: 20 }).primaryKey().notNull(),
  idusuario: integer().notNull().references(() => usuario.idusuario, { onDelete: 'cascade' }),
  anio: integer().notNull(),
  dias: integer().default(0).notNull(),
});

export const venta = pgTable('venta', {
  idVenta: integer().primaryKey().generatedByDefaultAsIdentity(),
  folio: varchar({ length: 150 }).notNull(),
  fecha_venta: date().notNull(),
  total_venta: real().notNull(),
  idusuario: integer().notNull().references(() => usuario.idusuario),
  status: text().notNull(),
  idmetodo: integer().default(1).notNull().references(() => metodo.idmetodo),
  nota: text(),
  idsucursal: integer().references(() => sucursal.idsucursal),
  tracking_web: varchar({ length: 150 }),
}, (t) => [
  index('venta_folio_idx').on(t.folio),
  index('venta_idusuario_idx').on(t.idusuario),
  index('venta_idsucursal_idx').on(t.idsucursal),
]);

// No vino de `drizzle-kit pull`: liga cada venta del sitio con su sesion de
// Stripe (Mis pedidos y la consulta por folio la leen para el avance).
// api/orders/pedidos.js la crea con el mismo DDL la primera vez. folio_pago es
// el folio P-... que vio el cliente al pagar, antes de existir la venta.
export const venta_stripe = pgTable('venta_stripe', {
  idventa: integer().primaryKey().notNull().references(() => venta.idVenta, { onDelete: 'cascade' }),
  session_id: varchar({ length: 255 }).notNull().unique(),
  folio_pago: varchar({ length: 30 }),
});
