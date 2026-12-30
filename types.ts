export enum PhaseEnum {
  Quote = "Quote",
  Design_Review = "Design Review",
  Design_Approval = "Design Approval",
  Material_Request = "Material Request",
  Production = "Production",
  Installation = "Installation",
  Delivery = "Delivery"
}

export enum ProjectStatus {
  Quote = "Quote",
  Sent = "Sent",
  In_Progress = "In Progress",
  Completed = "Completed",
  No_Achieve = "No Achieve",
  Cancelled = "Cancelled"
}

export enum PriorityLevel {
  High = "High",
  Medium = "Medium",
  Low = "Low"
}

export enum ProjectHealth {
  Healthy = "HEALTHY",
  Red_Alert_Financial = "RED_ALERT_FINANCIAL",
  Yellow_Alert_Time = "YELLOW_ALERT_TIME"
}

export interface Client {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  avatarUrl?: string;
  rfc?: string;
  fiscalName?: string;
  fiscalRegime?: FiscalRegime;
  postalCode?: string;
}

// --- CFDI 4.0 CATALOGS ---
export enum PaymentForm {
  Efectivo = "01",
  ChequeNominativo = "02",
  Transferencia = "03",
  TarjetaCredito = "04",
  MonederoElectronico = "05",
  DineroElectronico = "06",
  ValesDespensa = "08",
  DacionPago = "12",
  PagoSubrogacion = "13",
  PagoConsignacion = "14",
  Condonacion = "15",
  Cancelacion = "16",
  Compensacion = "17",
  Novacion = "23",
  Confusion = "24",
  RemisionDeuda = "25",
  PrescripcionCaducidad = "26",
  SatisfaccionAcreedor = "27",
  TarjetaDebito = "28",
  TarjetaServicios = "29",
  AplicacionAnticipos = "30",
  IntermediarioPagos = "31",
  PorDefinir = "99"
}

export enum PaymentMethod {
  PUE = "PUE", // Pago en una sola exhibición
  PPD = "PPD"  // Pago en parcialidades o diferido
}

export enum ReferenceType {
  Factura = "Factura",
  Remision = "Remision",
  Pedido = "Pedido",
  OrdenCompra = "Orden de Compra"
}

export enum CFDIUse {
  G01 = "G01", // Adquisición de mercancías
  G02 = "G02", // Devoluciones, descuentos o bonificaciones
  G03 = "G03", // Gastos en general
  I01 = "I01", // Construcciones
  I02 = "I02", // Mobiliario y equipo de oficina por inversiones
  I03 = "I03", // Equipo de transporte
  I04 = "I04", // Equipo de cómputo y accesorios
  I05 = "I05", // Dados, troqueles, moldes, matrices y herramental
  I06 = "I06", // Comunicaciones telefónicas
  I07 = "I07", // Comunicaciones satelitales
  I08 = "I08", // Otra maquinaria y equipo
  D01 = "D01", // Honorarios médicos, dentales y gastos hospitalarios
  D02 = "D02", // Gastos médicos por incapacidad o discapacidad
  D03 = "D03", // Gastos funerales
  D04 = "D04", // Donativos
  D05 = "D05", // Intereses reales efectivamente pagados por créditos hipotecarios
  D06 = "D06", // Aportaciones voluntarias al SAR
  D07 = "D07", // Primas por seguros de gastos médicos
  D08 = "D08", // Gastos de transportación escolar obligatoria
  D09 = "D09", // Depósitos en cuentas para el ahorro, primas que tengan como base planes de pensiones
  D10 = "D10", // Pagos por servicios educativos (colegiaturas)
  S01 = "S01", // Sin efectos fiscales
  CP01 = "CP01", // Pagos
  CN01 = "CN01"  // Nómina
}

export enum FiscalRegime {
  GeneralLeyPersonasMorales = "601",
  PersonasMoralesFinesNoLucrativos = "603",
  SueldosSalariosIngresosAsimilados = "605",
  Arrendamiento = "606",
  RegimenEnajenacionAdquisicionBienes = "607",
  DemasIngresos = "608",
  ResidentesExtranjeroSinEstablecimiento = "610",
  IngresosDividendosSocios = "611",
  PersonasFisicasActividadesEmpresarialesProfesionales = "612",
  IngresosIntereses = "614",
  RegimenObtencionPremios = "615",
  SinObligacionesFiscales = "616",
  SociedadesCooperativasProduccion = "620",
  IncorporacionFiscal = "621", // RIF (Legacy but still active for some)
  ActividadesAgricolasGanaderasSilvicolasPesqueras = "622",
  OpcionalGruposSociedades = "623",
  Coordinados = "624",
  RegimenActividadesEmpresarialesPlataformasTecnologicas = "625",
  RegimenSimplificadoConfianza = "626" // RESICO
}

export enum InvoiceStatus {
  Draft = "Draft",
  Stamped = "Stamped",
  Cancelled = "Cancelled",
  Error = "Error"
}

export interface InvoiceItem {
  id?: string; // Optional for new items
  productCode: string; // ClaveProdServ (e.g., 84111506)
  unitCode: string; // ClaveUnidad (e.g., E48)
  description: string;
  quantity: number;
  unitPrice: number;
  discount?: number;
  taxObject: "01" | "02" | "03"; // 01: No objeto, 02: Sí objeto, 03: Sí objeto y no obligado
  // Calculated fields (optional in input, required in display/processing)
  amount?: number; // Importe (Base)
  taxes?: {
    type: 'IVA' | 'ISR';
    rate: number; // 0.16
    amount: number;
    isRetention: boolean;
  }[];
}

export interface Invoice {
  id: string;
  series?: string;
  folio?: number;
  date: string;
  clientId: string;
  clientName: string;
  clientRfc: string;
  clientFiscalRegime: FiscalRegime;
  clientPostalCode: string;
  clientUseCFDI: CFDIUse;

  paymentForm: PaymentForm;
  paymentMethod: PaymentMethod;
  currency: string;
  exchangeRate?: number;
  placeOfIssue: string; // CP Enisor
  exportation: "01" | "02" | "03" | "04"; // 01: No aplica

  items: InvoiceItem[];

  subtotal: number;
  discount: number;
  totalTaxesTransferred: number;
  totalTaxesRetained: number;
  total: number;

  status: InvoiceStatus;
  uuid?: string; // Folio Fiscal (UUID) after stamping
  xmlUrl?: string;
  pdfUrl?: string;
  cancellationReceiptUrl?: string;
}


export type TeamCategory = 'Project Manager' | 'Coordinator' | 'Leader' | 'Technical';
export type PermissionLevel = 'Lvl 1' | 'Lvl 2' | 'Lvl 3' | 'Super User';

export interface TeamMember {
  id: string;
  fullName: string;
  role: string; // Keep for display title (e.g. "Senior Architect")
  category: TeamCategory;
  permissionLevel: PermissionLevel;
  status: 'Active' | 'Inactive';
  avatarUrl?: string;
  email?: string;
}

export interface Project {
  id: string;
  clientId: string;
  name: string;
  status: ProjectStatus;
  budget: number;
  liveCost: number;
  downpayment: number;
  startDate?: string;
  dueDate?: string;
  progress: number;
  priority: PriorityLevel;
  phase: PhaseEnum;
  docsUrl: string[];
  team: string[]; // Stores TeamMember IDs
  projectOverview?: string;
  responsibleId?: string; // ID of the user responsible for the project
  /** Cotización que originó el proyecto, si vino de una. */
  quoteId?: string;
  /** Cuándo la cotización se volvió venta. No es la fecha de la cotización
   *  (ofertar) ni la de inicio (producir): es la que dice en qué mes entró. */
  soldAt?: string;
}

// Financial Reporting Types
export interface MonthlyFinancial {
  month: string;
  actualRevenue: number;
  projectedRevenue: number;
}

/**
 * Cómo se comporta una variante frente al precio base del servicio.
 * Antes todo se trataba como sustitución: elegir un adicional BAJABA el precio.
 */
export type TipoVariante = 'sustitucion' | 'adicional' | 'opcion';

export interface Service {
  id: string;
  sku?: string | null;
  name: string;
  category?: string;
  description?: string;
  basePrice: number;
  /** costo directo — sin esto no hay margen */
  cost?: number | null;
  units?: string;
  active: boolean;
  /** cuándo se revisó el precio; un precio viejo se ve igual que uno nuevo */
  priceUpdatedAt?: string | null;
  notes?: string | null;
}

export interface ServiceVariable {
  id: string;
  serviceId: string;
  name: string;
  kind: TipoVariante;
  price: number | null;
  cost?: number | null;
  /** unidad propia cuando difiere del servicio (una cascada es por pieza,
   *  aunque la cocina se cotice por metro lineal) */
  units?: string | null;
  active: boolean;
  sortOrder: number;
}

export interface QuoteItem {
  description: string;
  quantity: number;
  unitPrice: number;
}

export interface Quote {
  id: string;
  projectName: string;
  clientName: string;
  deliveryTime: string;
  date: string;
  items: QuoteItem[];
  notes?: string;
  status: 'Draft' | 'Sent' | 'Approved' | 'Awaiting Approval' | 'Rejected';
  totalAmount: number;
  createdBy?: string;

  creatorRole?: string;
}

export interface User {
  id: string;
  email: string;
  /** sólo en el formulario de alta: nunca se lee de la base */
  password?: string;
  fullName: string;
  role: 'Super User' | 'Level 2';
  avatarUrl?: string;
  /** cuenta de Supabase Auth ligada; null = aún no ha iniciado sesión */
  authId?: string | null;
}
// --- FORGE (motor paramétrico mono-forge + visor AR) ---

export interface ForgeModel {
  id: string;
  name: string;
  description?: string;
  projectId?: string | null;
  projectJson: any; // project.json completo generado por mono-forge
  glbUrl?: string | null;   // AR Android / visor web
  usdzUrl?: string | null;  // AR iOS (Quick Look)
  /** nombre de archivo → URL pública. Los entregables del cliente. */
  documentos?: Record<string, string> | null;
  /** ruta en el bucket privado forge-interno. NO es una URL: se firma al abrir. */
  costosPath?: string | null;
  status: 'draft' | 'published';
  createdAt?: string;
}

export interface ForgeJob {
  id: string;
  prompt: string;
  baseModelId?: string | null;
  /** URLs de imágenes de referencia adjuntas al prompt */
  imagenes?: string[];
  status: 'pending' | 'running' | 'done' | 'error';
  /** lectura: foto → ficha para revisar · diseno: prompt o ficha → proyecto */
  tipo?: 'lectura' | 'diseno';
  ficha?: FichaLectura | null;
  resultModelId?: string | null;
  log?: string | null;
  error?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

/** Lo que el modelo leyó de una foto de referencia (forge_agent/lectura.py). */
export interface FichaLectura {
  nombre_proyecto: string;
  cliente: string;
  tipo: 'cocina' | 'closet' | 'bano' | 'mueble_tv' | 'otro';
  resumen: string;
  distribucion: string;
  muros: {
    id: string;
    descripcion: string;
    elementos: {
      tipo: string;
      fraccion_ancho: number;
      ancho_estimado_mm: number;
      alto_estimado_mm: number;
      puertas: number;
      cajones: number;
      entrepanos: number;
      led: boolean;
      detalle: string;
    }[];
  }[];
  acabados: { zona: string; descripcion: string; sku_sugerido: string }[];
  apertura: string;
  led: { lleva: boolean; zonas: string[] };
  no_fabricable: { elemento: string; por_que: string; propuesta: string }[];
  /** valor_mm lo captura Julio al revisar; si falta, se usa estimado_mm */
  medidas: { clave: string; pregunta: string; estimado_mm: number; base: string; valor_mm?: number | null }[];
  supuestos: string[];
  /** los calcula el worker, no el modelo */
  construible: boolean;
  omitidos: string[];
  indicaciones?: string;
}

// --- CFDI: facturas externas y libro de pagos del REP ---

/**
 * Factura PPD timbrada en OTRA plataforma (otro PAC) registrada aquí para
 * poder emitir su Complemento de Pago. El REP se relaciona por UUID, así que
 * no necesita haber salido del mismo proveedor.
 */
export interface FacturaExterna {
  id: string;
  uuid: string;
  /** Opcional en el CFDI: hay facturas sin serie. No la inventes. */
  serie: string;
  folio: string;
  fecha: string;
  emisorRfc: string;
  emisorNombre: string;
  /** El receptor del REP debe ser idéntico al de la factura original. */
  receptorRfc: string;
  receptorNombre: string;
  receptorRegimen: string;
  receptorCp: string;
  usoCfdi: string;
  moneda: string;
  tipoCambio: number;
  metodoPago: string;
  formaPago: string;
  subtotal: number;
  total: number;
  /** Estructura fiscal real. El REP la reparte a prorrata del monto pagado. */
  impuestos: { tipo: 'ISR' | 'IVA' | 'IEPS'; tasa: number; base: number; importe: number; retencion: boolean }[];
  createdAt?: string;
}

/** Un REP timbrado. De aquí salen la parcialidad y el saldo del pago siguiente. */
export interface RepPago {
  id: string;
  facturaUuid: string;
  facturaOrigen: 'facturapi' | 'externa';
  /** live = timbrado real ante el SAT | test = sandbox. Sólo los live descuentan saldo real. */
  modo: 'live' | 'test';
  facturaFolio?: string;
  repUuid?: string;
  repFacturapiId?: string;
  repSerie?: string;
  repFolio?: number;
  fechaPago: string;
  formaPago: string;
  moneda: string;
  tipoCambio: number;
  monto: number;
  parcialidad: number;
  saldoAnterior: number;
  saldoInsoluto: number;
}

export type EstadoSolicitud = 'nueva' | 'contactada' | 'cotizada' | 'descartada';

/** Solicitud de cotización que llegó del sitio público (tabla solicitudes_web). */
export interface SolicitudWeb {
  id: string;
  creada: string;
  tipo: 'cocina' | 'closet' | 'bano' | 'mueble' | 'interiorismo';
  largoM: number | null;
  altoM: number | null;
  sinMedidas: boolean;
  etapa: 'obra_nueva' | 'remodelacion' | 'habitado' | null;
  inversion: 'hasta_100' | '100_250' | '250_500' | 'mas_500' | null;
  descripcion: string;
  /** opciones por tipo de espacio (sitio/detalles.ts); null antes de 20261229 */
  detalles: Record<string, string | string[]> | null;
  /** ruta en el bucket privado 'solicitudes'; se abre con URL firmada */
  fotoPath: string | null;
  nombre: string;
  telefono: string;
  correo: string;
  ciudad: string;
  estado: EstadoSolicitud;
  notasInternas: string;
  /** lo que el sitio le enseñó al cliente; lo calcula la base al guardar */
  estimadoDesde: number | null;
  estimadoHasta: number | null;
}

/** Precio que el sitio público anuncia para un tipo de espacio (tabla estimador_web). */
export interface PrecioEstimador {
  tipo: SolicitudWeb['tipo'];
  unidad: 'ml' | 'pieza';
  precioDesde: number;
  precioHasta: number | null;
  incluye: string;
  activo: boolean;
  actualizado?: string;
}

/** Proyecto que un carpintero mandó desde /fabricantes/ (tabla proyectos_fabricante). */
export interface ProyectoFabricante {
  id: string;
  creado: string;
  /** null cuando sólo mandó su croquis */
  proyecto: import('./lib/fabrica/motor').Proyecto | null;
  servicios: import('./lib/fabrica/tarifa').Servicios & { material: 'propio' | 'cotizar' };
  /** lo que decía su pantalla; sólo referencia, lo manda el navegador */
  totalVisto: number | null;
  notas: string;
  fotoPath: string | null;
  nombre: string;
  telefono: string;
  correo: string;
  ciudad: string;
  estado: EstadoSolicitud;
  notasInternas: string;
}

/** Cuenta de cliente creada en el sitio público (tabla cuentas_cliente). */
export interface CuentaCliente {
  id: string;
  correo: string;
  nombre: string;
  telefono: string;
  /** id del cliente del directorio con el que el equipo la ligó; null = sin ligar */
  clientId: string | null;
  creada: string;
}

/** Nota con fotos que el equipo publica y el cliente ve en su cuenta (tabla avances_proyecto). */
export interface AvanceProyecto {
  id: string;
  projectId: string;
  fecha: string;
  titulo: string;
  nota: string;
  fase: string | null;
  /** rutas en el bucket privado 'avances' */
  fotos: string[];
  visible: boolean;
}

/** Lo que entrega resumen_visitas(). */
export interface ResumenVisitas {
  dias: number;
  hoy: { visitas: number; personas: number };
  periodo: { visitas: number; personas: number; paginas: number };
  anterior: { visitas: number; personas: number };
  solicitudes: number;
  desde_cuando: string | null;
  por_dia: { dia: string; visitas: number; personas: number }[];
  paginas: { nombre: string; vistas: number }[];
  origenes: { nombre: string; vistas: number }[];
  dispositivos: { nombre: string; vistas: number }[];
}
