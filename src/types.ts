export interface PartNote {
  id: string;
  text: string;
  createdAt: string;
  updatedAt?: string;
}

export interface SparePart {
  id: string;
  kode: string;
  section: 'SPAREPART' | 'SUBKODE';
  machineCode: string;
  isLetterPrefixed: boolean;
  namaBarang: string;
  satuan: string;
  saldo: number | null;
  saldoRaw: string;
  lokasi: string;
  relocationNote?: string;
  kategori: string;
  colorKey: string;
  hashtags: string[];
  notes: PartNote[];
  updatedAt: string;
  /** Precomputed lowercased normalized search blob for fast 20k-row filtering */
  searchIndex?: string;
}

export interface Machine {
  code: string;
  isLetterPrefixed: boolean;
  prefixLetter?: string;
  name: string;
  location: string;
  category: string;
  hashtags: string[];
  notes: string;
  updatedAt: string;
}

export interface ColorRule {
  key: string;
  name: string;
  label: string; // Editable meaning/description (may be empty)
  bgLight: string;
  textLight: string;
  bgDark: string;
  textDark: string;
  swatchHex: string;
  excelBgHex: string; // ARGB without '#' e.g. 'DCFCE7'
  excelTextHex: string; // e.g. '166534'
  /** Exact uppercase 6-char hex codes (without '#') mapped to this rule before HSL fallback */
  matchHexes?: string[];
  isDefault?: boolean;
}

export type OdsColumnKey = 'nama' | 'kode' | 'satuan' | 'saldo' | 'lokasi';

/**
 * Transient per-row font color audit data kept strictly in modal memory during import preview.
 * NEVER persisted onto SparePart or IndexedDB.
 */
export interface ImportColorAuditRow {
  rowIndex: number; // 0-based index aligned with ParsedImportFile.parts
  rowNumber: number; // 1-based spreadsheet row number
  kode: string;
  namaBarang: string;
  columnFontHexes: Partial<Record<OdsColumnKey, string>>;
  columnIsWindowBlack?: Partial<Record<OdsColumnKey, boolean>>;
  resolvedHex?: string; // 6-char uppercase hex without '#'
  resolvedSourceCol: OdsColumnKey | 'status-col' | 'default';
  hasMultiColumnColor: boolean;
  colorKey: string;
}

export type ZoneKind = 'empty' | 'room' | 'door' | 'aisle' | 'rack';

export interface WarehouseZone {
  id: string;
  kind: Exclude<ZoneKind, 'empty'>;
  label: string;
  rackArea?: string; // e.g., 'A', 'B', 'C', 'E', 'I', 'II', 'III'
  x: number; // 0-indexed grid col
  y: number; // 0-indexed grid row
  w: number; // width in grid cells
  h: number; // height in grid cells
  boxes?: number; // 1–20 kotak per lemari
  tiers?: number; // 1–15 tingkat per lemari
  boxOrder?: 'normal' | 'reverse'; // urutan nomor kotak: 1→N atau N→1
  note?: string;
  color?: string;
}

export interface WarehouseLayout {
  cols: number;
  rows: number;
  zones: WarehouseZone[];
}

export type DimTemplate =
  | 'torus'
  | 'lip_seal'
  | 'oil_seal'
  | 'rod_seal'
  | 'bearing'
  | 'bushing'
  | 'belt'
  | 'snap_ring'
  | 'spring'
  | 'fastener'
  | 'pin'
  | 'box_filter'
  | 'heater'
  | 'disc'
  | 'cable'
  | 'custom'
  | 'electrical'
  | 'generic';

export type DimParamInputType = 'number' | 'text' | 'select';

export interface DimParamDef {
  key: string; // e.g. 'ID', 'OD', 'CS', 'W', 'KW', 'VIN', 'BRAND'
  label: string; // e.g. 'Diameter Dalam (ID)', 'Daya (kW)'
  shortLabel: string; // e.g. 'ID', 'kW'
  unit: string; // 'mm', 'kW', 'V', 'A', ''
  role: 'id' | 'od' | 'cs' | 'width' | 'spec';
  /** Input control type for extensible mechanical/electrical specs (defaults to 'number') */
  inputType?: DimParamInputType;
  /** Dropdown options when inputType === 'select' */
  options?: string[];
  /** Optional input placeholder hint */
  placeholder?: string;
  /** Whether the parameter is required to unlock search results (defaults to true) */
  required?: boolean;
}

export interface SearchSynonymGroup {
  id: string;
  label?: string;
  terms: string[];
  enabled: boolean;
}

export interface PartDimensionType {
  id: string;
  name: string;
  /** Component family category so electrical/custom parts are cleanly separated from mechanical schematics */
  category?: 'mechanical' | 'electrical' | 'custom' | 'other';
  template: DimTemplate;
  keywords: string[];
  params: DimParamDef[];
  /** Exact sequence used by Defined Search & displayed labels, e.g. ['ID', 'OD', 'W'] */
  dimensionOrder: string[];
  /** Optional automatic calculation mode (default 'none' for Lip Seal, Oil Seal, Bearing, Electrical) */
  autoCalcMode: 'none' | 'torus';
  /** Which parameter key is automatically calculated when autoCalcMode !== 'none' (e.g. 'OD', 'ID', 'CS'), or null */
  autoParamKey?: string | null;
  /** Default sample values for instant 2D/3D preview */
  sampleValues: Record<string, number>;
  notes?: string;
}

export interface SavedDimensionRef {
  id: string;
  partTypeId: string;
  partTypeName: string;
  queryKey: string; // e.g. "40x50x25"
  orderSnapshot: string[];
  values: Record<string, number>;
  /** Optional categorical/text specification values (especially for electrical/custom parts, e.g. VIN, POLE, OUT, BRAND) */
  specValues?: Record<string, string>;
  /** Optional explicit model/type codes extracted for Archive Smart Search (e.g. ["6003"], ["LC1D18M7", "LC1D18"]) */
  searchCodes?: string[];
  source: 'manual' | 'online-auto';
  referenceTitle: string;
  referenceUrl?: string;
  notes: string;
  savedAt: string;
}

export type SearchEngineMode = 'smart' | 'defined';
export type SmartMatchMode = 'and' | 'or' | 'min2' | 'min3' | 'exact';
export type ThemeMode = 'system' | 'light' | 'dark';

export interface ColumnFilters {
  kode: string;
  machineCode: string;
  machineLocation: string;
  namaBarang: string;
  satuan: string;
  saldo: string;
  lokasi: string;
  kategori: string;
  colorKey: string;
  hashtag: string;
}

export interface SearchOptions {
  query: string;
  engineMode: SearchEngineMode;
  matchMode: SmartMatchMode;
  includeHashtags: boolean;
  includeNotes: boolean;
  activePartTypeId: string; // Used to interpret Defined Search dimension order
  inStockOnly?: boolean;
  /** Include parts with non-standard/invalid code format (e.g. when jumping from Peta/Mesin or toggled in Stok) */
  includeInvalidCodes?: boolean;
  /** Optional exact part ID filter populated when jumping from Dimensi -> Arsip Cerdas */
  archiveFilter?: {
    label: string;
    partIds: string[];
  } | null;
  columnFilters: ColumnFilters;
}

export type SortField =
  | 'kode'
  | 'machineCode'
  | 'machineLocation'
  | 'namaBarang'
  | 'satuan'
  | 'saldo'
  | 'lokasi'
  | 'kategori'
  | 'colorKey'
  | 'updatedAt';

export type SortDir = 'asc' | 'desc';

export type AppView = 'stock' | 'machines' | 'warehouse' | 'dimensions' | 'settings';

export interface AppMeta {
  lastBulkUpdateAt: string;
  lastSyncAt: string | null;
  lastSourceFile: string;
  totalRowsAtLastUpdate: number;
  seedVersion: number;
}

export interface AutoBackupSettings {
  enabled: boolean;
  intervalHours: number; // e.g. 1, 6, 24, 168 (7 days)
  maxSnapshots: number; // e.g. 3, 5, 10
  backupOnImport: boolean;
  autoDownloadFile: boolean;
  lastBackupAt: string | null;
}

export interface PartOverride {
  /** Original raw code as imported from source CSV/Excel (e.g. "-242" or "277 .-277224") */
  originalKode: string;
  /** Previous location before adjustment (for clear change log display & undo) */
  prevLokasi?: string;
  /** Previous field values before adjustment so Undo restores full part state */
  prevMachineCode?: string;
  prevNamaBarang?: string;
  prevSatuan?: string;
  prevColorKey?: string;
  /** Adjusted fields saved by the user */
  adjustedKode: string;
  adjustedMachineCode: string;
  adjustedNamaBarang: string;
  adjustedSatuan?: string;
  adjustedLokasi?: string;
  adjustedColorKey?: string;
  adjustKind?: 'code' | 'location' | 'both' | 'space_dot';
  reason?: string;
  updatedAt: string;
}

export interface ImportOverrideMatch {
  originalKode: string;
  override: PartOverride;
  incomingNama: string;
  incomingSaldoRaw: string;
  incomingLokasi: string;
  apply: boolean;
}

export type ActivityLogCategory =
  | 'crud'
  | 'search'
  | 'import_export'
  | 'backup'
  | 'sync'
  | 'settings'
  | 'navigation'
  | 'system';

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  category: ActivityLogCategory;
  action: string;
  summary: string;
  details?: string;
}

export type CustomLocationSegmentKind = 'text' | 'number' | 'choice';
export type CustomLocationSegmentRole = 'none' | 'tier' | 'box' | 'stack';

export interface CustomLocationSegment {
  id: string;
  kind: CustomLocationSegmentKind;
  /** Used when kind === 'text' (literal label, e.g. 'Rak Dalam Saft' or 'No.') */
  value?: string;
  /** Used when kind === 'number' (minimum starting number, default 1) */
  startFrom?: number;
  /** Optional maximum number when kind === 'number' */
  maxValue?: number;
  /** Used when kind === 'choice' (user-defined comma-separated labels, e.g. ['Kanan', 'Kiri']) */
  options?: string[];
  /** Maps matched token to warehouse coordinates ('tier', 'box', 'stack', or 'none' label only) */
  role?: CustomLocationSegmentRole;
  /** Allow this segment to be omitted in location strings */
  optional?: boolean;
}

export interface CustomLocationRule {
  id: string;
  name: string;
  matchType: 'contains' | 'prefix';
  patterns: string[];
  rackArea: string;
  defaultBox?: number;
  defaultTier?: number;
  parseOrder?: 'auto' | 'box-tier' | 'tier-box';
  /** 'simple' (default legacy matchType/patterns) or 'template' (custom token sequence builder) */
  mode?: 'simple' | 'template';
  /** Ordered sequence of segments when mode === 'template' */
  segments?: CustomLocationSegment[];
  enabled: boolean;
  createdAt?: string;
}

export interface AppSettings {
  themeMode: ThemeMode;
  colorRules: ColorRule[];
  warehouseLayout: WarehouseLayout;
  dimensionTypes: PartDimensionType[];
  searchSynonyms?: SearchSynonymGroup[];
  customLocationRules?: CustomLocationRule[];
  defaultPageSize: number;
  defaultMatchMode?: SmartMatchMode;
  showColumnFilters: boolean;
  pinSearchToolbar?: boolean;
  autoBackup: AutoBackupSettings;
}

export interface SyncBundle {
  version: number;
  exportedAt: string;
  sourceLabel: string;
  parts: SparePart[];
  machines: Machine[];
  dimensionRefs: SavedDimensionRef[];
  partOverrides?: PartOverride[];
  settings?: Partial<AppSettings>;
  meta?: Partial<AppMeta>;
}

export interface BackupSnapshot {
  id: string;
  label: string;
  createdAt: string;
  reason: 'manual' | 'auto-interval' | 'auto-import';
  partsCount: number;
  machinesCount: number;
  sizeBytes: number;
  bundle: SyncBundle;
}

export interface PartFieldChange {
  field: string;
  before: string;
  after: string;
}

export interface PartDiffItem {
  kode: string;
  namaBarang: string;
  status: 'added' | 'removed' | 'modified';
  changes?: PartFieldChange[];
  before?: SparePart;
  after?: SparePart;
}

export interface MachineDiffItem {
  code: string;
  name: string;
  status: 'added' | 'removed' | 'modified';
  changes?: PartFieldChange[];
  before?: Machine;
  after?: Machine;
}

export interface ImportDiffSummary {
  mode: 'update' | 'replace';
  sourceLabel: string;
  partsAdded: PartDiffItem[];
  partsModified: PartDiffItem[];
  partsRemoved: PartDiffItem[];
  partsUnchangedCount: number;
  machinesAdded: MachineDiffItem[];
  machinesModified: MachineDiffItem[];
  machinesRemoved: MachineDiffItem[];
  dimensionRefsAddedCount: number;
  overrideMatches?: ImportOverrideMatch[];
  duplicateKodes?: string[];
  mergedParts: SparePart[];
  mergedMachines: Machine[];
  mergedDimensionRefs: SavedDimensionRef[];
}

export interface ImportLogPartItem {
  kode: string;
  namaBarang: string;
  status: 'added' | 'removed' | 'modified';
  changes?: PartFieldChange[];
  saldoBefore?: string;
  saldoAfter?: string;
  machineCode?: string;
  satuan?: string;
  lokasi?: string;
}

export interface ImportLogEntry {
  id: string;
  timestamp: string;
  sourceLabel: string;
  mode: 'update' | 'replace';
  totalBefore: number;
  totalAfter: number;
  addedCount: number;
  modifiedCount: number;
  removedCount: number;
  unchangedCount: number;
  saldoChangedCount: number;
  partsAdded: ImportLogPartItem[];
  partsModified: ImportLogPartItem[];
  partsRemoved: ImportLogPartItem[];
}

export interface ParsedLocation {
  raw: string;
  /** Canonical rack unit ID, e.g. 'A.1', 'B.3', 'E.1', 'VIII', 'IX' */
  area: string | null;
  /** Rack group prefix when numbered, e.g. 'A' for 'A.1' */
  group?: string | null;
  /** Rack number inside group when numbered, e.g. 1 for 'A.1' */
  rackNumber?: number | null;
  /** Box number within the tier (null when full-tier large part without a box, e.g. 'A.1 - 5') */
  box: number | null;
  /** Vertical tier / shelf level (1-based) */
  tier: number | null;
  tierLabel?: string;
  /** True when a tier is given without a box number (large item spanning all boxes in that tier) */
  isFullTier?: boolean;
  /** Stacked box position within the same tier cell ('atas' | 'bawah') when 2 boxes are stacked */
  stackPos?: 'atas' | 'bawah' | null;
  subSlot: number | null;
  suffix: string;
  relocationNote: string;
}

export interface LocationSpaceUndoItem {
  partId: string;
  kode: string;
  prevLokasi: string;
  nextLokasi: string;
  hadOverrideBefore: boolean;
  prevOverride: PartOverride | null;
}

export interface LocationSpaceUndoBatch {
  id: string;
  timestamp: string;
  label: string;
  items: LocationSpaceUndoItem[];
}

