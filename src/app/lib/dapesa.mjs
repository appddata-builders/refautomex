/**
 * La lista de precios de DAPESA (Distribuidora de Autopartes Pescador) en las
 * categorias de la tienda. La usa scripts/dapesa-importar.mjs; ztellarcar
 * tiene una copia igual en lib/dapesa.mjs para que las dos tiendas acomoden
 * cada pieza en el mismo lugar.
 *
 * DAPESA agrupa por "linea" (678, muchas repetidas con otro nombre: "SOPORTES
 * PARA MOTOR Y TRANSMISION" y "SOPORTE DE MOTOR Y TRANSMISION"). Cada linea
 * cae en una categoria (slug de ztellarcar) y una subcategoria. Las lineas que
 * no dicen que pieza es ("PRODUCTOS VARIOS", "MOTOR" de BRUCK...) se
 * clasifican por la descripcion.
 *
 * Las subcategorias son las de ztellarcar cuando ya existen (Amortiguadores,
 * Balatas...) para no repetir con otro nombre.
 */

/** Mayusculas sin acentos ni signos: "Suspensión y dirección" -> "SUSPENSION Y DIRECCION". */
export const plano = (texto) => String(texto ?? '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();

// [patron, categoria, subcategoria]. Gana la primera que coincide.
const r = (patron, slug, sub) => [new RegExp(patron), slug, sub];

/* Por descripcion: que pieza es. Tambien decide en las lineas genericas. */
const POR_DESCRIPCION = [
    // Abreviaturas de DAPESA: "CIL.MTRO.", "CIL.ESC.CLT.", "TERM.", "ESTAB.", "REP.CALIP.".
    r('\\bCIL\\w*\\b.*\\b(ESC|EMB\\w*|CLT|CLUTCH)\\b', 'clutch', 'Bombas de clutch'),
    r('\\bCIL\\w* (MTRO|MT|MAESTRO)\\b|\\bMTRO\\b', 'frenos', 'Bombas de freno'),
    r('\\b(CALIP\\w*|PIST\\w* REP\\w*|REP\\w* CAL\\w*)\\b', 'frenos', 'Calipers y repuestos'),
    r('\\b(AJUST\\w*|PURG\\w*)\\b.*\\b(BAL\\w*|FRENO)\\b|\\bPURGADOR', 'frenos', 'Repuestos de frenos'),
    r('\\b(ESTAB|ESTB)\\b', 'suspension', 'Estabilizadores'),
    r('\\bTERM\\b', 'direccion', 'Terminales'),
    r('\\bBIEL\\b', 'direccion', 'Bieletas'),
    r('\\b(PALANCA|PAL)\\b.*\\b(VELOC\\w*|SELEC\\w*|CAMBIOS)\\b', 'clutch', 'Palancas'),
    // Antes que "AMORTIGUADOR": los de cajuela y cofre son carroceria.
    r('\\bAMORT\\w*\\b.*\\b(CAJUELA|COFRE|PUERTA|MEDALLON|QUINTA PUERTA|PORTON)\\b', 'carroceria', 'Amortiguadores de cajuela y cofre'),
    r('\\bBASES? (DE |P |PARA )?AMORT', 'suspension', 'Bases de amortiguador'),
    r('\\b(AMORT\\w*|STRUT|SHOCK)\\b', 'suspension', 'Amortiguadores'),
    r('\\bHORQ\\w* (DE |P )?CLUTCH\\b', 'clutch', 'Horquillas de clutch'),
    r('\\bHORQ\\w*\\b', 'suspension', 'Horquillas'),
    r('\\bROT(ULA)?S?\\b(?!.*\\bDISTRIB)', 'suspension', 'Rótulas'),
    r('\\b(TORNILLOS? )?ESTABILIZ\\w*\\b|\\bBARRA ESTAB', 'suspension', 'Estabilizadores'),
    r('\\bBIELETA', 'direccion', 'Bieletas'),
    r('\\bMANGOS?\\b', 'suspension', 'Mangos'),
    r('\\bRESORTES?\\b', 'suspension', 'Resortes y bolsas de aire'),
    r('\\bTOPES?\\b', 'suspension', 'Gomas y topes'),
    r('\\bBUJES?\\b', 'suspension', 'Bujes'),
    r('\\b(CAJA|CREMALLERA|CREM)\\b.*\\bDIREC|\\bCREMALLERA\\b', 'direccion', 'Cajas de dirección'),
    r('\\bBOMBA\\w* (DE |P )?DIREC|\\bB DIR\\b', 'direccion', 'Bombas de dirección'),
    r('\\b(REP|REPUESTO|KIT REP\\w*)\\b.*\\bDIREC', 'direccion', 'Repuestos de dirección'),
    r('\\bESPIGAS?\\b', 'direccion', 'Espigas'),
    r('\\bTERMINAL\\w*\\b(?!.*\\bBATERIA)', 'direccion', 'Terminales'),
    r('\\bVARILLAS?\\b', 'direccion', 'Varillas'),
    r('\\b(BRAZO AUX|BRAZO PITMAN|PITMAN)\\b', 'direccion', 'Brazos auxiliares'),
    r('\\b(JUNTA HOMO\\w*|LADO RUEDA|LADO CAJA|TRIPOIDE)\\b', 'direccion', 'Juntas homocinéticas'),
    r('\\bCUBREPOLVO|\\bMACHETA|\\bBOOT\\b', 'direccion', 'Cubrepolvos'),
    r('\\bFLECHAS?\\b(?!.*\\bMANDO)', 'direccion', 'Flechas'),
    r('\\bCOPLES?\\b.*\\bDIREC', 'direccion', 'Coples de dirección'),

    r('\\bBALATAS?\\b|\\bPASTILLAS?\\b|\\bZAPATAS?\\b', 'frenos', 'Balatas'),
    r('\\b(DISCO|ROTOR)\\w* (DE |P )?FRENO|\\bROTOR\\b(?!.*\\bDISTRIB)', 'frenos', 'Discos de freno'),
    r('\\bTAMBOR', 'frenos', 'Tambores de freno'),
    r('\\b(CALIPER|MORDAZA|PISTON\\w* (DE |P |PARA )?(CALIPER|FRENO))', 'frenos', 'Calipers y repuestos'),
    r('\\bCIL\\w* (DE )?RUEDA\\b', 'frenos', 'Cilindros de rueda'),
    r('\\b(BOMBA|CIL\\w* MAESTRO)\\w*\\b.*\\b(EMBRAG|CLUTCH)', 'clutch', 'Bombas de clutch'),
    r('\\bCIL\\w* (ESCLAVO|CONCENTRICO)', 'clutch', 'Bombas de clutch'),
    r('\\b(BOMBA (DE |P )?FRENO|CIL\\w* MAESTRO)', 'frenos', 'Bombas de freno'),
    r('\\bBOOSTER', 'frenos', 'Boosters de freno'),
    r('\\bMANG\\w* (DE |P )?FRENO', 'frenos', 'Mangueras de freno'),
    r('\\bCHICOTE\\w* (DE |P )?(FRENO|MANO)\\b', 'frenos', 'Chicotes de freno'),
    r('\\bKIT\\w* (DE )?(CLUTCH|EMBRAG)|\\bCLUTCH\\b.*\\b(KIT|JGO|JUEGO)\\b', 'clutch', 'Kits de clutch'),
    r('\\bCOLLARIN', 'clutch', 'Collarines'),
    r('\\b(PLATO|DISCO)\\w* (DE |P )?(CLUTCH|EMBRAG)', 'clutch', 'Kits de clutch'),
    r('\\bCHICOTE\\w* (DE |P )?(CLUTCH|EMBRAG)', 'clutch', 'Chicotes de clutch'),
    r('\\bCHICOTE\\w* (DE |P )?(VELOC|SELECTOR|CAMBIOS)', 'clutch', 'Chicotes de velocidades'),

    r('\\bMAZAS?\\b', 'rodamientos', 'Mazas'),
    r('\\b(BALEROS?|RODAMIENTOS?)\\b', 'rodamientos', 'Baleros'),

    r('\\bFIL\\w* .*\\b(CABINA|POLEN|A C)\\b', 'filtros', 'Filtros de cabina'),
    r('\\bFIL\\w* .*\\b(ACEITE|ACE)\\b', 'filtros', 'Filtros de aceite'),
    r('\\bFIL\\w* .*\\b(AIRE)\\b', 'filtros', 'Filtros de aire'),
    r('\\bFIL\\w* .*\\b(GAS\\w*|COMB\\w*|DIESEL)\\b', 'filtros', 'Filtros de combustible'),
    r('\\bFIL\\w* .*\\b(TRANS\\w*)\\b', 'transmision', 'Transmisión automática'),

    r('\\bRADIADOR\\b(?!.*\\b(TAPON|MANG))', 'enfriamiento', 'Radiadores'),
    r('\\bBOMBA\\w* (DE |P )?AGUA', 'enfriamiento', 'Bombas de agua'),
    r('\\bFAN CLUTCH|\\bCLUTCH\\b.*\\bVENT', 'enfriamiento', 'Fan clutch'),
    r('\\b(MOTOVENT\\w*|VENTILADOR)', 'enfriamiento', 'Motoventiladores'),
    r('\\b(DEPOSITO|ANTICONG)', 'enfriamiento', 'Depósitos'),
    r('\\bTOMAS? (DE )?AGUA', 'enfriamiento', 'Tomas de agua'),
    r('\\bTERMOSTATO', 'enfriamiento', 'Termostatos'),
    r('\\bMANG\\w*\\b.*\\b(RADIADOR|SUP|INF|CALEF|AGUA|REFRIG)', 'enfriamiento', 'Mangueras de enfriamiento'),

    r('\\bFAROS?\\b.*\\bNIEBLA|\\bNIEBLA\\b', 'iluminacion', 'Faros de niebla y kits'),
    r('\\bFAROS?\\b', 'iluminacion', 'Faros'),
    r('\\bCALAVERA', 'iluminacion', 'Calaveras'),
    r('\\b(CUARTO|MICA|PLAFON|LUZ)\\b', 'iluminacion', 'Cuartos, micas y luces'),
    r('\\b(FOCOS?|BULBO H|HALOGENO|XENON|LED)\\b', 'iluminacion', 'Focos'),

    r('\\bESPEJO', 'carroceria', 'Espejos'),
    r('\\bF[A]?SCIA\\b|\\bFACIA', 'carroceria', 'Facias'),
    r('\\bCOFRE\\b', 'carroceria', 'Cofres'),
    r('\\bSALPICADERA', 'carroceria', 'Salpicaderas'),
    r('\\bPARRILLA', 'carroceria', 'Parrillas'),
    r('\\bREJILLA', 'carroceria', 'Rejillas'),
    r('\\b(MANIJA|CHAPA|CERRADURA)', 'carroceria', 'Manijas y cerraduras'),
    r('\\bDEFENSA', 'carroceria', 'Defensas'),
    r('\\bTOLVA', 'carroceria', 'Tolvas'),
    r('\\b(ELEVADOR|ELEVAVIDRIO|ALZADOR)', 'carroceria', 'Elevadores de cristal'),
    r('\\b(MOLDURA|EMBLEMA|GUARDAPOLVO)', 'carroceria', 'Molduras y emblemas'),
    r('\\bBISAGRA', 'carroceria', 'Bisagras'),
    r('\\bCHICOTE\\w* (DE |P )?(COFRE|CAJUELA|LIBERADOR|TAPA)', 'carroceria', 'Chicotes de cofre'),

    r('\\bJUNTA\\w* (DE |P )?CABEZA', 'motor', 'Juntas de cabeza'),
    r('\\bJUNTA\\w* .*\\bCARTER|\\bCARTER\\b', 'motor', 'Juntas de cárter'),
    r('\\bJUNTA\\w* .*\\b(MULT|ESCAPE|ADMISION)', 'motor', 'Juntas de múltiple'),
    r('\\b(JUNTA|EMPAQUE)\\w* .*\\bPUNTER|\\bTAPA (DE )?PUNTER', 'motor', 'Juntas de tapa de punterías'),
    r('\\b(JGO|JUEGO|MEDIO)\\b.*\\b(COMP|JUNTAS|MOTOR)|\\bJUNTAS?\\b', 'motor', 'Juntas de motor'),
    r('\\bSOPORTE\\w*\\b.*\\b(MOTOR|TRANS\\w*|CAJA|TORSION)', 'motor', 'Soportes de motor'),
    r('\\b(KIT|CADENA)\\w* (DE )?(DIST\\w*|TIEMPO)|\\bBANDA\\w* (DE )?(TIEMPO|DIST\\w*)|\\bBANDA DENT', 'motor', 'Kits de distribución'),
    r('\\bBANDAS?\\b', 'motor', 'Bandas'),
    r('\\b(TENSOR|POLEA)', 'motor', 'Tensores y poleas'),
    r('\\bBOMBA\\w* (DE |P )?ACEITE', 'motor', 'Bombas de aceite'),
    r('\\bBOMBA\\w* (DE |P )?(GAS\\w*|COMB\\w*)|\\bFLOTADOR', 'motor', 'Bombas de gasolina'),
    r('\\b(INYECTOR|INY|CUERPO\\w* (DE )?ACEL|CARBURADOR|CARB|FUEL INJ|REGULADOR (DE )?PRESION)', 'motor', 'Inyección y carburación'),
    r('\\b(VALV\\w* )?(EGR|PCV|IAC|CANISTER)\\b', 'motor', 'Control de emisiones'),
    r('\\b(RETEN|RETENES|SELLO)', 'motor', 'Retenes'),
    r('\\bANILLOS?\\b', 'motor', 'Anillos'),
    r('\\bPISTON', 'motor', 'Pistones'),
    r('\\b(METALES?|COJINETE)', 'motor', 'Metales y cojinetes'),
    r('\\b(VALVULA|GUIA)\\w*\\b', 'motor', 'Válvulas y guías'),
    r('\\bARBOL\\w* (DE )?LEVAS', 'motor', 'Árboles de levas'),
    r('\\b(PUNTERIA|BALANCIN)', 'motor', 'Punterías y balancines'),
    r('\\bCAMISA', 'motor', 'Camisas'),
    r('\\bCHICOTE\\w* (DE |P )?ACEL', 'motor', 'Chicotes de acelerador'),
    r('\\b(TAPA|TAPAS) (DE )?(CADENA|DISTRIB)', 'motor', 'Tapas de distribución'),
    r('\\b(TAPON|TAPA)\\b.*\\b(RADIADOR|DEPOSITO)', 'enfriamiento', 'Tapones'),

    r('\\bSENSOR\\w* .*\\b(OXIGENO|O2|LAMBDA)\\b|\\bSONDA LAMBDA', 'electrico', 'Sensores de oxígeno'),
    r('\\b(SENSOR|SENS|BULBO|MAF|MAP|TPS)\\b', 'electrico', 'Sensores'),
    r('\\bCABLES?\\b.*\\bBUJ', 'electrico', 'Cables de bujía'),
    r('\\bBUJ\\w*\\b', 'electrico', 'Bujías'),
    r('\\b(BOBINA|MODULO)', 'electrico', 'Bobinas y módulos'),
    r('\\b(MARCHA|ARRANQUE|IMPULSOR|ALTERNADOR|REGULADOR)\\b', 'electrico', 'Marchas y alternadores'),
    r('\\b(DISTRIBUIDOR|TAPA DISTRIB|ROTOR DISTRIB|PLATINO|CONDENSADOR)', 'electrico', 'Distribuidores'),
    r('\\b(INTERRUPTOR|SWITCH|SOLENOIDE|ACTUADOR|RELEVADOR|RELAY|FLASHER|CONMUTADOR)', 'electrico', 'Interruptores y relevadores'),
    r('\\b(CLAXON|BOCINA)', 'electrico', 'Claxon'),
    r('\\bMOTOR\\w* (DE |P )?(LIMPIA|ELEVA|VENTILA)', 'electrico', 'Motores eléctricos'),

    r('\\bCRUCETA', 'transmision', 'Crucetas'),
    r('\\bYUGO', 'transmision', 'Yugos'),
    r('\\bCARDAN', 'transmision', 'Cardanes y soportes'),
    r('\\b(SEMIEJE|PALIER|FLECHA (DE )?MANDO)', 'transmision', 'Semiejes y flechas de mando'),
    r('\\b(CORONA|SATELITE|PLANETARIO|DIFERENCIAL)', 'transmision', 'Diferencial'),
    r('\\b(ENGRANE|SINCRO|PIÑON|PINON)', 'transmision', 'Engranes y sincronizadores'),
    r('\\bCHICOTE\\w* (DE |P )?VELOCIMETRO', 'transmision', 'Chicotes de velocímetro'),

    r('\\bPLUMAS?\\b|\\bLIMPIAPARABRISAS', 'accesorios', 'Plumas limpiaparabrisas'),
    r('\\b(TAPON|TAPONES)\\b', 'accesorios', 'Tapones'),
    r('\\bCHICOTE', 'accesorios', 'Chicotes varios'),
    r('\\b(CLUTCH|EMBRAGUE)\\b', 'clutch', 'Partes de clutch'),
    r('\\b(GATO|DADOS?|LLAVES?|PINZAS?|DESARMADOR\\w*|MARTILLO|EXTRACTOR|HERRAMIENTA\\w*|MULTIMETRO|PISTOLA|LANZA|HIDROLAVADORA|MATRACA|CALIBRADOR)\\b', 'accesorios', 'Herramientas'),
    r('\\b(TORNILLO\\w*|TORN|TUERCAS?|PERNOS?|SEGUROS?|BIRLOS?|ARANDELAS?|RONDANAS?|GRAPAS?|CLIPS?|PIJAS?)\\b', 'accesorios', 'Tornillería y sujetadores'),
];

/* Por linea: la mayoria de las lineas ya dicen que pieza es. */
const POR_LINEA = [
    r('^(3 EN UNO|WD 40|AFLOJA|ADHESIVO|SELLADOR|SILICON|CERA|POLISH|SHAMPOO|RELLENADOR|COSMETICOS|ESMERILES|DESENGR|PRODUCTOS (PARA|ESTETICA)|PROD PARA|RESTAURADOR|GRASAS|SOLDADURAS|ANTICONGELANTES|LIQUIDOS? DE FRENOS|PLASTIGAGE|SILICON PLASTIGAGE)', 'accesorios', 'Químicos y lubricantes'),
    r('^(AROMATIZANTE|LITTLETREES)', 'accesorios', 'Aromatizantes'),
    r('^HERRAMIENTAS', 'accesorios', 'Herramientas'),
    r('^(ABRAZADERA|CINCHOS|CONECTORES|ARANDELAS$)', 'accesorios', 'Tornillería y sujetadores'),
    r('^TAPON DE RIN', 'accesorios', 'Tapones de rin'),
    r('^(TERMINALES DE (BATERIA|COBRE)|CABLE ACUMULADOR|CABLE DE INSTALACION|CABLE LAQUEADO|CABLEADO|TER MEX)', 'electrico', 'Cables y terminales'),
    r('^PLUMAS', 'accesorios', 'Plumas limpiaparabrisas'),
    r('^(ESTERILIZADOR|ECUALIZADOR|CAMARAS|MARCADORES|TACOMETROS|INDICADORES DE TABLEROS)', 'accesorios', 'Accesorios de cabina'),

    r('^(HIDRAULICA|ACCESORIOS PARA ROTOCHAMBER|ROTOCHAMBER)', 'industrial', 'Hidráulica'),
    r('^(MANGUERAS INDUSTRIALES|BANDAS Y MANGUERAS INDUSTRIALES|MANG ADS2)', 'industrial', 'Mangueras industriales'),
    r('^BANDAS (HI POWER|USA SERVICIO PESADO)', 'industrial', 'Bandas industriales'),
    r('^(SP QUINTA RUEDA|SP SOPORTES PARA CABINA|SP PARTES PARA COFRE)', 'industrial', 'Servicio pesado'),

    r('^(AMORTIGUADOR|AMORTIGUADORES)', 'suspension', 'Amortiguadores'),
    r('^(BASE AMORTIGUADOR|BASES|KITS BASE DE AMORTIGUADOR|BALEROS BASES AMORTIGUADOR|MONTURA CARTUCHO)', 'suspension', 'Bases de amortiguador'),
    r('^(HORQUILLA|HORQUILLAS$)', 'suspension', 'Horquillas'),
    r('^ROTULAS', 'suspension', 'Rótulas'),
    r('^(TORNILLO ESTABILIZADOR|TORNILLOS ESTABILIZADORES|GOMAS PARA BARRA ESTABILIZADORA|BARRAS TENSORAS)', 'suspension', 'Estabilizadores'),
    r('^(BUJES|SP BUJES GRANADAS|BUJES DE SUSPENSION|POLIURETANO)', 'suspension', 'Bujes'),
    r('^(GOMAS$|GOMAS PARA (AMORTIGUADOR|SUSPENSION|TIRANTES)|TOPES DE SUSPENSION|GOMAS TIRANTES|TIRANTES|SP SOPORTES PARA SUSPENSION|AUMENTOS DE RESORTES|COPLES Y GALLETAS|SP GOMAS)', 'suspension', 'Gomas y topes'),
    r('^(RESORTES|SP BOLSAS DE AIRE|BOLSAS DE AIRE)', 'suspension', 'Resortes y bolsas de aire'),
    r('^(BRAZOS?|TORNILLOS$)', 'suspension', 'Brazos y gomas'),

    r('^(TERMINAL|TERMINALES$)', 'direccion', 'Terminales'),
    r('^TERMINALES Y BIELETAS', 'direccion', 'Bieletas'),
    r('^(VARILLAS|BARRA SEGUIDORA)', 'direccion', 'Varillas'),
    r('^(BRAZO AUXILIAR|BRAZOS AUXILIARES|BRAZO PITMAN)', 'direccion', 'Brazos auxiliares'),
    r('^(BOMBA DIRECCION|REPUESTOS DE DIRECCION|PARTES PARA DIRECCION|JGO EMPAQUES P DIRECCION|CAMPANA DE DIRECCION|TAPA DE DIRECCION|SP PERNOS|PERNOS DE MANGO)', 'direccion', 'Repuestos de dirección'),
    r('^(JUNTA LADO RUEDA|ESPIGA LADO RUEDA|TRIPOIDES|FLECHAS COMPLETAS)', 'direccion', 'Juntas homocinéticas'),
    r('^(CUBREPOLVO|MACHETAS|RACK AND PINION)', 'direccion', 'Cubrepolvos'),
    r('^(GOMAS PARA CAJA DE DIRECCION)', 'direccion', 'Coples de dirección'),

    r('^(MAZAS|KITS PARA RUEDA|TAPAS CUBOS)', 'rodamientos', 'Mazas'),
    r('^(BALERO|BALEROS|RODAMIENTO(S)?($| CONICOS| DE HILERAS| INTEGRADOS)|VARIOS BALEROS|KITS POPULARES)', 'rodamientos', 'Baleros'),

    r('^(BALATA|BALATAS|BA BALATA|FM BALATA)', 'frenos', 'Balatas'),
    r('^(DISCOS Y TAMBORES|ROTORES Y TAMBORES)', 'frenos', 'Discos de freno'),
    r('^(KITS DE FRENOS Y CALIPER|PISTON FRENO|PISTONES PARA CALIPER|REPUESTO FRENO DE DISCO|KIT PISTON)', 'frenos', 'Calipers y repuestos'),
    r('^(CILINDRO DE RUEDA|CILINDROS DE RUEDA|REPUESTO CILINDRO DE RUEDA|PISTON CILINDRO DE RUEDA|GOMA RUEDA FRENO|GOMAS FRENOS)', 'frenos', 'Cilindros de rueda'),
    r('^(CILINDROS MAESTROS DE FRENO)', 'frenos', 'Bombas de freno'),
    r('^(MANGUERAS DE FRENO|TUBOS P FRENOS)', 'frenos', 'Mangueras de freno'),
    r('^CHICOTE FRENO', 'frenos', 'Chicotes de freno'),
    r('^(FRENOS HIDRAULICOS|SISTEMA DE FRENOS ABS|SWITCH DE FRENO)', 'frenos', 'Calipers y repuestos'),

    r('^(KIT CLUTCH|KIT DE CLUTCH|KITS DE CLUTCH|CUBIERTAS Y DISCOS DE CLUTCH)', 'clutch', 'Kits de clutch'),
    r('^(COLLARIN|COLLARINES|BCA COLLARINES|RODAMIENTO COLLARIN)', 'clutch', 'Collarines'),
    r('^(CILINDROS HIDRAULICOS DE EMBRAGUE|CILINDROS ESCLAVOS|CILINDRO ESCLAVO|CILINDROS CONCENTRICOS|CILINDROS MAESTROS DE EMBRAGUE|CILINDRO MAESTRO Y CILINDRO ESCLAVO|REPUESTO CIL MAESTRO CLUTCH|CONTROL HIDRAULICO|MANGUERAS FLEXIBLES|PARTES PARA SISTEMA DE EMBRAGUE)', 'clutch', 'Bombas de clutch'),
    r('^HORQUILLAS DE CLUTCH', 'clutch', 'Horquillas de clutch'),
    r('^CHICOTE EMBRAGUE', 'clutch', 'Chicotes de clutch'),
    r('^(CHICOTE SELECTOR|SP BUJES Y FUELLES PARA PALANCA|FUELLES DE PALANCA|CONJUNTO PALANCA)', 'clutch', 'Chicotes de velocidades'),

    r('^(FILTRO PARA ACEITE|FILTROS? DE ACEITE|FILTROS PARA ACEITE)', 'filtros', 'Filtros de aceite'),
    r('^(FILTRO PARA AIRE|FILTROS DE AIRE|FILTROS PARA AIRE)', 'filtros', 'Filtros de aire'),
    r('^(FILTRO PARA CABINA|FILTROS DE CABINA)', 'filtros', 'Filtros de cabina'),
    r('^(FILTRO PARA COMBUSTIBLE|FILTROS DE COMBUSTIBLE|FILTROS DE GASOLINA|FILTROS Y FLOTADORES)', 'filtros', 'Filtros de combustible'),
    r('^(FILTRO PARA SISTEMA ENFRIAMIENTO|FILTROS AGRICOLAS)', 'filtros', 'Filtros de servicio pesado'),

    r('^RADIADORES', 'enfriamiento', 'Radiadores'),
    r('^(BOMBA DE AGUA|BOMBAS DE AGUA|BOMB AGUA)', 'enfriamiento', 'Bombas de agua'),
    r('^(FAN CLUTCH|CLUTCH DEL VENTILADOR|SOPORTE POLEA DE VENTILACION|SEPARADOR VENTILADOR)', 'enfriamiento', 'Fan clutch'),
    r('^(MOTOR PARA VENTILADOR|MOTORES PARA VENTILADOR|MOTOVENTILADOR|VENTILADOR)', 'enfriamiento', 'Motoventiladores'),
    r('^(DEPOSITOS)', 'enfriamiento', 'Depósitos'),
    r('^TOMAS DE AGUA', 'enfriamiento', 'Tomas de agua'),
    r('^(TERMOSTATO|TERMOSTATOS)', 'enfriamiento', 'Termostatos'),
    r('^(MANGUERAS CH MOLDEADAS|MANG GASOLINA RADIADOR|MANG VF|TUBOS PARA REFRIGERANTE|SP CODOS COPLES MANGUERAS|SP ENFRIAMIENTO)', 'enfriamiento', 'Mangueras de enfriamiento'),
    r('^(TAPON$|TAPONES|TAPONES DE GASOLINA)', 'enfriamiento', 'Tapones'),
    r('^(ENFRIADORES DE ACEITE|AIRE ACONDICIONADO)', 'enfriamiento', 'Enfriadores de aceite'),
    r('^(BULBOS|SENSOR TEMPERATURA BULBO|SENSORES DE TEMPERATURA REFRIGERANTE|SENSOR TEMP DEL REFRIGERANTE|SENSOR DE TEMPERATURA DEL MOTOR)', 'enfriamiento', 'Bulbos y sensores de temperatura'),

    r('^(FOCO|FOCOS|LAMPARA|UNIDAD SELLADA|BARRAS|TIRA LED|FARO$|FAROS$)', 'iluminacion', 'Focos'),
    r('^(ILUMINACION)', 'iluminacion', 'Cuartos, micas y luces'),

    r('^(JUNTAS DE CABEZA|TORNILLOS PARA CABEZA)', 'motor', 'Juntas de cabeza'),
    r('^JUNTAS DE CARTER', 'motor', 'Juntas de cárter'),
    r('^(JUNTAS DE PUNTERIAS)', 'motor', 'Juntas de tapa de punterías'),
    r('^(MULTIPLES Y ESCAPE)', 'motor', 'Juntas de múltiple'),
    r('^(JUEGO COMPLETO|JUEGOS COMPLETOS|MEDIO JUEGO|MEDIOS JUEGOS|JUNTAS|JUEGO SELLOS|DISTRIBUCION COLILLAS|JUEGO DISTRIBUIDOR)', 'motor', 'Juntas de motor'),
    r('^(SOPORTE DE MOTOR|SOPORTES PARA MOTOR|SP SOPORTES PARA MOTOR|REPUESTOS DE SOPORTE DE MOTOR|SOPORTES DE TORSION|SOPORTES ESPECIALES)', 'motor', 'Soportes de motor'),
    r('^(KIT BANDA DE DISTRIBUCION|KIT CADENA|KIT DE DISTRIBUCION|KITS DE DISTRIBUCION|KITS DE COPONENTES|CADENAS DE DISTRIBUCION|SPROCKETS|BANDAS DE TIEMPO|BANDA TIEMPO|BANDA DENTADA|BANDAS VULCO)', 'motor', 'Kits de distribución'),
    r('^(BANDA SERPENTIN|BANDAS MICRO V|BANDA G FORCE|HERRAMIENTAS P BANDAS)', 'motor', 'Bandas'),
    r('^(POLEA|POLEAS|TENSOR|TENSORES)', 'motor', 'Tensores y poleas'),
    r('^(BOMBA DE ACEITE|BOMBAS DE ACEITE|VALVULA DE CONTROL DE ACEITE)', 'motor', 'Bombas de aceite'),
    r('^(BOMBA PARA GASOLINA|BOMBAS DE GASOLINA|BOMBAS ELECTROMECANICAS|FLOTADORES|ENSAMBLES FLOTAMEX|VALVULA DE TANQUE)', 'motor', 'Bombas de gasolina'),
    r('^(INYECT|INYECTORES|FUEL INJECTION|VARIOS FUEL INJECTION|CUERPO DE ACELERACION|CUERPOS DE ACELERACION|REGULADOR DE PRESION|REGULADORES DE PESION|REPTOS P INYECCION|REPUESTOS PARA INYECTORES|ARNESES CONECTORES PARA INYECTORES|BOMBAS DE INYECCION|TUBOS DE INYECCION|CARBURADOR|CARBURADORES|REPUESTOS PARA CARBURADOR|PARTES SUELTAS DE CARBURACION|BASE DE CARBURADOR|VALVULAS ECONOMIZADORAS|PEDALES DE ACELERADOR|ENTREGA DE AIRE Y COMBUSTIBLE|CONTROL DE AIRE)', 'motor', 'Inyección y carburación'),
    r('^(CONTROL DE EMISIONES|VALV DE RECIRCULACION|VALVULA SOLEN PARA SISTEMA EGR|VALVULAS P C V|VALVULA PCV|VALVULA IAC|VALVULAS IAC|VAL CONTR AIRE|JUNTAS P VALV|SENS DE POSICION DE VALVULA EGR|VALVULAS V V T)', 'motor', 'Control de emisiones'),
    r('^(RETEN|RETENES|SELLOS DE ACEITE)', 'motor', 'Retenes'),
    r('^(ANILLO PARA MOTOR|ANILLOS PARA)', 'motor', 'Anillos'),
    r('^(PISTONES|CONJUNTOS A GASOLINA|PERNOS GASOLINA)', 'motor', 'Pistones'),
    r('^(METALES|COJINETES|ARANDELAS DE EMPUJE|BUJES DE ARBOL DE LEVAS|BUJES PARA ARBOL DE LEVAS|BUJES DE BIELA|BUJE PARA CABEZA)', 'motor', 'Metales y cojinetes'),
    r('^(VALVULAS GASOLINA|GUIAS PARA VALVULAS)', 'motor', 'Válvulas y guías'),
    r('^(ARBOL DE LEVAS|ARBOLES DE LEVAS|KITS DE ARBOL DE LEVAS)', 'motor', 'Árboles de levas'),
    r('^(PUNTERIAS|BALANCINES)', 'motor', 'Punterías y balancines'),
    r('^(CAMISAS|CABEZAS DE ALUMINIO|CARTER DE MOTOR|VOLANTES PARA MOTOR|POLEAS Y CONTRAPESOS)', 'motor', 'Partes de motor'),
    r('^CHICOTE (ACELERADOR|PARO DE MOTOR)', 'motor', 'Chicotes de acelerador'),
    r('^(TAPA DE CADENA|TAPAS DE DISTRIBUCION|TAPAS DE DISTRUBUCION)', 'motor', 'Tapas de distribución'),
    r('^(MISCEL P COMPRESOR)', 'motor', 'Partes de motor'),

    r('^(SENSORES DE OXIGENO)', 'electrico', 'Sensores de oxígeno'),
    r('^(SENS|SENSOR|SENSORES|PLACAS MAGNETICAS|MAGNETO PICKUP|INDICADORES DE FLUJO)', 'electrico', 'Sensores'),
    r('^(CABLES PARA BUJIA|CABLES DE BUJIA|CAPUCHONES)', 'electrico', 'Cables de bujía'),
    r('^BUJIAS', 'electrico', 'Bujías'),
    r('^(BOBINAS|MODULO|MODULOS|RESISTENCIAS)', 'electrico', 'Bobinas y módulos'),
    r('^(ALTERNADOR|MARCHAS|IMPULSORES DE MARCHA|SATELITES PARA MARCHA|VARIOS ALTERNADOR|VARIOS MARCHA|ARMADURAS|CAMPOS|CARBONES|ESTATORES|PLACAS PORTACARBON|PORTACARBON|RECTIFICADOR|REGULADOR|PIÑONES|PINONES|TAPA MARCHA|COMPONENTES GENERADOR|MOTORES PEQUEÑOS|MOTORES PEQUENOS)', 'electrico', 'Marchas y alternadores'),
    r('^(DISTRIBUIDORES|TAPAS PARA DISTRIBUIDOR|ROTORES PARA DISTRIBUIDOR|ROTOR DE DISTRIBUIDOR|ROTOR$|PLATINOS|AVANCE CABLES|COMPONENTES DISTRIBUIDOR|KITS DE TAPA Y ROTOR)', 'electrico', 'Distribuidores'),
    r('^(INTERRUPTOR|RELAY|RELEVADOR|RELEVADORES|FLASHERS|SOLENOIDE|SOLENOIDES|SWITCH DE LUZ|CAMBIO DE LUZ|CHAPA CAJ|CONECTOR Y SOCKET|SOCKET|EST TERM|MOTORES DE CONTROL|MODULO DE CONTROL)', 'electrico', 'Interruptores y relevadores'),
    r('^(CLAXON|BOCINAS)', 'electrico', 'Claxon'),
    r('^(IGNICION|IGNICIÓN)', 'electrico', 'Bobinas y módulos'),
    r('^(MOTOR LIMPIAPARABRISAS)', 'electrico', 'Motores eléctricos'),

    r('^(CRUCETAS)', 'transmision', 'Crucetas'),
    r('^(YUGO|YUGOS)', 'transmision', 'Yugos'),
    r('^(CARDANES|PARTES PARA FLECHA CARDAN|SOPORTE BARRA CARDAN|SOPORTE CARDAN|SOPORTES PARA CARDAN|SP GOMAS Y SOPORTES CARDAN|GOMAS PARA CARDAN|LAINAS)', 'transmision', 'Cardanes y soportes'),
    r('^(SEMIEJES|ETRAC SEMIEJES|FLECHA DE MANDO|FLECHAS DE MANDO|FLECHA LATERAL|FLECHAS$|BALERO FLECHA)', 'transmision', 'Semiejes y flechas de mando'),
    r('^(KIT CORONA|KIT SATELITE|PORTA|PORTAENGRANE|PARTES PARA EJE TRASERO|TRANSMISION FLECHA Y DIREFENCIAL|JUNTAS P DIFERENCIAL)', 'transmision', 'Diferencial'),
    r('^(ENGRANES|ANILLO SINCRONIZADOR|CONJUNTO DE SINCRO|CONJ HORQUILLAS|COMPONENTES DE TRANSMISION|RETEN BALERO DELANTERO|JUEGO DE REPARCION|PARTES MISCELANEOS)', 'transmision', 'Engranes y sincronizadores'),
    r('^(AROS DENTADOS|FILTROS DE EMPAQUE TRANS|FILTROS DE TRANSMISION|SUPER KITS DE TRANSMISION)', 'transmision', 'Transmisión automática'),
    r('^CHICOTE VELOCIMETRO', 'transmision', 'Chicotes de velocímetro'),
    r('^CHICOTE (LIBERADOR)', 'carroceria', 'Chicotes de cofre'),
    r('^(CHAPAS MANIJAS)', 'carroceria', 'Manijas y cerraduras'),
    r('^CHICOTE', 'accesorios', 'Chicotes varios'),
    r('^(TAPON DE RIN)', 'accesorios', 'Tapones de rin'),
    r('^(GOMAS SUJETADORAS DE ESCAPE|PARTES FRENO ESCAPE|SOE MATERIAL|GOMA PARA GATO|GOMAS PARA CASETA|OTROS PRODUCTOS|VARIOS|KITS VARIOS|MISCELANEOS|KIT DE HERRAJES|ABRAZADERAS Y TORNILLOS)', null, null),
];

// Lineas que no dicen que pieza es: se clasifican por la descripcion, y si
// tampoco dice, caen en la categoria de la linea.
const GENERICAS = [
    [/^CILINDRO MAESTRO DE FRENO Y DE EMBRAGUE/, 'frenos', 'Bombas de freno'],
    [/^PRODUCTOS MIKEL/, 'accesorios', 'Herramientas'],
    [/^(PRODUCTOS VARIOS|PARTES AUTOMOTRICES|PRODUCTOS MIKEL|PRODUCTOS EUROPEOS|REF AUTOMOTRICES|PRODUCTOS OSK|VARIOS|MISCELANEOS|OTROS PRODUCTOS|VARIOS OTROS|KITS VARIOS|PARTES MISCELANEOS)/, 'accesorios', 'Varios'],
    [/^(HO SUSPENSION|SUSPENSION Y DIRECCION|PARTES PARA SUSPENS|MISCELANEOS P SUSPENSION)/, 'suspension', 'Partes de suspensión'],
    [/^MOTOR$/, 'motor', 'Partes de motor'],
    [/^ELECTRICO$/, 'electrico', 'Partes eléctricas'],
    [/^COLISION E INTERIORES/, 'carroceria', 'Colisión e interiores'],
    [/^FRENOS Y CLUTCH/, 'frenos', 'Repuestos de frenos'],
    [/^(MONROE DESCONTINUADOS|SEALEDPOWER DESCONTINUADOS|RETENES DESCONTINUADOS|LITTLETREES DESCONTINUADOS)/, 'accesorios', 'Varios'],
];

const primera = (reglas, texto) => reglas.find(([patron]) => patron.test(texto));

/**
 * { slug, subcategoria } de una pieza de DAPESA. `slug` es la categoria de
 * ztellarcar (CATEGORIAS_TIENDA en refautomex).
 */
export const clasificarDapesa = ({ linea, descripcion }) => {
    const l = plano(linea);
    const d = plano(descripcion);
    const generica = GENERICAS.find(([patron]) => patron.test(l));
    if (!generica) {
        const porLinea = primera(POR_LINEA, l);
        if (porLinea?.[1]) return { slug: porLinea[1], subcategoria: porLinea[2] };
    }
    const porDescripcion = primera(POR_DESCRIPCION, d);
    if (porDescripcion) return { slug: porDescripcion[1], subcategoria: porDescripcion[2] };
    if (generica) return { slug: generica[1], subcategoria: generica[2] };
    return { slug: 'accesorios', subcategoria: 'Varios' };
};

/* ------------------------------------------------------------- anios --- */

const ANIO_MIN = 1950;
const anio = (texto) => {
    const n = Number(texto);
    if (texto.length === 4) return n;
    return n >= 50 ? 1900 + n : 2000 + n;
};

/**
 * Los anios que dice la descripcion: "WRANGLER 2.5L 88-90" -> [1988, 1990],
 * "SENTRA 1.8 02-" o "94 EN ADELANTE" -> [2002, null]. Solo si dice un rango
 * y uno solo; si no, null (le queda a cualquier anio del modelo).
 */
export const aniosDeDescripcion = (descripcion, hoy = new Date().getFullYear() + 1) => {
    const texto = ` ${String(descripcion ?? '').toUpperCase()} `;
    const rangos = [...texto.matchAll(/(?<![\d.])((?:19|20)\d{2}|\d{2})\s*[-/]\s*((?:19|20)\d{2}|\d{2})(?![\d.])/g)]
        .map((m) => [anio(m[1]), anio(m[2])])
        .filter(([a, b]) => a >= ANIO_MIN && a <= hoy && b >= a && b <= hoy && b - a <= 40);
    if (rangos.length === 1) return rangos[0];
    if (rangos.length > 1) return null;
    const abierto = texto.match(/(?<![\d.])((?:19|20)\d{2}|\d{2})\s*(?:-\s*(?=[^\d])|EN ADELANTE|ADELANTE|\+)/);
    if (abierto) {
        const desde = anio(abierto[1]);
        if (desde >= ANIO_MIN && desde <= hoy) return [desde, null];
    }
    return null;
};

/* --------------------------------------------------------- vehiculos --- */

// Los modelos de cada marca: los de las compatibilidades de Optimo (sin los
// nombres que tambien son pieza: Escape, Sport, Van...) mas los que DAPESA
// nombra y Optimo no trae. Las marcas con el nombre de refautomex
// (vehiculos.js) para que el selector las junte.
export const MODELOS = {
    "Audi": ["A3","A4","A6","Q5","TT"],
    "BMW": ["Serie 3","Serie 5","X3","X5"],
    "Chevrolet": ["Astra","Astro","Avalanche","Aveo","Beat","Blazer","Camaro","Captiva","Cavalier","Celebrity","Century","Chevy","Cheyenne","Colorado","Corsa","Cruze","Cutlass","Equinox","Groove","HHR","Hummer","Impala","LUV","Lacrosse","Malibu","Matiz","Meriva","Montana","Monza","Nova","Onix","Optra","S-10","Silverado","Sonic","Spark","Suburban","Tahoe","Tracker","Trailblazer","Traverse","Trax","Uplander","Vectra","Venture"],
    "Chirey": ["Tiggo 4 Pro","Tiggo 7 Pro"],
    "Chrysler": ["300","Cirrus","Le Baron","Neon","PT-Cruiser","Pacifica","Phantom","Sebring","Shadow","Spirit","Town & Country","Voyager"],
    "Dodge": ["Avenger","Caliber","Caravan","Charger","D-100","Dakota","Dart","Durango","Grand Caravan","H-100","Intrepid","Journey","Magnum","Neon","Nitro","Promaster","RAM","RAM 1200","RAM 1500","RAM 2500","RAM 3500","RAM 4000","RAM 4500","RAM 50","RAM 5500","RAM 700","Ram","Shadow","Spirit","Stratus","Valiant","Atos","Attitude","Verna","i10"],
    "Fiat": ["Argo","Ducato","Fastback","Grande Punto","Idea","Linea","Mobi","Palio","Panda","Pulse","Stilo","Uno"],
    "Ford": ["Aerostar","Bronco","Contour","Cougar","Courier","Crown Victoria","E-150","E-250","Econoline","Ecosport","Escort","Expedition","Explorer","F-150","F-250","F-350","F-450","F-550","Fairmont","Fiesta","Figo","Flex","Focus","Freestar","Fusion","Galaxie","Grand Marquis","Ikon","Ka","LTD","Mondeo","Mustang","Mystique","Ranger","Sable","Taurus","Territory","Thunderbird","Topaz","Transit","Windstar"],
    "Foton": ["Tunland"],
    "Freightliner": ["Cascadia"],
    "GWM": ["Haval H6","Haval Jolion"],
    "Geely": ["Coolray","Geometry C"],
    "Honda": ["Accord","BR-V","CR-V","City","Civic","Crosstour","Element","Fit","HR-V","Odyssey","Pilot","Prelude","Ridgeline"],
    "Hyundai": ["Accent","Atos","Attitude","Creta","Elantra","Getz","Grand i10","HB20","Palisade","Santa Fe","Sonata","Starex","Tucson","Verna","i10","ix35"],
    "International": ["Durastar","Navistar","Prostar"],
    "Isuzu": ["ELF","ELF 300","ELF 400","ELF 500","Elf-350","Rodeo","Trooper"],
    "JAC": ["Frison","Sei2","Sei3"],
    "JMC": ["Vigus"],
    "Jeep": ["Cherokee","Commander","Compass","Grand Cherokee","Liberty","Patriot","Renegade","Wrangler"],
    "Kenworth": ["T800"],
    "Kia": ["Forte","K3","K4","Niro","Optima","Picanto","Rio","Sedona","Seltos","Sonet","Sorento","Soul","Spectra","Sportage","Telluride"],
    "MG": ["HS","MG3","MG5","RX5","RX8","ZS"],
    "Mazda": ["323","626","B2000","CX-3","CX-30","CX-5","CX-50","CX-7","CX-9","MX-5","Mazda 2","Mazda 3","Mazda 5","Mazda 6","Protege","Tribute"],
    "Mercedes-Benz": ["Clase A","Clase C","Clase ML","Sprinter","Vito"],
    "Mini": ["Cooper"],
    "Mitsubishi": ["ASX","Eclipse","Endeavor","Galant","Grandis","L200","Lancer","Mirage","Montero","Outlander","Xpander"],
    "Nissan": ["720","721","Almera","Altima","Aprio","Armada","Cabstar","D21","Frontier","Hikari","Ichivan","Juke","Kicks","Lucino","Magnite","March","Maxima","Micra","Murano","NP300","NP300 Frontier","NV350","Pathfinder","Pick-up D21","Quest","Rogue","Sentra","Tiida","Tsubame","Tsuru","Urvan","Versa","X-Trail"],
    "Peugeot": ["2008","206","207","208","301","307","308","Expert","Partner","Rifter"],
    "Renault": ["Captur","Clio","Duster","Euro Clio","Fluence","Kangoo","Kardian","Koleos","Kwid","Laguna","Logan","Master","Megane","Oroch","R18","R5","Safrane","Sandero","Scala","Stepway","Trafic"],
    "SEAT": ["Arona","Ibiza","León","Toledo"],
    "Suzuki": ["Aerio","Baleno","Ciaz","Ertiga","Grand Vitara","Ignis","Jimny","SX4","Swift","Vitara"],
    "Toyota": ["4Runner","Avanza","C-HR","Camry","Celica","Corolla","FJ","Hiace","Highlander","Hilux","Land Cruiser","Previa","Prius","RAV4","Raize","Sequoia","Sienna","Tacoma","Tercel","Tundra","Yaris"],
    "Volkswagen": ["Amarok","Atlantic","Beetle","Bora","Caddy","Caribe","Combi","Corsar","Crafter","Crossfox","Derby","Eurovan","Gol","Golf","Jetta","Lupo","Nivus","Passat","Pointer","Polo","Saveiro","Sedán","Sharan","T-Cross","Tiguan","Touareg","Transporter","Vento","Virtus","Worker"],
};

// Como empieza DAPESA la descripcion: "NISS", "GM.", "TOY", "CHRYS"...
const ALIAS_MARCA = [
    ["Volkswagen", /^(VW|VOLKS\w*|V W)$/],
    ["Nissan", /^(NISS?\w*|NIS|DATSUN)$/],
    ["Chevrolet", /^(GM|G M|CHEV\w*|GMC|PONTIAC|PONT|BUICK|CADI\w*|OLDS\w*|GENERAL)$/],
    ["Ford", /^(FORD|FD|LINCOLN|MERCURY|MERC)$/],
    ["Dodge", /^(DODGE|DOD|DGE)$/],
    ["Chrysler", /^(CHRYS\w*|CHRY|CHR)$/],
    ["Jeep", /^(JEEP)$/],
    ["Toyota", /^(TOY\w*|LEXUS)$/],
    ["Honda", /^(HOND\w*|HDA|ACURA)$/],
    ["Mazda", /^(MAZD\w*|MZD)$/],
    ["Hyundai", /^(HYUND\w*|HYU|HYN)$/],
    ["Kia", /^(KIA)$/],
    ["Suzuki", /^(SUZ\w*)$/],
    ["Mitsubishi", /^(MITS\w*|MIT)$/],
    ["Renault", /^(REN\w*|RENO)$/],
    ["Peugeot", /^(PEUG\w*|PEU)$/],
    ["SEAT", /^(SEAT)$/],
    ["Audi", /^(AUDI)$/],
    ["BMW", /^(BMW)$/],
    ["Mercedes-Benz", /^(MB|MERCEDES|MERC BENZ|BENZ)$/],
    ["Fiat", /^(FIAT)$/],
    ["Isuzu", /^(ISUZU|ISZ)$/],
    ["Mini", /^(MINI)$/],
];

const MODELO_CLAVES = Object.entries(MODELOS).map(([marca, lista]) => [
    marca,
    lista.map((modelo) => [modelo, ` ${plano(modelo)} `]).sort((a, b) => b[1].length - a[1].length),
]);

/**
 * Los autos que nombra una descripcion de DAPESA: [{ marca, modelo, desde, hasta }].
 * La marca sale de la abreviatura (una de las primeras palabras) y el modelo
 * se busca solo entre los de esa marca. Los anios son los de la descripcion
 * (aniosDeDescripcion), o null: cualquier anio del modelo.
 */
export const vehiculosDapesa = (descripcion) => {
    const palabras = plano(descripcion).split(" ");
    const marcas = new Set();
    palabras.slice(0, 3).forEach((p) => {
        const alias = ALIAS_MARCA.find(([, patron]) => patron.test(p));
        if (alias) marcas.add(alias[0]);
    });
    if (!marcas.size) return [];
    const texto = ` ${palabras.join(" ")} `;
    const anios = aniosDeDescripcion(descripcion);
    const hallados = [];
    MODELO_CLAVES.forEach(([marca, modelos]) => {
        if (!marcas.has(marca)) return;
        let resto = texto;
        modelos.forEach(([modelo, clave]) => {
            if (!resto.includes(clave)) return;
            hallados.push({ marca, modelo, desde: anios?.[0] ?? null, hasta: anios?.[1] ?? null });
            resto = resto.replace(clave, " ");
        });
    });
    return hallados;
};
