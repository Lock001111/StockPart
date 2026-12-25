import type {
  AppSettings,
  ColorRule,
  ColumnFilters,
  PartDimensionType,
  SearchSynonymGroup,
  WarehouseLayout,
} from '../types';

export const SEED_VERSION = 1;
export const SETTINGS_VERSION = 3;

export const DEFAULT_COLOR_RULES: ColorRule[] = [
  {
    key: 'new',
    name: 'Hijau',
    label: 'Stok baru datang',
    bgLight: '#FFFFFF',
    textLight: '#15803D',
    bgDark: '#0F172A',
    textDark: '#4ADE80',
    swatchHex: '#16A34A',
    excelBgHex: 'FFFFFF',
    excelTextHex: '15803D',
    isDefault: true,
  },
  {
    key: 'available',
    name: 'Biru',
    label: 'Stok masih ada',
    bgLight: '#FFFFFF',
    textLight: '#1D4ED8',
    bgDark: '#0F172A',
    textDark: '#60A5FA',
    swatchHex: '#2563EB',
    excelBgHex: 'FFFFFF',
    excelTextHex: '1D4ED8',
    isDefault: true,
  },
  {
    key: 'empty',
    name: 'Hitam',
    label: 'Stok kosong',
    bgLight: '#FFFFFF',
    textLight: '#0F172A',
    bgDark: '#0F172A',
    textDark: '#E2E8F0',
    swatchHex: '#0F172A',
    excelBgHex: 'FFFFFF',
    excelTextHex: '0F172A',
    isDefault: true,
  },
  {
    key: 'amber',
    name: 'Kuning',
    label: '',
    bgLight: '#FFFFFF',
    textLight: '#A16207',
    bgDark: '#0F172A',
    textDark: '#FACC15',
    swatchHex: '#CA8A04',
    excelBgHex: 'FFFFFF',
    excelTextHex: 'A16207',
    isDefault: true,
  },
  {
    key: 'red',
    name: 'Merah',
    label: '',
    bgLight: '#FFFFFF',
    textLight: '#DC2626',
    bgDark: '#0F172A',
    textDark: '#F87171',
    swatchHex: '#DC2626',
    excelBgHex: 'FFFFFF',
    excelTextHex: 'DC2626',
    isDefault: true,
  },
  {
    key: 'purple',
    name: 'Ungu',
    label: '',
    bgLight: '#FFFFFF',
    textLight: '#7E22CE',
    bgDark: '#0F172A',
    textDark: '#C084FC',
    swatchHex: '#9333EA',
    excelBgHex: 'FFFFFF',
    excelTextHex: '7E22CE',
    isDefault: true,
  },
  {
    key: 'orange',
    name: 'Oranye',
    label: '',
    bgLight: '#FFFFFF',
    textLight: '#C2410C',
    bgDark: '#0F172A',
    textDark: '#FB923C',
    swatchHex: '#EA580C',
    excelBgHex: 'FFFFFF',
    excelTextHex: 'C2410C',
    isDefault: true,
  },
];

/**
 * Default warehouse grid layout matching real rack prefixes in the attached CSV
 * (A, B, C, E, I–IX, plus Guard Room 10x5 bottom-left and Door right beside it).
 * Users can freely edit/redraw every zone inside Pengaturan.
 */
export const DEFAULT_WAREHOUSE_LAYOUT: WarehouseLayout = {
  cols: 28,
  rows: 16,
  zones: [
    // Guard room bottom-left 10x5 (as described by user example)
    {
      id: 'zone-guard',
      kind: 'room',
      label: 'Ruang Penjaga Gudang',
      x: 0,
      y: 11,
      w: 10,
      h: 5,
      note: 'Pos jaga dan meja catatan keluar/masuk sparepart',
    },
    // Entrance door right next to guard room
    {
      id: 'zone-door',
      kind: 'door',
      label: 'Pintu',
      x: 10,
      y: 13,
      w: 2,
      h: 3,
      note: 'Pintu masuk utama gudang',
    },
    // Area A cabinet right next to door (3x1 grid, up to 5 boxes x 5 tiers)
    {
      id: 'rack-A',
      kind: 'rack',
      label: 'Lemari A',
      rackArea: 'A',
      x: 13,
      y: 13,
      w: 3,
      h: 1,
      boxes: 5,
      tiers: 5,
      note: 'Sebelah kanan pintu utama (mis. A.1-5)',
    },
    {
      id: 'rack-B',
      kind: 'rack',
      label: 'Lemari B',
      rackArea: 'B',
      x: 17,
      y: 13,
      w: 4,
      h: 1,
      boxes: 6,
      tiers: 6,
      note: 'Deret selatan sebelah Lemari A',
    },
    {
      id: 'rack-C',
      kind: 'rack',
      label: 'Lemari C',
      rackArea: 'C',
      x: 22,
      y: 11,
      w: 5,
      h: 2,
      boxes: 6,
      tiers: 6,
      note: 'Rak komponen umum sisi tenggara',
    },
    {
      id: 'rack-E',
      kind: 'rack',
      label: 'Lemari E',
      rackArea: 'E',
      x: 0,
      y: 7,
      w: 4,
      h: 2,
      boxes: 4,
      tiers: 5,
      note: 'Area barat di atas ruang penjaga',
    },
    // Roman numeral racks (I - IX) along north and center aisles
    {
      id: 'rack-I',
      kind: 'rack',
      label: 'Rak I',
      rackArea: 'I',
      x: 1,
      y: 1,
      w: 3,
      h: 2,
      boxes: 4,
      tiers: 5,
    },
    {
      id: 'rack-II',
      kind: 'rack',
      label: 'Rak II',
      rackArea: 'II',
      x: 5,
      y: 1,
      w: 3,
      h: 2,
      boxes: 4,
      tiers: 5,
    },
    {
      id: 'rack-III',
      kind: 'rack',
      label: 'Rak III',
      rackArea: 'III',
      x: 9,
      y: 1,
      w: 3,
      h: 2,
      boxes: 4,
      tiers: 5,
    },
    {
      id: 'rack-IV',
      kind: 'rack',
      label: 'Rak IV',
      rackArea: 'IV',
      x: 13,
      y: 1,
      w: 3,
      h: 2,
      boxes: 4,
      tiers: 5,
    },
    {
      id: 'rack-V',
      kind: 'rack',
      label: 'Rak V',
      rackArea: 'V',
      x: 17,
      y: 1,
      w: 3,
      h: 2,
      boxes: 4,
      tiers: 5,
    },
    {
      id: 'rack-VI',
      kind: 'rack',
      label: 'Rak VI',
      rackArea: 'VI',
      x: 21,
      y: 1,
      w: 3,
      h: 2,
      boxes: 4,
      tiers: 5,
    },
    {
      id: 'rack-VII',
      kind: 'rack',
      label: 'Rak VII',
      rackArea: 'VII',
      x: 6,
      y: 5,
      w: 4,
      h: 2,
      boxes: 5,
      tiers: 5,
    },
    {
      id: 'rack-VIII',
      kind: 'rack',
      label: 'Rak VIII',
      rackArea: 'VIII',
      x: 12,
      y: 5,
      w: 4,
      h: 2,
      boxes: 5,
      tiers: 5,
    },
    {
      id: 'rack-IX',
      kind: 'rack',
      label: 'Rak IX',
      rackArea: 'IX',
      x: 18,
      y: 5,
      w: 4,
      h: 2,
      boxes: 5,
      tiers: 5,
    },
    {
      id: 'zone-aisle-main',
      kind: 'aisle',
      label: 'Lorong Utama',
      x: 0,
      y: 9,
      w: 28,
      h: 1,
    },
  ],
};

export const DEFAULT_SEARCH_SYNONYMS: SearchSynonymGroup[] = [
  {
    id: 'syn_oring',
    label: 'O-Ring',
    terms: ['o-ring', 'oring', 'o ring'],
    enabled: true,
  },
  {
    id: 'syn_lipseal',
    label: 'Lip Seal',
    terms: ['lip seal', 'lipseal', 'v-ring', 'u-cup'],
    enabled: true,
  },
  {
    id: 'syn_oilseal',
    label: 'Oil Seal',
    terms: ['oil seal', 'oilseal', 'tc seal', 'shaft seal'],
    enabled: true,
  },
  {
    id: 'syn_bearing',
    label: 'Bearing',
    terms: ['bearing', 'laher', 'ball bearing'],
    enabled: true,
  },
  {
    id: 'syn_vbelt',
    label: 'V-Belt',
    terms: ['v-belt', 'vbelt', 'v belt'],
    enabled: true,
  },
  {
    id: 'syn_inverter',
    label: 'Inverter / VFD',
    terms: ['inverter', 'vfd', 'vsd'],
    enabled: true,
  },
  {
    id: 'syn_mcb',
    label: 'MCB / Breaker',
    terms: ['mcb', 'circuit breaker'],
    enabled: true,
  },
];

export const DEFAULT_DIMENSION_TYPES: PartDimensionType[] = [
  {
    id: 'oring',
    name: 'O-Ring',
    category: 'mechanical',
    template: 'torus',
    keywords: ['o-ring', 'oring', 'o ring'],
    params: [
      { key: 'CS', label: 'Tebal Karet / Cross Section (CS)', shortLabel: 'CS', unit: 'mm', role: 'cs', inputType: 'number', required: true },
      { key: 'ID', label: 'Diameter Dalam (ID)', shortLabel: 'ID', unit: 'mm', role: 'id', inputType: 'number', required: true },
      { key: 'OD', label: 'Diameter Luar (OD)', shortLabel: 'OD', unit: 'mm', role: 'od', inputType: 'number', required: true },
    ],
    dimensionOrder: ['CS', 'ID'],
    autoCalcMode: 'torus',
    autoParamKey: 'OD',
    sampleValues: { CS: 2, ID: 15, OD: 19 },
    notes: 'Rumus standar: OD = ID + (2 × CS). Contoh: 2×15 mm memiliki OD 19 mm.',
  },
  {
    id: 'lip_seal',
    name: 'Lip Seal',
    category: 'mechanical',
    template: 'lip_seal',
    keywords: ['lip seal', 'lipseal', 'v-ring', 'u-cup', 'wiper seal'],
    params: [
      { key: 'ID', label: 'Diameter Dalam / Shaft (ID)', shortLabel: 'ID', unit: 'mm', role: 'id', inputType: 'number', required: true },
      { key: 'OD', label: 'Diameter Luar / Housing (OD)', shortLabel: 'OD', unit: 'mm', role: 'od', inputType: 'number', required: true },
      { key: 'W', label: 'Tebal / Tinggi (T)', shortLabel: 'T', unit: 'mm', role: 'width', inputType: 'number', required: true },
    ],
    dimensionOrder: ['ID', 'OD', 'W'],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: { ID: 40, OD: 50, W: 25 },
    notes: 'Susunan standar: ID × OD × Tebal. Tidak ada parameter otomatis; sesuaikan langsung di Pengaturan.',
  },
  {
    id: 'oil_seal',
    name: 'Oil Seal',
    category: 'mechanical',
    template: 'oil_seal',
    keywords: ['oil seal', 'oilseal', 'tc seal', 'shaft seal'],
    params: [
      { key: 'ID', label: 'Diameter Dalam / As (ID)', shortLabel: 'ID', unit: 'mm', role: 'id', inputType: 'number', required: true },
      { key: 'OD', label: 'Diameter Luar / Rumah (OD)', shortLabel: 'OD', unit: 'mm', role: 'od', inputType: 'number', required: true },
      { key: 'W', label: 'Lebar / Tebal (B)', shortLabel: 'B', unit: 'mm', role: 'width', inputType: 'number', required: true },
    ],
    dimensionOrder: ['ID', 'OD', 'W'],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: { ID: 25, OD: 42, W: 7 },
    notes: 'Contoh TC 25×42×7 berarti ID=25 mm, OD=42 mm, Lebar=7 mm.',
  },
  {
    id: 'bearing',
    name: 'Bearing (Bola Radial)',
    category: 'mechanical',
    template: 'bearing',
    keywords: ['bearing', 'laher', 'ball bearing'],
    params: [
      { key: 'ID', label: 'Bore / Diameter Dalam (d)', shortLabel: 'ID', unit: 'mm', role: 'id', inputType: 'number', required: true },
      { key: 'OD', label: 'Diameter Luar (D)', shortLabel: 'OD', unit: 'mm', role: 'od', inputType: 'number', required: true },
      { key: 'W', label: 'Lebar (B)', shortLabel: 'B', unit: 'mm', role: 'width', inputType: 'number', required: true },
    ],
    dimensionOrder: ['ID', 'OD', 'W'],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: { ID: 20, OD: 47, W: 14 },
    notes: 'Contoh seri 6204: d=20 mm, D=47 mm, B=14 mm.',
  },
  {
    id: 'inverter',
    name: 'Inverter / VFD',
    category: 'electrical',
    template: 'electrical',
    keywords: ['inverter', 'vfd', 'vsd'],
    params: [
      { key: 'KW', label: 'Daya Rating', shortLabel: 'kW', unit: 'kW', role: 'spec', inputType: 'number', placeholder: 'cth: 1.5, 2.2, 5.5', required: true },
      { key: 'VIN', label: 'Tegangan Input', shortLabel: 'Input', unit: 'V', role: 'spec', inputType: 'select', options: ['1P 220V', '3P 380V', '3P 220V'], required: false },
      { key: 'BRAND', label: 'Merk', shortLabel: 'Merk', unit: '', role: 'spec', inputType: 'text', placeholder: 'cth: Delta, Omron, ABB', required: false },
    ],
    dimensionOrder: [],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: {},
    notes: 'Komponen elektrik: isi minimal Daya (kW). Filter Tegangan & Merk bersifat opsional.',
  },
  {
    id: 'mcb',
    name: 'MCB / Circuit Breaker',
    category: 'electrical',
    template: 'electrical',
    keywords: ['mcb', 'circuit breaker'],
    params: [
      { key: 'AMP', label: 'Arus Rating', shortLabel: 'A', unit: 'A', role: 'spec', inputType: 'number', placeholder: 'cth: 6, 10, 16, 32', required: true },
      { key: 'POLE', label: 'Jumlah Pole', shortLabel: 'Pole', unit: '', role: 'spec', inputType: 'select', options: ['1P', '2P', '3P', '4P'], required: false },
      { key: 'BRAND', label: 'Merk', shortLabel: 'Merk', unit: '', role: 'spec', inputType: 'text', placeholder: 'cth: Schneider, ABB', required: false },
    ],
    dimensionOrder: [],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: {},
    notes: 'Komponen elektrik: isi minimal Arus (A). Pole & Merk bersifat opsional.',
  },
  {
    id: 'sensor',
    name: 'Sensor (Proximity / Photo)',
    category: 'electrical',
    template: 'electrical',
    keywords: ['sensor', 'proximity', 'photoelectric'],
    params: [
      { key: 'OUT', label: 'Tipe Output', shortLabel: 'Output', unit: '', role: 'spec', inputType: 'select', options: ['NPN', 'PNP', 'Relay', 'Analog'], required: true },
      { key: 'VOLT', label: 'Tegangan Kerja', shortLabel: 'V', unit: '', role: 'spec', inputType: 'select', options: ['12-24VDC', '24VDC', '220VAC'], required: false },
      { key: 'CONTACT', label: 'Kontak', shortLabel: 'Kontak', unit: '', role: 'spec', inputType: 'select', options: ['NO', 'NC', 'NO/NC'], required: false },
      { key: 'DIST', label: 'Jarak Deteksi', shortLabel: 'Jarak', unit: 'mm', role: 'spec', inputType: 'number', placeholder: 'cth: 4, 8, 12', required: false },
    ],
    dimensionOrder: [],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: {},
    notes: 'Komponen elektrik: pilih Tipe Output (wajib) lalu persempit dengan Tegangan, Kontak, atau Jarak Deteksi.',
  },
];

export const EMPTY_COLUMN_FILTERS: ColumnFilters = {
  kode: '',
  machineCode: '',
  machineLocation: '',
  namaBarang: '',
  satuan: '',
  saldo: '',
  lokasi: '',
  kategori: '',
  colorKey: '',
  hashtag: '',
};

export const DEFAULT_AUTO_BACKUP: AppSettings['autoBackup'] = {
  enabled: true,
  intervalHours: 24,
  maxSnapshots: 5,
  backupOnImport: true,
  autoDownloadFile: false,
  lastBackupAt: null,
};

export const DEFAULT_SETTINGS: AppSettings = {
  themeMode: 'system',
  colorRules: DEFAULT_COLOR_RULES,
  warehouseLayout: DEFAULT_WAREHOUSE_LAYOUT,
  dimensionTypes: DEFAULT_DIMENSION_TYPES,
  searchSynonyms: DEFAULT_SEARCH_SYNONYMS,
  defaultPageSize: 50,
  defaultMatchMode: 'or',
  showColumnFilters: true,
  pinSearchToolbar: true,
  autoBackup: DEFAULT_AUTO_BACKUP,
};

export function formatTimestampId(iso: string | null | undefined): string {
  if (!iso) return 'Belum pernah';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return iso;
  }
}

export function formatSaldoId(val: number | null | undefined, fallbackRaw?: string): string {
  if (val === null || val === undefined || Number.isNaN(val)) {
    return fallbackRaw ? fallbackRaw : '0';
  }
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: Number.isInteger(val) ? 0 : 1,
    maximumFractionDigits: 3,
  }).format(val);
}

/** Generate dynamic pagination sizes scaling to total filtered row count */
export function buildPageSizeOptions(total: number): number[] {
  const base = [25, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
  const opts = base.filter((n) => n < total);
  if (total > 0 && !opts.includes(total)) {
    opts.push(total);
  }
  return opts.length > 0 ? opts : [25];
}
