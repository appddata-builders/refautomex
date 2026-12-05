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

/* ------------------------------------------------------------- fotos --- */

/**
 * Si la foto de una pieza de Optimo ({ category, subcategory }) sirve para la de DAPESA ({ slug, subcategoria }) con
 * el mismo numero (`llave`: plano y sin espacios). Los numeros cortos se repiten entre marcas (el tensor Gates 36086
 * y la equivalencia "36086" de un radiador): con menos de 8 caracteres la pieza tiene que ser de la misma categoria,
 * y con 5, de la misma subcategoria.
 */
export const fotoCompatible = (llave, dapesa, optimo) =>
    llave.length >= 8
    || (dapesa.slug === optimo.category && (llave.length >= 6 || dapesa.subcategoria === optimo.subcategory));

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

// Los anios en que existio cada modelo (los de las compatibilidades de Optimo).
// Un rango de la descripcion que no cae cerca de ellos no es de anios: es una
// medida ("268.00 MM 62-84"). Sin dato del modelo, se acepta.
export const ANIOS_MODELO = {
    "Audi|911": [2004, 2012],
    "Audi|A3": [2010, 2018],
    "Audi|A4": [2001, 2019],
    "Audi|A6": [2000, 2018],
    "Audi|Q5": [2009, 2017],
    "BMW|Serie 3": [1995, 2012],
    "Chevrolet|Astra": [2000, 2009],
    "Chevrolet|Astro": [1985, 2005],
    "Chevrolet|Avalanche": [1999, 2006],
    "Chevrolet|Aveo": [2007, 2026],
    "Chevrolet|Beat": [2018, 2021],
    "Chevrolet|Blazer": [1983, 2025],
    "Chevrolet|Camaro": [1967, 2024],
    "Chevrolet|Captiva": [2008, 2025],
    "Chevrolet|Cavalier": [1995, 2024],
    "Chevrolet|Century": [1997, 2008],
    "Chevrolet|Chevy": [1992, 2024],
    "Chevrolet|Cheyenne": [1999, 2013],
    "Chevrolet|Colorado": [2004, 2022],
    "Chevrolet|Corsa": [2003, 2008],
    "Chevrolet|Cruze": [2010, 2018],
    "Chevrolet|Equinox": [2005, 2020],
    "Chevrolet|Express": [1996, 2024],
    "Chevrolet|Groove": [2022, 2025],
    "Chevrolet|HHR": [2006, 2011],
    "Chevrolet|Hummer": [2006, 2010],
    "Chevrolet|Impala": [1971, 2005],
    "Chevrolet|LUV": [1997, 2010],
    "Chevrolet|Lacrosse": [2010, 2016],
    "Chevrolet|Malibu": [1997, 2019],
    "Chevrolet|Matiz": [2003, 2015],
    "Chevrolet|Meriva": [2004, 2008],
    "Chevrolet|Montana": [2024, 2026],
    "Chevrolet|Onix": [2000, 2026],
    "Chevrolet|Optra": [2001, 2010],
    "Chevrolet|S-10": [1983, 2026],
    "Chevrolet|Silverado": [1992, 2025],
    "Chevrolet|Sonic": [2012, 2018],
    "Chevrolet|Spark": [2011, 2021],
    "Chevrolet|Suburban": [1968, 2025],
    "Chevrolet|Tornado": [2004, 2026],
    "Chevrolet|Tracker": [1990, 2025],
    "Chevrolet|Trail": [2002, 2008],
    "Chevrolet|Trailblazer": [2000, 2009],
    "Chevrolet|Traverse": [2009, 2017],
    "Chevrolet|Trax": [2013, 2025],
    "Chevrolet|Uplander": [2001, 2009],
    "Chevrolet|Vectra": [2003, 2008],
    "Chevrolet|Venture": [1997, 2005],
    "Chirey|Tiggo 4 Pro": [2023, 2026],
    "Chirey|Tiggo 7 Pro": [2023, 2025],
    "Chrysler|Cirrus": [2001, 2006],
    "Chrysler|PT-Cruiser": [2001, 2010],
    "Chrysler|Pacifica": [2004, 2008],
    "Chrysler|Town & Country": [1965, 2016],
    "Chrysler|Voyager": [1996, 2016],
    "Dodge|Atos": [2000, 2012],
    "Dodge|Attitude": [2006, 2024],
    "Dodge|Avenger": [2007, 2014],
    "Dodge|Caliber": [2007, 2012],
    "Dodge|Caravan": [1984, 2019],
    "Dodge|Charger": [2006, 2022],
    "Dodge|D-100": [1972, 1993],
    "Dodge|Dakota": [1990, 2012],
    "Dodge|Durango": [1998, 2020],
    "Dodge|Grand Caravan": [1994, 2019],
    "Dodge|H-100": [2003, 2014],
    "Dodge|Intrepid": [1998, 2004],
    "Dodge|Journey": [2009, 2025],
    "Dodge|Neon": [1995, 2020],
    "Dodge|Nitro": [2007, 2012],
    "Dodge|Promaster": [2017, 2024],
    "Dodge|RAM 1200": [2024, 2026],
    "Dodge|RAM 1500": [1994, 2022],
    "Dodge|RAM 2500": [1994, 2025],
    "Dodge|RAM 3500": [1994, 2013],
    "Dodge|RAM 4000": [2002, 2013],
    "Dodge|RAM 4500": [2006, 2008],
    "Dodge|RAM 50": [1987, 1994],
    "Dodge|RAM 5500": [2006, 2008],
    "Dodge|RAM 700": [2015, 2025],
    "Dodge|RAM": [2002, 2008],
    "Dodge|Spirit": [1987, 1995],
    "Dodge|Stratus": [1995, 2006],
    "Dodge|Van": [2008, 2010],
    "Dodge|Verna": [2004, 2006],
    "Dodge|Vision": [2015, 2019],
    "Dodge|i10": [2004, 2014],
    "Fiat|500": [2009, 2019],
    "Fiat|Argo": [2021, 2025],
    "Fiat|Ducato": [2008, 2023],
    "Fiat|Fastback": [2023, 2026],
    "Fiat|Grande Punto": [2007, 2013],
    "Fiat|Idea": [2008, 2009],
    "Fiat|Linea": [2011, 2011],
    "Fiat|Mobi": [2017, 2024],
    "Fiat|Palio": [2004, 2020],
    "Fiat|Panda": [2007, 2012],
    "Fiat|Pulse": [2023, 2026],
    "Fiat|Stilo": [2007, 2007],
    "Fiat|Uno": [2015, 2020],
    "Ford|Accord": [2018, 2022],
    "Ford|Aerostar": [1986, 1997],
    "Ford|Bronco": [2021, 2024],
    "Ford|Contour": [1995, 2001],
    "Ford|Courier": [2001, 2010],
    "Ford|E-150": [2004, 2014],
    "Ford|E-250": [2004, 2014],
    "Ford|Econoline": [1997, 2012],
    "Ford|Ecosport": [2003, 2021],
    "Ford|Edge": [2007, 2024],
    "Ford|Escape": [2001, 2025],
    "Ford|Escort": [1991, 2001],
    "Ford|Expedition": [2003, 2014],
    "Ford|Explorer": [1995, 2019],
    "Ford|F": [1999, 2005],
    "Ford|F-150": [1975, 2027],
    "Ford|F-250": [1987, 2019],
    "Ford|F-350": [1992, 2019],
    "Ford|F-450": [2005, 2019],
    "Ford|F-550": [2005, 2019],
    "Ford|Fiesta": [1998, 2019],
    "Ford|Figo": [2016, 2022],
    "Ford|Five": [2005, 2007],
    "Ford|Flex": [2010, 2012],
    "Ford|Focus": [1999, 2018],
    "Ford|Freestar": [2005, 2008],
    "Ford|Fusion": [2006, 2020],
    "Ford|Ikon": [1998, 2015],
    "Ford|Ka": [2001, 2008],
    "Ford|Lobo": [1997, 2020],
    "Ford|Mondeo": [2001, 2007],
    "Ford|Mustang": [1999, 2017],
    "Ford|Ranger": [1991, 2024],
    "Ford|Sable": [2000, 2004],
    "Ford|Territory": [2023, 2026],
    "Ford|Thunderbird": [1967, 1979],
    "Ford|Transit": [2007, 2025],
    "Ford|Windstar": [1995, 2003],
    "Foton|Tunland": [2024, 2026],
    "Freightliner|Cascadia": [1998, 2020],
    "Freightliner|Century": [1998, 2020],
    "GWM|Haval H6": [2024, 2026],
    "GWM|Haval Jolion": [2024, 2026],
    "Geely|Coolray": [2024, 2026],
    "Geely|Geometry C": [2024, 2026],
    "Hino|Serie 300": [2011, 2026],
    "Honda|Accord": [1990, 2026],
    "Honda|BR-V": [2024, 2025],
    "Honda|CR-V": [2002, 2026],
    "Honda|City": [2010, 2025],
    "Honda|Civic": [1992, 2026],
    "Honda|Fit": [2006, 2020],
    "Honda|HR-V": [2016, 2022],
    "Honda|Odyssey": [1999, 2026],
    "Honda|Pilot": [2009, 2024],
    "Hyundai|Accent": [2018, 2022],
    "Hyundai|Creta": [2017, 2024],
    "Hyundai|Elantra": [2015, 2024],
    "Hyundai|Grand i10": [2015, 2027],
    "Hyundai|HB20": [2023, 2026],
    "Hyundai|Palisade": [2022, 2025],
    "Hyundai|Santa Fe": [2017, 2024],
    "Hyundai|Sonata": [2015, 2018],
    "Hyundai|Starex": [2019, 2020],
    "Hyundai|Tucson": [2004, 2024],
    "Hyundai|ix35": [2015, 2016],
    "International|4300": [2002, 2025],
    "International|Durastar": [2002, 2025],
    "International|Navistar": [1980, 2017],
    "International|Prostar": [2006, 2020],
    "Isuzu|500": [2010, 2026],
    "Isuzu|600": [2010, 2026],
    "Isuzu|ELF 300": [2010, 2026],
    "Isuzu|ELF 400": [2010, 2026],
    "Isuzu|ELF 500": [2010, 2024],
    "Isuzu|Elf-350": [2025, 2027],
    "JAC|Frison": [2019, 2025],
    "JAC|Sei2": [2016, 2024],
    "JAC|Sei3": [2018, 2024],
    "JMC|Vigus": [2020, 2025],
    "Jeep|Cherokee": [1991, 2001],
    "Jeep|Compass": [2018, 2024],
    "Jeep|Grand Cherokee": [1999, 2025],
    "Jeep|Liberty": [2002, 2013],
    "Jeep|Patriot": [2007, 2017],
    "Jeep|Renegade": [2016, 2024],
    "Kenworth|T800": [1988, 2025],
    "Kia|Forte": [2016, 2024],
    "Kia|K3": [2024, 2026],
    "Kia|K4": [2025, 2026],
    "Kia|Niro": [2018, 2026],
    "Kia|Optima": [2016, 2020],
    "Kia|Rio": [2016, 2024],
    "Kia|Sedona": [2019, 2021],
    "Kia|Seltos": [2018, 2025],
    "Kia|Sonet": [2024, 2026],
    "Kia|Sorento": [2009, 2024],
    "Kia|Soul": [2016, 2024],
    "Kia|Sportage": [2016, 2026],
    "Kia|Telluride": [2025, 2026],
    "MAN|Tgs": [2007, 2020],
    "MG|HS": [2021, 2024],
    "MG|MG GT": [2022, 2024],
    "MG|MG3": [2024, 2026],
    "MG|MG5": [2021, 2026],
    "MG|One": [2024, 2025],
    "MG|RX5": [2024, 2025],
    "MG|RX8": [2022, 2024],
    "MG|ZS": [2021, 2024],
    "Mazda|B2000": [1986, 1987],
    "Mazda|CX-3": [2016, 2026],
    "Mazda|CX-30": [2020, 2025],
    "Mazda|CX-5": [2003, 2026],
    "Mazda|CX-50": [2023, 2025],
    "Mazda|CX-7": [2007, 2012],
    "Mazda|CX-9": [2008, 2023],
    "Mazda|Mazda 2": [2006, 2026],
    "Mazda|Mazda 3": [2004, 2025],
    "Mazda|Mazda 5": [2012, 2015],
    "Mazda|Mazda 6": [2003, 2021],
    "Mercedes-Benz|Clase E": [2011, 2017],
    "Mercedes-Benz|Clase ML": [1998, 2012],
    "Mercedes-Benz|Clase S": [2005, 2011],
    "Mercedes-Benz|Sprinter": [2001, 2024],
    "Mercedes-Benz|Vito": [2009, 2012],
    "Mini|Cooper": [2002, 2006],
    "Mitsubishi|ASX": [2013, 2016],
    "Mitsubishi|Eclipse": [2006, 2012],
    "Mitsubishi|Endeavor": [2004, 2011],
    "Mitsubishi|Galant": [2004, 2009],
    "Mitsubishi|Grandis": [2007, 2009],
    "Mitsubishi|Hilux": [2006, 2015],
    "Mitsubishi|L200": [2008, 2026],
    "Mitsubishi|Lancer": [2003, 2016],
    "Mitsubishi|Mirage": [2015, 2024],
    "Mitsubishi|Montero": [2001, 2005],
    "Mitsubishi|Outlander": [2003, 2022],
    "Mitsubishi|Xpander": [2021, 2026],
    "Nissan|720": [1981, 1993],
    "Nissan|721": [1981, 1993],
    "Nissan|Altima": [1993, 2024],
    "Nissan|Aprio": [2008, 2010],
    "Nissan|Armada": [2017, 2021],
    "Nissan|Cabstar": [2008, 2018],
    "Nissan|D21": [1986, 2007],
    "Nissan|Frontier": [1986, 2026],
    "Nissan|Ichivan": [1988, 1994],
    "Nissan|Juke": [2012, 2017],
    "Nissan|Kicks": [2017, 2026],
    "Nissan|Magnite": [2025, 2026],
    "Nissan|March": [2011, 2026],
    "Nissan|Maxima": [1996, 2020],
    "Nissan|Micra": [2004, 2008],
    "Nissan|Murano": [2003, 2020],
    "Nissan|NP300 Frontier": [2016, 2026],
    "Nissan|NP300": [2008, 2026],
    "Nissan|NV350": [2013, 2026],
    "Nissan|Pathfinder": [1996, 2026],
    "Nissan|Platina": [2002, 2010],
    "Nissan|Quest": [1993, 2009],
    "Nissan|Rogue": [2008, 2014],
    "Nissan|Sentra": [1988, 2025],
    "Nissan|Tiida": [2006, 2017],
    "Nissan|Tsubame": [1992, 2004],
    "Nissan|Tsuru": [1979, 2017],
    "Nissan|Urvan": [2000, 2012],
    "Nissan|Versa": [2000, 2025],
    "Nissan|X-Trail": [2001, 2026],
    "Peugeot|2008": [2014, 2017],
    "Peugeot|206": [1999, 2009],
    "Peugeot|207": [2008, 2013],
    "Peugeot|208": [2014, 2023],
    "Peugeot|301": [2013, 2022],
    "Peugeot|307": [2003, 2009],
    "Peugeot|308": [2009, 2016],
    "Peugeot|Expert": [2018, 2024],
    "Peugeot|Partner": [2004, 2027],
    "Peugeot|Rifter": [2020, 2026],
    "Renault|Captur": [2018, 2023],
    "Renault|Clio": [2002, 2017],
    "Renault|Duster": [2013, 2026],
    "Renault|Euro Clio": [2007, 2010],
    "Renault|Fluence": [2011, 2017],
    "Renault|Kangoo": [2004, 2025],
    "Renault|Kardian": [2025, 2026],
    "Renault|Kwid": [2019, 2026],
    "Renault|Laguna": [2003, 2006],
    "Renault|Logan": [2015, 2020],
    "Renault|Master": [2024, 2026],
    "Renault|Megane": [2001, 2010],
    "Renault|Oroch": [2018, 2025],
    "Renault|Safrane": [2009, 2015],
    "Renault|Sandero": [2010, 2020],
    "Renault|Scala": [2010, 2013],
    "Renault|Stepway": [2010, 2025],
    "Renault|Trafic": [2007, 2014],
    "SEAT|Arona": [2018, 2025],
    "SEAT|Ibiza": [1999, 2025],
    "SEAT|Le\u00f3n": [2000, 2025],
    "SEAT|Toledo": [2013, 2019],
    "Suzuki|Aerio": [2004, 2007],
    "Suzuki|Baleno": [2021, 2025],
    "Suzuki|Ciaz": [2015, 2022],
    "Suzuki|Ertiga": [2019, 2026],
    "Suzuki|Grand Vitara": [2006, 2026],
    "Suzuki|Ignis": [2017, 2025],
    "Suzuki|Jimny": [2021, 2025],
    "Suzuki|SX4": [2007, 2020],
    "Suzuki|Swift": [2007, 2027],
    "Suzuki|Vitara": [2016, 2022],
    "Toyota|4Runner": [1984, 2022],
    "Toyota|Avanza": [2007, 2026],
    "Toyota|C-HR": [2018, 2020],
    "Toyota|Camry": [1997, 2024],
    "Toyota|Corolla": [1993, 2026],
    "Toyota|FJ": [2008, 2014],
    "Toyota|Hiace": [2000, 2026],
    "Toyota|Highlander": [2008, 2026],
    "Toyota|Hilux": [2006, 2025],
    "Toyota|Land Cruiser": [1998, 2021],
    "Toyota|Matrix": [2003, 2008],
    "Toyota|Pick-up": [1984, 2005],
    "Toyota|Prius": [2011, 2022],
    "Toyota|RAV4": [2001, 2025],
    "Toyota|Raize": [2022, 2026],
    "Toyota|Sienna": [1989, 2026],
    "Toyota|Tacoma": [1995, 2026],
    "Toyota|Tundra": [2000, 2026],
    "Toyota|Yaris": [2004, 2026],
    "Volkswagen|Amarok": [2010, 2023],
    "Volkswagen|Beetle": [1998, 2019],
    "Volkswagen|Bora": [2006, 2010],
    "Volkswagen|Caddy": [2016, 2019],
    "Volkswagen|Caribe": [1977, 1988],
    "Volkswagen|Combi": [1970, 2001],
    "Volkswagen|Crafter": [2008, 2023],
    "Volkswagen|Crossfox": [2007, 2017],
    "Volkswagen|Derby": [1995, 2009],
    "Volkswagen|Eurovan": [2000, 2010],
    "Volkswagen|Gol": [2008, 2021],
    "Volkswagen|Golf": [1987, 2021],
    "Volkswagen|Jetta": [1987, 2026],
    "Volkswagen|Lupo": [2003, 2019],
    "Volkswagen|Nivus": [2022, 2025],
    "Volkswagen|Passat": [1998, 2015],
    "Volkswagen|Pointer": [1998, 2009],
    "Volkswagen|Polo": [2003, 2026],
    "Volkswagen|Saveiro": [2010, 2026],
    "Volkswagen|Sed\u00e1n": [1971, 2004],
    "Volkswagen|Sharan": [2002, 2008],
    "Volkswagen|Sport": [2007, 2009],
    "Volkswagen|T-Cross": [2020, 2023],
    "Volkswagen|Tera": [2026, 2027],
    "Volkswagen|Tiguan": [2009, 2024],
    "Volkswagen|Touareg": [2004, 2018],
    "Volkswagen|Transporter": [2011, 2024],
    "Volkswagen|Vento": [2014, 2022],
    "Volkswagen|Virtus": [2020, 2026],
    "Volkswagen|Worker": [2005, 2015],
    "Volkswagen|up!": [2016, 2019],
};
const HOLGURA = 3;
const aniosCreibles = (marca, modelo, anios) => {
    const rango = ANIOS_MODELO[`${marca}|${modelo}`];
    if (!anios || !rango) return anios;
    const [desde, hasta] = anios;
    return desde >= rango[0] - HOLGURA && (hasta ?? desde) <= rango[1] + HOLGURA ? anios : null;
};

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
            const creibles = aniosCreibles(marca, modelo, anios);
            hallados.push({ marca, modelo, desde: creibles?.[0] ?? null, hasta: creibles?.[1] ?? null });
            resto = resto.replace(clave, " ");
        });
    });
    return hallados;
};
