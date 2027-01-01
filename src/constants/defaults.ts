import type {
  AppSettings,
  ColorRule,
  ColumnFilters,
  PartDimensionType,
  SearchSynonymGroup,
  WarehouseLayout,
} from '../types';

export const SEED_VERSION = 1;
export const SETTINGS_VERSION = 8;
export const DEFAULT_UMUM_MACHINE_NAME = 'Umum / Tanpa Kode Mesin';

export function normalizePartCategory(
  raw: string | undefined,
  fallback: 'SPAREPART' | 'SUBKODE',
): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return fallback;
  const upper = trimmed.toUpperCase();
  if (upper === 'SPAREPART' || upper === 'UMUM') return 'SPAREPART';
  if (upper === 'SUBKODE') return 'SUBKODE';
  return trimmed;
}

export const DEFAULT_COLOR_RULES: ColorRule[] = [
  {
    key: 'empty',
    name: 'Hitam',
    label: 'Stok kosong',
    bgLight: '#FFFFFF',
    textLight: '#0F172A',
    bgDark: '#0F172A',
    textDark: '#E2E8F0',
    swatchHex: '#000000',
    excelBgHex: 'FFFFFF',
    excelTextHex: '000000',
    matchHexes: ['000000'],
    isDefault: true,
  },
  {
    key: 'putih',
    name: 'Putih',
    label: '',
    bgLight: '#FFFFFF',
    textLight: '#475569',
    bgDark: '#0F172A',
    textDark: '#F8FAFC',
    swatchHex: '#FFFFFF',
    excelBgHex: '1E293B',
    excelTextHex: 'FFFFFF',
    matchHexes: ['FFFFFF'],
    isDefault: true,
  },
  {
    key: 'biru-muda',
    name: 'Biru Muda',
    label: 'Stok masih ada',
    bgLight: '#FFFFFF',
    textLight: '#0E7490',
    bgDark: '#0F172A',
    textDark: '#67E8F9',
    swatchHex: '#00FFFF',
    excelBgHex: 'FFFFFF',
    excelTextHex: '00FFFF',
    matchHexes: ['00FFFF', '66FFFF', '23B8DC'],
    isDefault: true,
  },
  {
    key: 'biru-tua',
    name: 'Biru Tua',
    label: '',
    bgLight: '#FFFFFF',
    textLight: '#1D4ED8',
    bgDark: '#0F172A',
    textDark: '#60A5FA',
    swatchHex: '#00CCCC',
    excelBgHex: 'FFFFFF',
    excelTextHex: '00CCCC',
    matchHexes: ['00CCCC', '00CCFF', '0070C0', '0000FF', '000080', '1D4ED8'],
    isDefault: true,
  },
  {
    key: 'new',
    name: 'Hijau',
    label: 'Stok baru datang',
    bgLight: '#FFFFFF',
    textLight: '#15803D',
    bgDark: '#0F172A',
    textDark: '#4ADE80',
    swatchHex: '#00FF00',
    excelBgHex: 'FFFFFF',
    excelTextHex: '00FF00',
    matchHexes: ['00FF00', '00FF66', '20FF33', '66FF00', '33FF99'],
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
    swatchHex: '#FFFF00',
    excelBgHex: 'FFFFFF',
    excelTextHex: 'FFFF00',
    matchHexes: ['FFFF00'],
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
    swatchHex: '#FF950E',
    excelBgHex: 'FFFFFF',
    excelTextHex: 'FF950E',
    matchHexes: ['FF950E'],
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
    swatchHex: '#FF0000',
    excelBgHex: 'FFFFFF',
    excelTextHex: 'FF0000',
    matchHexes: ['FF0000'],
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
    swatchHex: '#800080',
    excelBgHex: 'FFFFFF',
    excelTextHex: '800080',
    matchHexes: ['800080', 'FF00FF'],
    isDefault: true,
  },
];

export function normalizeHex6(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().replace(/^#/, '').toUpperCase();
  if (/^[0-9A-F]{6}$/.test(cleaned)) return cleaned;
  if (/^[0-9A-F]{3}$/.test(cleaned)) {
    return cleaned
      .split('')
      .map((ch) => ch + ch)
      .join('');
  }
  return undefined;
}

function getRelativeLuminance(hex: string | undefined): number {
  const clean = normalizeHex6(hex);
  if (!clean) return 0.5;
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return (max + min) / 2;
}

/** True when a swatch hex is so bright (e.g. #FFFFFF) it needs a dark backing (#1E293B) on light UI */
export function isLightSwatch(hex: string | undefined): boolean {
  return getRelativeLuminance(hex) >= 0.85;
}

/** Ensures rule label/row text stays legible on both light and dark UI surfaces (especially Putih) */
export function getAdaptiveRuleTextColor(rule: ColorRule, isDark: boolean): string {
  const candidate = isDark ? rule.textDark : rule.textLight;
  const lum = getRelativeLuminance(candidate);
  if (!isDark && lum >= 0.82) return '#334155';
  if (isDark && lum <= 0.18) return '#E2E8F0';
  return candidate;
}

/**
 * Migrate v1/v2/v3 color rules into v4 without losing user-edited labels/names/custom rules.
 * Splits legacy `available` (Biru) into `biru-muda` + `biru-tua`, adds `putih`,
 * and fills missing calibrated `matchHexes`.
 */
export function migrateColorRules(saved: ColorRule[] | undefined): ColorRule[] {
  if (!Array.isArray(saved) || saved.length === 0) {
    return DEFAULT_COLOR_RULES.map((r) => ({ ...r, matchHexes: [...(r.matchHexes || [])] }));
  }

  const savedByKey = new Map(saved.map((r) => [r.key, r]));
  const legacyAvailable = savedByKey.get('available');
  const defaultKeys = new Set(DEFAULT_COLOR_RULES.map((r) => r.key));
  const merged: ColorRule[] = [];

  for (const def of DEFAULT_COLOR_RULES) {
    const existing = savedByKey.get(def.key);
    if (existing) {
      const normalizedHexes = Array.from(
        new Set(
          (Array.isArray(existing.matchHexes) && existing.matchHexes.length > 0
            ? existing.matchHexes
            : def.matchHexes || []
          )
            .map((h) => normalizeHex6(h))
            .filter((h): h is string => Boolean(h)),
        ),
      );
      merged.push({
        ...def,
        ...existing,
        matchHexes: normalizedHexes,
        isDefault: true,
      });
    } else if (def.key === 'biru-muda' && legacyAvailable) {
      merged.push({
        ...def,
        label: legacyAvailable.label || def.label,
        matchHexes: [...(def.matchHexes || [])],
      });
    } else {
      merged.push({
        ...def,
        matchHexes: [...(def.matchHexes || [])],
      });
    }
  }

  // Preserve any custom user-created rules (excluding legacy 'available' which was split)
  for (const r of saved) {
    if (defaultKeys.has(r.key) || r.key === 'available') continue;
    merged.push({
      ...r,
      matchHexes: Array.isArray(r.matchHexes)
        ? Array.from(
            new Set(r.matchHexes.map((h) => normalizeHex6(h)).filter((h): h is string => Boolean(h))),
          )
        : [],
    });
  }

  return merged;
}

/**
 * Default warehouse grid layout matching real rack IDs in the dataset:
 * - Letter-group racks (A.1–A.5, B.1–B.5, C.1–C.5, E.1) default vertical (1×N),
 *   paired side-by-side with 1 empty column every 2 racks and 2 empty columns between groups.
 * - Roman numeral racks (I–IX) default horizontal (N×1) with 2 empty cells gap.
 * - Guard Room (10×5) & Door sit cleanly below the main aisle.
 */
export const DEFAULT_WAREHOUSE_LAYOUT: WarehouseLayout = {
  cols: 40,
  rows: 22,
  zones: [
    // Kelompok Rak A (A.1 - A.5) vertical, paired adjacent, 1-col gap every 2 racks
    { id: 'rack-A.1', kind: 'rack', label: 'Rak A.1', rackArea: 'A.1', x: 1, y: 1, w: 1, h: 5, boxes: 5, tiers: 5 },
    { id: 'rack-A.2', kind: 'rack', label: 'Rak A.2', rackArea: 'A.2', x: 2, y: 1, w: 1, h: 5, boxes: 5, tiers: 5 },
    { id: 'rack-A.3', kind: 'rack', label: 'Rak A.3', rackArea: 'A.3', x: 4, y: 1, w: 1, h: 5, boxes: 5, tiers: 5 },
    { id: 'rack-A.4', kind: 'rack', label: 'Rak A.4', rackArea: 'A.4', x: 5, y: 1, w: 1, h: 5, boxes: 5, tiers: 5 },
    { id: 'rack-A.5', kind: 'rack', label: 'Rak A.5', rackArea: 'A.5', x: 7, y: 1, w: 1, h: 5, boxes: 5, tiers: 5 },
    // Kelompok Rak B (B.1 - B.5) vertical snake (max 5/col), 2-col gap from A
    { id: 'rack-B.1', kind: 'rack', label: 'Rak B.1', rackArea: 'B.1', x: 10, y: 1, w: 2, h: 5, boxes: 8, tiers: 5 },
    { id: 'rack-B.2', kind: 'rack', label: 'Rak B.2', rackArea: 'B.2', x: 12, y: 1, w: 2, h: 5, boxes: 8, tiers: 5 },
    { id: 'rack-B.3', kind: 'rack', label: 'Rak B.3', rackArea: 'B.3', x: 15, y: 1, w: 2, h: 5, boxes: 8, tiers: 5 },
    { id: 'rack-B.4', kind: 'rack', label: 'Rak B.4', rackArea: 'B.4', x: 17, y: 1, w: 2, h: 5, boxes: 6, tiers: 5 },
    { id: 'rack-B.5', kind: 'rack', label: 'Rak B.5', rackArea: 'B.5', x: 20, y: 1, w: 2, h: 5, boxes: 9, tiers: 5 },
    // Kelompok Rak C (C.1 - C.5) vertical snake (max 5/col), 2-col gap from B
    { id: 'rack-C.1', kind: 'rack', label: 'Rak C.1', rackArea: 'C.1', x: 24, y: 1, w: 2, h: 5, boxes: 9, tiers: 5 },
    { id: 'rack-C.2', kind: 'rack', label: 'Rak C.2', rackArea: 'C.2', x: 26, y: 1, w: 2, h: 5, boxes: 8, tiers: 5 },
    { id: 'rack-C.3', kind: 'rack', label: 'Rak C.3', rackArea: 'C.3', x: 29, y: 1, w: 2, h: 5, boxes: 8, tiers: 5 },
    { id: 'rack-C.4', kind: 'rack', label: 'Rak C.4', rackArea: 'C.4', x: 31, y: 1, w: 2, h: 5, boxes: 8, tiers: 5 },
    { id: 'rack-C.5', kind: 'rack', label: 'Rak C.5', rackArea: 'C.5', x: 34, y: 1, w: 2, h: 5, boxes: 10, tiers: 5 },
    // Kelompok Rak E (E.1) vertical, 2-col gap from C
    { id: 'rack-E.1', kind: 'rack', label: 'Rak E.1', rackArea: 'E.1', x: 38, y: 1, w: 1, h: 3, boxes: 3, tiers: 5 },
    // Roman numeral racks (I - V) horizontal snake (max 5/row), 2-row gap from letter racks
    { id: 'rack-I', kind: 'rack', label: 'Rak I', rackArea: 'I', x: 1, y: 8, w: 5, h: 2, boxes: 6, tiers: 5 },
    { id: 'rack-II', kind: 'rack', label: 'Rak II', rackArea: 'II', x: 8, y: 8, w: 5, h: 1, boxes: 5, tiers: 4 },
    { id: 'rack-III', kind: 'rack', label: 'Rak III', rackArea: 'III', x: 15, y: 8, w: 5, h: 2, boxes: 6, tiers: 5 },
    { id: 'rack-IV', kind: 'rack', label: 'Rak IV', rackArea: 'IV', x: 22, y: 8, w: 5, h: 2, boxes: 9, tiers: 4 },
    { id: 'rack-V', kind: 'rack', label: 'Rak V', rackArea: 'V', x: 29, y: 8, w: 5, h: 1, boxes: 5, tiers: 4 },
    // Roman numeral racks (VI - IX) horizontal snake (max 5/row), 2-row gap below row I-V
    { id: 'rack-VI', kind: 'rack', label: 'Rak VI', rackArea: 'VI', x: 1, y: 12, w: 4, h: 1, boxes: 4, tiers: 4 },
    { id: 'rack-VII', kind: 'rack', label: 'Rak VII', rackArea: 'VII', x: 7, y: 12, w: 5, h: 2, boxes: 6, tiers: 5 },
    { id: 'rack-VIII', kind: 'rack', label: 'Rak VIII', rackArea: 'VIII', x: 14, y: 12, w: 5, h: 2, boxes: 6, tiers: 4 },
    { id: 'rack-IX', kind: 'rack', label: 'Rak IX', rackArea: 'IX', x: 21, y: 12, w: 5, h: 2, boxes: 6, tiers: 5 },
    // Main aisle
    { id: 'zone-aisle-main', kind: 'aisle', label: 'Lorong Utama', x: 0, y: 15, w: 40, h: 1 },
    // Guard room bottom-left 10x5
    { id: 'zone-guard', kind: 'room', label: 'Ruang Penjaga Gudang', x: 0, y: 17, w: 10, h: 5, note: 'Pos jaga dan meja catatan keluar/masuk sparepart' },
    // Entrance door right next to guard room
    { id: 'zone-door', kind: 'door', label: 'Pintu', x: 10, y: 19, w: 2, h: 3, note: 'Pintu masuk utama gudang' },
  ],
};

export const DEFAULT_SEARCH_SYNONYMS: SearchSynonymGroup[] = [
  // Strictly scoped 1-part-type spelling/typo/exact-equivalent groups (no mixing distinct subtypes)
  { id: 'syn_oring', label: 'O-Ring', terms: ['o-ring', 'oring', 'o ring', 'o-seal'], enabled: true },
  { id: 'syn_lipseal', label: 'Lip Seal', terms: ['lip seal', 'lipseal'], enabled: true },
  { id: 'syn_oilseal', label: 'Oil Seal', terms: ['oil seal', 'oilseal'], enabled: true },
  { id: 'syn_mechseal', label: 'Mechanical Seal', terms: ['mechanical seal', 'mech. seal', 'mekanikal seal'], enabled: true },
  { id: 'syn_bearing', label: 'Bearing', terms: ['bearing', 'bering', 'laher', 'lager', 'laker'], enabled: true },
  { id: 'syn_pillow_block', label: 'Pillow Block', terms: ['pillow block', 'house bearing', 'plummer block'], enabled: true },
  { id: 'syn_vbelt', label: 'V-Belt', terms: ['v-belt', 'vbelt', 'v belt', 'v.belt', 'van belt'], enabled: true },
  { id: 'syn_timing_belt', label: 'Timing Belt', terms: ['timing belt', 'timming belt'], enabled: true },
  { id: 'syn_tooth_belt', label: 'Tooth Belt', terms: ['tooth belt', 'toothed belt', 'toot belt', 'tootbelt'], enabled: true },
  { id: 'syn_snap_ring', label: 'Snap Ring', terms: ['snap ring', 'snapring', 'circlip'], enabled: true },
  { id: 'syn_spring', label: 'Spring / Pegas', terms: ['spring', 'pegas', 'pir', 'peer'], enabled: true },
  { id: 'syn_gas_spring', label: 'Gas Spring', terms: ['gas spring', 'lift-o-mat', 'lift o mat'], enabled: true },
  { id: 'syn_flange', label: 'Flange', terms: ['flange', 'flendes'], enabled: true },
  { id: 'syn_elbow', label: 'Elbow', terms: ['elbow', 'elboch'], enabled: true },
  { id: 'syn_ferrule', label: 'Ferrule', terms: ['ferrule', 'ferule'], enabled: true },
  { id: 'syn_nipple', label: 'Nipple', terms: ['nipple', 'neple', 'neppel'], enabled: true },
  { id: 'syn_watermur', label: 'Water Mur', terms: ['water mur', 'watermur'], enabled: true },
  { id: 'syn_solenoid', label: 'Solenoid', terms: ['solenoid', 'selenoid', 'selenoide'], enabled: true },
  { id: 'syn_steamtrap', label: 'Steam Trap', terms: ['steam trap', 'steamtrap'], enabled: true },
  { id: 'syn_tusson_klep', label: 'Tusson Klep', terms: ['tusson klep', 'tosson klep'], enabled: true },
  { id: 'syn_contactor', label: 'Contactor', terms: ['contactor', 'kontaktor', 'contc.'], enabled: true },
  { id: 'syn_overload', label: 'Overload Relay', terms: ['overload', 'overloand', 'olr'], enabled: true },
  { id: 'syn_relay', label: 'Relay', terms: ['relay', 'realy', 'relais'], enabled: true },
  { id: 'syn_inverter', label: 'Inverter / VFD', terms: ['inverter', 'inventer', 'vfd', 'vsd'], enabled: true },
  { id: 'syn_mcb', label: 'MCB', terms: ['mcb', 'circuit breaker'], enabled: true },
  { id: 'syn_fuse', label: 'Fuse / Sekring', terms: ['fuse', 'sekring'], enabled: true },
  { id: 'syn_capacitor', label: 'Capacitor', terms: ['capacitor', 'capasitor', 'kapasitor', 'condensor'], enabled: true },
  { id: 'syn_trafo', label: 'Trafo', terms: ['trafo', 'travo', 'transformator'], enabled: true },
  { id: 'syn_thermocouple', label: 'Thermocouple', terms: ['thermocouple', 'thermokopel'], enabled: true },
  { id: 'syn_thermocontrol', label: 'Thermocontrol', terms: ['thermocontrol', 'thermokontrol'], enabled: true },
  { id: 'syn_proximity', label: 'Proximity Sensor', terms: ['proximity', 'proxymity'], enabled: true },
  { id: 'syn_encoder', label: 'Encoder', terms: ['encoder', 'encorder'], enabled: true },
  { id: 'syn_potensio', label: 'Potentiometer', terms: ['potentiometer', 'potensio'], enabled: true },
  { id: 'syn_carbon_brush', label: 'Carbon Brush', terms: ['carbon brush', 'brostel', 'coal brostel'], enabled: true },
  { id: 'syn_spie', label: 'Spie / Parallel Key', terms: ['parallel key', 'paralel key', 'spie'], enabled: true },
  { id: 'syn_baut', label: 'Baut', terms: ['baut', 'baul'], enabled: true },
  { id: 'syn_kopling', label: 'Kopling', terms: ['coupling', 'kopling', 'koupling'], enabled: true },
  { id: 'syn_klem', label: 'Klem', terms: ['clamp', 'klem', 'clam'], enabled: true },
  { id: 'syn_steker', label: 'Steker', terms: ['steker', 'stecker'], enabled: true },
  { id: 'syn_stopkontak', label: 'Stop Kontak', terms: ['stop kontak', 'stopkontak'], enabled: true },
  { id: 'syn_saklar', label: 'Saklar', terms: ['saklar', 'sakelar'], enabled: true },
  { id: 'syn_oli', label: 'Oli', terms: ['oli', 'olie'], enabled: true },
  { id: 'syn_selang', label: 'Selang / Tubing', terms: ['selang', 'slang', 'tubing', 'tube', 'hose'], enabled: true },
  { id: 'syn_matabor', label: 'Mata Bor', terms: ['mata bor', 'matabor'], enabled: true },
  { id: 'syn_batu_gerinda', label: 'Batu Gerinda', terms: ['batu gerinda', 'batu grenda'], enabled: true },
  { id: 'syn_roda_caster', label: 'Roda Caster', terms: ['roda caster', 'roda coster'], enabled: true },
  { id: 'syn_pressure_gauge', label: 'Pressure Gauge', terms: ['pressure gauge', 'press. gauge'], enabled: true },
  { id: 'syn_accu', label: 'Accu / Aki', terms: ['accu', 'aki'], enabled: true },
  { id: 'syn_baterai', label: 'Baterai', terms: ['baterai', 'battery'], enabled: true },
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
    keywords: ['oil seal', 'oilseal', 'tc seal', 'shaft seal', 'seal as', 'oil sill', 'sil as'],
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
    name: 'Bearing (Semua Jenis)',
    category: 'mechanical',
    template: 'bearing',
    keywords: [
      'bearing',
      'laher',
      'ball bearing',
      'needle bearing',
      'thrust bearing',
      'thrust ball',
      'thrust needle',
      'roller bearing',
      'tapered bearing',
      'cylindrical bearing',
      'spherical bearing',
      'self aligning',
      'angular contact',
      'pillow block',
      'flange bearing',
      'insert bearing',
      'cam follower',
      'ucp',
      'ucf',
      'ucfl',
      'axk',
    ],
    params: [
      { key: 'ID', label: 'Bore / Diameter Dalam (d)', shortLabel: 'd', unit: 'mm', role: 'id', inputType: 'number', required: true },
      { key: 'OD', label: 'Diameter Luar (D)', shortLabel: 'D', unit: 'mm', role: 'od', inputType: 'number', required: true },
      { key: 'W', label: 'Lebar / Tinggi (B / T)', shortLabel: 'B/T', unit: 'mm', role: 'width', inputType: 'number', required: true },
    ],
    dimensionOrder: ['ID', 'OD', 'W'],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: { ID: 20, OD: 47, W: 14 },
    notes: 'Pilih jenis bearing spesifik (Ball, Thrust, Needle, Tapered, Cylindrical, Spherical, UCP/UCF/UCFL, Insert UC, Cam Follower) agar skema 2D & 3D akurat.',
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
  // --- Mekanikal & Transmisi Tambahan ---
  {
    id: 'rod_wiper_seal',
    name: 'Rod / Wiper / Piston Seal',
    category: 'mechanical',
    template: 'rod_seal',
    keywords: ['rod seal', 'wiper seal', 'piston seal', 'hydraulic seal', 'pneumatic seal', 'seal hidrolik', 'sil hidrolik', 'seal pneumatik', 'sil pneumatik', 'dust seal', 'u-cup', 'dhs', 'uhs', 'uph', 'lbh', 'dki'],
    params: [
      { key: 'ID', label: 'Diameter Dalam (ID)', shortLabel: 'ID', unit: 'mm', role: 'id', inputType: 'number', required: true },
      { key: 'OD', label: 'Diameter Luar (OD)', shortLabel: 'OD', unit: 'mm', role: 'od', inputType: 'number', required: true },
      { key: 'W', label: 'Tebal / Tinggi (T)', shortLabel: 'T', unit: 'mm', role: 'width', inputType: 'number', required: true },
    ],
    dimensionOrder: ['ID', 'OD', 'W'],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: { ID: 25, OD: 33, W: 5 },
    notes: 'Susunan standar hidrolik/pneumatik DHS/UHS/UPH/PU: ID × OD × T (mm).',
  },
  {
    id: 'mechanical_seal',
    name: 'Mechanical Seal',
    category: 'other',
    template: 'generic',
    keywords: ['mechanical seal', 'mech. seal', 'mekanikal seal'],
    params: [
      { key: 'ID', label: 'Diameter As (ID)', shortLabel: 'ID', unit: 'mm', role: 'spec', inputType: 'number', placeholder: 'cth: 16, 20, 25', required: true },
      { key: 'MAT', label: 'Tipe / Material', shortLabel: 'Tipe', unit: '', role: 'spec', inputType: 'text', placeholder: 'cth: SiC/Carbon/Viton', required: false },
      { key: 'BRAND', label: 'Merk', shortLabel: 'Merk', unit: '', role: 'spec', inputType: 'text', placeholder: 'cth: EagleBurgmann, John Crane', required: false },
    ],
    dimensionOrder: [],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: {},
    notes: 'Mechanical seal pompa: isi minimal diameter as (ID mm).',
  },
  {
    id: 'bushing',
    name: 'Bushing / Sleeve / DU Bush',
    category: 'mechanical',
    template: 'bushing',
    keywords: ['bushing', 'du bush', 'mb bush', 'sleeve'],
    params: [
      { key: 'ID', label: 'Diameter Dalam (ID)', shortLabel: 'ID', unit: 'mm', role: 'id', inputType: 'number', required: true },
      { key: 'OD', label: 'Diameter Luar (OD)', shortLabel: 'OD', unit: 'mm', role: 'od', inputType: 'number', required: true },
      { key: 'W', label: 'Panjang (L)', shortLabel: 'L', unit: 'mm', role: 'width', inputType: 'number', required: true },
    ],
    dimensionOrder: ['ID', 'OD', 'W'],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: { ID: 16, OD: 18, W: 20 },
    notes: 'Contoh DU/MB1620: ID=16 mm, OD=18 mm, Panjang=20 mm.',
  },
  {
    id: 'v_belt',
    name: 'V-Belt',
    category: 'mechanical',
    template: 'belt',
    keywords: ['v-belt', 'vbelt', 'v belt', 'v.belt', 'van belt', 'fan belt', 'fanbelt'],
    params: [
      { key: 'ID', label: 'Panjang (Li / Lw / Inci)', shortLabel: 'Panjang', unit: 'mm', role: 'id', inputType: 'number', required: true },
      { key: 'OD', label: 'Lebar Atas (Top W)', shortLabel: 'W', unit: 'mm', role: 'od', inputType: 'number', required: true },
      { key: 'W', label: 'Tebal (H)', shortLabel: 'H', unit: 'mm', role: 'width', inputType: 'number', required: true },
      { key: 'PROFILE', label: 'Profil', shortLabel: 'Profil', unit: '', role: 'spec', inputType: 'select', options: ['Z', 'A', 'B', 'C', 'SPZ', 'SPA', 'SPB', 'SPC', 'XPZ', 'XPA', 'XPB'], required: false },
    ],
    dimensionOrder: ['ID', 'OD', 'W'],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: { ID: 1295, OD: 13, W: 8 },
    notes: 'Contoh A-51: Lebar atas 13 mm × Tinggi 8 mm × Panjang dalam Li ≈ 1295 mm (51 inci).',
  },
  {
    id: 'timing_belt',
    name: 'Timing Belt',
    category: 'mechanical',
    template: 'belt',
    keywords: ['timing belt', 'timming belt', 'tooth belt', 'toothed belt'],
    params: [
      { key: 'ID', label: 'Panjang Keliling (Lp)', shortLabel: 'Lp', unit: 'mm', role: 'id', inputType: 'number', required: true },
      { key: 'OD', label: 'Pitch Gigi', shortLabel: 'Pitch', unit: 'mm', role: 'od', inputType: 'number', required: true },
      { key: 'W', label: 'Lebar Sabuk (W)', shortLabel: 'W', unit: 'mm', role: 'width', inputType: 'number', required: true },
      { key: 'PROFILE', label: 'Seri / Profil', shortLabel: 'Profil', unit: '', role: 'spec', inputType: 'select', options: ['MXL', 'XL', 'L', 'H', '3M', '5M', '8M', '14M', 'T2.5', 'T5', 'T10', 'AT5', 'AT10'], required: false },
    ],
    dimensionOrder: ['ID', 'OD', 'W'],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: { ID: 914.4, OD: 12.7, W: 38.1 },
    notes: 'Contoh 360H150: Panjang 36 inci (914.4 mm), Pitch H 12.7 mm, Lebar 1.5 inci (38.1 mm).',
  },
  {
    id: 'snap_ring',
    name: 'Snap Ring / Circlip',
    category: 'mechanical',
    template: 'snap_ring',
    keywords: ['snap ring', 'snapring', 'circlip', 'e-ring'],
    params: [
      { key: 'ID', label: 'Diameter Poros / Lubang (d/D)', shortLabel: 'd/D', unit: 'mm', role: 'id', inputType: 'number', required: true },
      { key: 'OD', label: 'Diameter Luar Cincin (OD)', shortLabel: 'OD', unit: 'mm', role: 'od', inputType: 'number', required: false },
      { key: 'W', label: 'Tebal (s)', shortLabel: 's', unit: 'mm', role: 'width', inputType: 'number', required: false },
      { key: 'TYPE', label: 'Tipe', shortLabel: 'Tipe', unit: '', role: 'spec', inputType: 'select', options: ['S (External DIN 471)', 'H (Internal DIN 472)', 'E (E-Clip DIN 6799)'], required: false },
    ],
    dimensionOrder: ['ID'],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: { ID: 20, OD: 26, W: 1.2 },
    notes: 'OD & Tebal opsional. S = Eksternal (poros, DIN 471), H = Internal (lubang, DIN 472), E = E-Ring (DIN 6799).',
  },
  {
    id: 'spring',
    name: 'Spring / Pegas',
    category: 'mechanical',
    template: 'spring',
    keywords: ['spring', 'pegas', 'pir', 'peer', 'per tekan', 'per tarik'],
    params: [
      { key: 'CS', label: 'Ø Kawat (d)', shortLabel: 'd', unit: 'mm', role: 'cs', inputType: 'number', required: true },
      { key: 'ID', label: 'Diameter Dalam (DD/ID)', shortLabel: 'ID', unit: 'mm', role: 'id', inputType: 'number', required: true },
      { key: 'OD', label: 'Diameter Luar (DL/OD)', shortLabel: 'OD', unit: 'mm', role: 'od', inputType: 'number', required: true },
      { key: 'W', label: 'Panjang (L)', shortLabel: 'L', unit: 'mm', role: 'width', inputType: 'number', required: true },
      { key: 'N', label: 'Jumlah Lilitan (N)', shortLabel: 'N', unit: '', role: 'spec', inputType: 'number', placeholder: 'cth: 8', required: false },
    ],
    dimensionOrder: ['CS', 'ID', 'OD', 'W'],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: { CS: 2, ID: 16, OD: 20, W: 50, N: 9 },
    notes: 'Format ukur pegas: Ø Kawat × ID × OD × Panjang × Jumlah Lilitan.',
  },
  {
    id: 'fastener',
    name: 'Baut / Screw / Ring',
    category: 'mechanical',
    template: 'fastener',
    keywords: ['baut', 'bolt', 'screw', 'mur', 'dinabolt', 'ring plat', 'as drat'],
    params: [
      { key: 'HEAD_TYPE', label: 'Tipe Kepala Baut', shortLabel: 'Kepala', unit: '', role: 'spec', inputType: 'select', options: ['Hexagon', 'L (Socket Cap)', '+ (Phillips)', '- (Slotted)', 'Verseng (Countersunk)', 'Flange', 'Lainnya'], required: false },
      { key: 'ID', label: 'Diameter Ulir (M / mm)', shortLabel: 'M', unit: 'mm', role: 'id', inputType: 'number', placeholder: 'cth: 8', required: true },
      { key: 'KEY_SIZE', label: 'Ukuran Kunci / L', shortLabel: 'Kunci/L', unit: '', role: 'spec', inputType: 'text', placeholder: 'cth: 13 atau L6', required: false },
      { key: 'W', label: 'Panjang (L)', shortLabel: 'L', unit: 'mm', role: 'width', inputType: 'number', placeholder: 'opsional', required: false },
      { key: 'MAT', label: 'Material', shortLabel: 'Mat.', unit: '', role: 'spec', inputType: 'select', options: ['SS304', 'SS316', 'Baja Hitam', 'Galvanis', 'Kuningan'], required: false },
    ],
    dimensionOrder: ['ID'],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: { ID: 8, W: 30 },
    notes: 'Diameter Ulir (M) & Ukuran Kunci/L saling terhubung otomatis (standar ISO metrik). Panjang (L) opsional.',
  },
  {
    id: 'pin_key',
    name: 'Pin Tirus / Dowel / Spie',
    category: 'mechanical',
    template: 'pin',
    keywords: ['dowel pin', 'pin tirus', 'taper pin', 'spie', 'parallel key', 'split pin', 'pin belah'],
    params: [
      { key: 'ID', label: 'Diameter / Lebar (D/W)', shortLabel: 'D/W', unit: 'mm', role: 'id', inputType: 'number', required: true },
      { key: 'OD', label: 'Tinggi Spie (H)', shortLabel: 'H', unit: 'mm', role: 'od', inputType: 'number', placeholder: 'opsional utk pin bulat', required: false },
      { key: 'W', label: 'Panjang (L)', shortLabel: 'L', unit: 'mm', role: 'width', inputType: 'number', required: true },
    ],
    dimensionOrder: ['ID', 'W'],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: { ID: 6, OD: 6, W: 30 },
    notes: 'Untuk dowel/taper pin gunakan D × L. Untuk spie/parallel key gunakan W × H × L.',
  },
  {
    id: 'chain_sprocket',
    name: 'Rantai & Sprocket',
    category: 'other',
    template: 'generic',
    keywords: ['rantai', 'chain', 'sprocket', 'roller chain'],
    params: [
      { key: 'SERIES', label: 'Seri (RS / DIN)', shortLabel: 'Seri', unit: '', role: 'spec', inputType: 'select', options: ['04B', '06B', '08B', '10B', '12B', 'RS35', 'RS40', 'RS50', 'RS60', 'RS80', '420', '428'], required: true },
      { key: 'TEETH', label: 'Jumlah Gigi (Z)', shortLabel: 'Z', unit: 'T', role: 'spec', inputType: 'number', placeholder: 'cth: 18, 24', required: false },
      { key: 'BORE', label: 'Lubang As (Bore)', shortLabel: 'Bore', unit: 'mm', role: 'spec', inputType: 'number', placeholder: 'cth: 20, 25', required: false },
    ],
    dimensionOrder: [],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: {},
    notes: 'Isi seri rantai/sprocket (RS/DIN). Tambahkan jumlah gigi & bore bila mencari sprocket.',
  },
  {
    id: 'carbon_brush',
    name: 'Carbon Brush / Brostel',
    category: 'mechanical',
    template: 'box_filter',
    keywords: ['carbon brush', 'brostel', 'coal brostel'],
    params: [
      { key: 'ID', label: 'Tebal (T)', shortLabel: 'T', unit: 'mm', role: 'id', inputType: 'number', required: true },
      { key: 'OD', label: 'Lebar (L)', shortLabel: 'L', unit: 'mm', role: 'od', inputType: 'number', required: true },
      { key: 'W', label: 'Panjang (P)', shortLabel: 'P', unit: 'mm', role: 'width', inputType: 'number', required: true },
    ],
    dimensionOrder: ['ID', 'OD', 'W'],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: { ID: 6, OD: 10, W: 16 },
    notes: 'Ukuran blok arang carbon brush: Tebal × Lebar × Panjang (mm).',
  },
  {
    id: 'grinding_wheel',
    name: 'Batu Gerinda / Cutting Wheel',
    category: 'mechanical',
    template: 'disc',
    keywords: ['batu gerinda', 'batu grenda', 'cutting wheel', 'cut wheel', 'mata bor'],
    params: [
      { key: 'ID', label: 'Diameter Lubang (Bore)', shortLabel: 'Bore', unit: 'mm', role: 'id', inputType: 'number', required: true },
      { key: 'OD', label: 'Diameter Luar (OD)', shortLabel: 'OD', unit: 'mm', role: 'od', inputType: 'number', required: true },
      { key: 'W', label: 'Tebal (T)', shortLabel: 'T', unit: 'mm', role: 'width', inputType: 'number', required: true },
    ],
    dimensionOrder: ['OD', 'W', 'ID'],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: { ID: 16, OD: 105, W: 1.2 },
    notes: 'Contoh cutting wheel 4": OD 105 mm × Tebal 1.2 mm × Bore 16 mm.',
  },
  // --- Piping, Pneumatik & Filter ---
  {
    id: 'pipe_fitting',
    name: 'Fitting Pipa & Flendes',
    category: 'other',
    template: 'generic',
    keywords: ['flange', 'flendes', 'elbow', 'tee', 'sock', 'verlop', 'reducer', 'ferrule', 'triclover', 'tri-clover', 'nipple', 'water mur'],
    params: [
      { key: 'KIND', label: 'Jenis Fitting', shortLabel: 'Jenis', unit: '', role: 'spec', inputType: 'text', placeholder: 'cth: Elbow, Flange, Ferrule', required: true },
      { key: 'SIZE1', label: 'Ukuran 1 (DN / Inci)', shortLabel: 'Uk 1', unit: '', role: 'spec', inputType: 'text', placeholder: 'cth: 1", DN50', required: false },
      { key: 'SIZE2', label: 'Ukuran 2 (Verlop)', shortLabel: 'Uk 2', unit: '', role: 'spec', inputType: 'text', placeholder: 'opsional', required: false },
      { key: 'RATING', label: 'Material / Rating', shortLabel: 'Rating', unit: '', role: 'spec', inputType: 'text', placeholder: 'cth: SS304, JIS 10K, PN16', required: false },
    ],
    dimensionOrder: [],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: {},
    notes: 'Mendukung fitting pipa, verlop reducer, ferrule saniter, dan flange.',
  },
  {
    id: 'pneumatic_fitting',
    name: 'Push-In Fitting Pneumatik',
    category: 'other',
    template: 'generic',
    keywords: ['push in', 'qs-', 'qsl-', 'qsy-', 'qst-', 'quick star', 'festo qs', 'kq2', 'one-touch', 'fitting pneumatik', 'fitting pneumatic'],
    params: [
      { key: 'TYPE', label: 'Tipe (QS/QSL/QSY/QST)', shortLabel: 'Tipe', unit: '', role: 'spec', inputType: 'select', options: ['QS', 'QSL', 'QSY', 'QST', 'QSM', 'NPQH'], required: true },
      { key: 'THREAD', label: 'Ukuran Drat', shortLabel: 'Drat', unit: '', role: 'spec', inputType: 'select', options: ['M5', 'G1/8', 'G1/4', 'G3/8', 'G1/2', 'R1/8', 'R1/4', 'R3/8', 'R1/2'], required: false },
      { key: 'TUBE', label: 'Ø Tubing', shortLabel: 'Tube', unit: 'mm', role: 'spec', inputType: 'select', options: ['4', '6', '8', '10', '12', '16'], required: false },
    ],
    dimensionOrder: [],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: {},
    notes: 'Contoh: QSL-G1/4-8 berarti elbow drat G1/4 dengan selang Ø 8 mm.',
  },
  {
    id: 'pneumatic_cylinder',
    name: 'Silinder Pneumatik',
    category: 'other',
    template: 'generic',
    keywords: ['dsnu', 'dnc', 'advu', 'dsbc', 'adn', 'dfm', 'cdj2b', 'cq2b', 'cmk2', 'silinder pneumatik', 'cylinder'],
    params: [
      { key: 'SERIES', label: 'Seri Silinder', shortLabel: 'Seri', unit: '', role: 'spec', inputType: 'select', options: ['DSNU', 'DNC', 'DSBC', 'ADVU', 'ADN', 'DFM', 'CDJ2B', 'CQ2B', 'MBB', 'MGPM', 'CMK2', 'SSD'], required: true },
      { key: 'BORE', label: 'Diameter Bore', shortLabel: 'Bore', unit: 'mm', role: 'spec', inputType: 'number', placeholder: 'cth: 16, 20, 25, 32, 40', required: false },
      { key: 'STROKE', label: 'Langkah (Stroke)', shortLabel: 'Stroke', unit: 'mm', role: 'spec', inputType: 'number', placeholder: 'cth: 50, 100, 200', required: false },
    ],
    dimensionOrder: [],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: {},
    notes: 'Contoh: DSNU-25-100 berarti bore 25 mm, stroke 100 mm.',
  },
  {
    id: 'hose_tubing',
    name: 'Selang / Tubing / Pipa',
    category: 'mechanical',
    template: 'bushing',
    keywords: ['selang', 'slang', 'hose', 'tubing', 'tube', 'pipa', 'pu tube', 'ptfe tube'],
    params: [
      { key: 'OD', label: 'Diameter Luar (OD)', shortLabel: 'OD', unit: 'mm', role: 'od', inputType: 'number', required: true },
      { key: 'ID', label: 'Diameter Dalam (ID)', shortLabel: 'ID', unit: 'mm', role: 'id', inputType: 'number', placeholder: 'opsional', required: false },
      { key: 'W', label: 'Panjang / Tebal (L/T)', shortLabel: 'L/T', unit: 'mm', role: 'width', inputType: 'number', placeholder: 'opsional', required: false },
      { key: 'MAT', label: 'Material', shortLabel: 'Mat.', unit: '', role: 'spec', inputType: 'select', options: ['PU', 'PTFE', 'Nylon', 'Silicone', 'PVC', 'SS304', 'Karet'], required: false },
    ],
    dimensionOrder: ['OD'],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: { ID: 5.5, OD: 8, W: 100 },
    notes: 'Cukup isi OD (ID & Tebal/Panjang opsional). Contoh selang PU OD 8 mm (ID 5.5 mm).',
  },
  {
    id: 'clamp',
    name: 'Klem Selang / Pipa',
    category: 'other',
    template: 'generic',
    keywords: ['klem', 'clamp', 'clam', 'hose clamp', 'klem pipa'],
    params: [
      { key: 'KIND', label: 'Jenis Klem', shortLabel: 'Jenis', unit: '', role: 'spec', inputType: 'text', placeholder: 'cth: Worm, Tri-clamp, U-Bolt', required: true },
      { key: 'RANGE', label: 'Rentang Ukuran', shortLabel: 'Ukuran', unit: '', role: 'spec', inputType: 'text', placeholder: 'cth: 16-25 mm / 2"', required: false },
    ],
    dimensionOrder: [],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: {},
    notes: 'Catat rentang ukuran klem selang atau diameter klem pipa.',
  },
  {
    id: 'panel_filter',
    name: 'Filter (Pre / Medium / HEPA)',
    category: 'mechanical',
    template: 'box_filter',
    keywords: ['hepa filter', 'pre filter', 'medium filter', 'bag filter', 'filter kotak', 'hvac filter'],
    params: [
      { key: 'ID', label: 'Lebar (L)', shortLabel: 'L', unit: 'mm', role: 'id', inputType: 'number', required: true },
      { key: 'OD', label: 'Panjang (P)', shortLabel: 'P', unit: 'mm', role: 'od', inputType: 'number', required: true },
      { key: 'W', label: 'Tebal (T)', shortLabel: 'T', unit: 'mm', role: 'width', inputType: 'number', required: true },
      { key: 'GRADE', label: 'Grade Efisiensi', shortLabel: 'Grade', unit: '', role: 'spec', inputType: 'select', options: ['G3', 'G4', 'M5', 'M6', 'F7', 'F8', 'F9', 'E11', 'H13', 'H14'], required: false },
    ],
    dimensionOrder: ['OD', 'ID', 'W'],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: { ID: 592, OD: 592, W: 292 },
    notes: 'Contoh HEPA 24×24×12 inci ≈ 592 × 592 × 292 mm.',
  },
  // --- Elektrik & Instrumentasi Tambahan ---
  {
    id: 'contactor_relay',
    name: 'Contactor / Relay / Timer / OLR',
    category: 'electrical',
    template: 'electrical',
    keywords: ['contactor', 'kontaktor', 'relay', 'timer', 'overload', 'olr'],
    params: [
      { key: 'KIND', label: 'Jenis', shortLabel: 'Jenis', unit: '', role: 'spec', inputType: 'select', options: ['Contactor', 'Relay', 'Timer', 'Overload (OLR)'], required: true },
      { key: 'COIL', label: 'Tegangan Koil', shortLabel: 'Koil', unit: '', role: 'spec', inputType: 'select', options: ['24VDC', '24VAC', '110VAC', '220VAC', '380VAC'], required: false },
      { key: 'AMP', label: 'Arus (A)', shortLabel: 'A', unit: 'A', role: 'spec', inputType: 'number', placeholder: 'cth: 9, 18, 32', required: false },
      { key: 'BRAND', label: 'Merk', shortLabel: 'Merk', unit: '', role: 'spec', inputType: 'text', placeholder: 'cth: Schneider, Omron', required: false },
    ],
    dimensionOrder: [],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: {},
    notes: 'Pilih jenis perangkat lalu persempit dengan koil, arus, dan merk.',
  },
  {
    id: 'mccb',
    name: 'MCCB / NFB / ELCB / RCBO',
    category: 'electrical',
    template: 'electrical',
    keywords: ['mccb', 'nfb', 'elcb', 'rcbo'],
    params: [
      { key: 'AMP', label: 'Arus Rating', shortLabel: 'A', unit: 'A', role: 'spec', inputType: 'number', placeholder: 'cth: 63, 100, 160', required: true },
      { key: 'POLE', label: 'Pole', shortLabel: 'Pole', unit: '', role: 'spec', inputType: 'select', options: ['1P', '2P', '3P', '4P'], required: false },
      { key: 'KA', label: 'Breaking Capacity', shortLabel: 'kA', unit: 'kA', role: 'spec', inputType: 'number', placeholder: 'cth: 18, 25, 36', required: false },
      { key: 'BRAND', label: 'Merk', shortLabel: 'Merk', unit: '', role: 'spec', inputType: 'text', placeholder: 'cth: Schneider, Mitsubishi', required: false },
    ],
    dimensionOrder: [],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: {},
    notes: 'Pemutus arus daya menengah: isi minimal arus rating (A).',
  },
  {
    id: 'fuse',
    name: 'Fuse / Sekring',
    category: 'electrical',
    template: 'electrical',
    keywords: ['fuse', 'sekring', 'neozed', 'diazed'],
    params: [
      { key: 'AMP', label: 'Arus Rating', shortLabel: 'A', unit: 'A', role: 'spec', inputType: 'number', placeholder: 'cth: 2, 6, 10, 16', required: true },
      { key: 'VOLT', label: 'Tegangan', shortLabel: 'V', unit: 'V', role: 'spec', inputType: 'number', placeholder: 'cth: 250, 500', required: false },
      { key: 'TYPE', label: 'Tipe / Ukuran', shortLabel: 'Tipe', unit: '', role: 'spec', inputType: 'text', placeholder: 'cth: 5x20, 10x38, NH00, Neozed', required: false },
    ],
    dimensionOrder: [],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: {},
    notes: 'Isi arus rating (A), lalu saring berdasarkan voltase atau ukuran fisik.',
  },
  {
    id: 'heater',
    name: 'Heater (Cartridge / Tubular)',
    category: 'mechanical',
    template: 'heater',
    keywords: ['heater', 'cartridge heater', 'tubular heater', 'band heater', 'nikelin'],
    params: [
      { key: 'ID', label: 'Diameter (D)', shortLabel: 'D', unit: 'mm', role: 'id', inputType: 'number', required: true },
      { key: 'OD', label: 'Daya (Watt)', shortLabel: 'W', unit: 'W', role: 'od', inputType: 'number', required: true },
      { key: 'W', label: 'Panjang (L)', shortLabel: 'L', unit: 'mm', role: 'width', inputType: 'number', required: true },
      { key: 'VOLT', label: 'Tegangan', shortLabel: 'V', unit: 'V', role: 'spec', inputType: 'select', options: ['110V', '220V', '380V'], required: false },
    ],
    dimensionOrder: ['ID', 'W'],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: { ID: 10, OD: 250, W: 100 },
    notes: 'Contoh cartridge heater Ø10 × 100 mm, 220V 250W.',
  },
  {
    id: 'cable',
    name: 'Kabel & Skun',
    category: 'mechanical',
    template: 'cable',
    keywords: ['kabel', 'cable', 'nya', 'nym', 'nyy', 'nyaf', 'nyyhy', 'liycy', 'skun'],
    params: [
      { key: 'ID', label: 'Luas Penampang (mm²)', shortLabel: 'mm²', unit: 'mm²', role: 'id', inputType: 'number', required: true },
      { key: 'OD', label: 'Diameter Luar Estimasi', shortLabel: 'OD', unit: 'mm', role: 'od', inputType: 'number', required: true },
      { key: 'W', label: 'Jumlah Inti (Core)', shortLabel: 'Core', unit: 'C', role: 'width', inputType: 'number', required: true },
      { key: 'TYPE', label: 'Jenis Kabel', shortLabel: 'Jenis', unit: '', role: 'spec', inputType: 'select', options: ['NYA', 'NYM', 'NYY', 'NYAF', 'NYYHY', 'LIYCY', 'CY'], required: false },
    ],
    dimensionOrder: ['W', 'ID'],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: { ID: 2.5, OD: 11, W: 3 },
    notes: 'Contoh NYYHY 3 × 2.5 mm².',
  },
  {
    id: 'capacitor',
    name: 'Kapasitor',
    category: 'electrical',
    template: 'electrical',
    keywords: ['capacitor', 'capasitor', 'kapasitor', 'condensor'],
    params: [
      { key: 'UF', label: 'Kapasitansi (µF)', shortLabel: 'µF', unit: 'uF', role: 'spec', inputType: 'number', placeholder: 'cth: 1.5, 4, 10, 45', required: true },
      { key: 'VOLT', label: 'Tegangan', shortLabel: 'V', unit: 'V', role: 'spec', inputType: 'number', placeholder: 'cth: 250, 400, 450', required: false },
      { key: 'SHAPE', label: 'Bentuk', shortLabel: 'Bentuk', unit: '', role: 'spec', inputType: 'select', options: ['Tabung', 'Kotak', 'SMD/Radial'], required: false },
    ],
    dimensionOrder: [],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: {},
    notes: 'Isi nilai kapasitansi dalam µF dan tegangan kerja (V).',
  },
  {
    id: 'lamp',
    name: 'Lampu / LED / Ballast',
    category: 'electrical',
    template: 'electrical',
    keywords: ['lampu', 'lamp', 'led', 'pilot light', 'ballast', 'bolam', 'bulb'],
    params: [
      { key: 'TYPE', label: 'Tipe / Socket', shortLabel: 'Tipe', unit: '', role: 'spec', inputType: 'text', placeholder: 'cth: TL, E27, GU10, 22mm', required: true },
      { key: 'WATT', label: 'Daya (W)', shortLabel: 'W', unit: 'W', role: 'spec', inputType: 'number', placeholder: 'cth: 9, 18, 36', required: false },
      { key: 'VOLT', label: 'Tegangan', shortLabel: 'V', unit: '', role: 'spec', inputType: 'select', options: ['24VDC', '24VAC', '220VAC'], required: false },
      { key: 'COLOR', label: 'Warna', shortLabel: 'Warna', unit: '', role: 'spec', inputType: 'text', placeholder: 'cth: Putih, Merah, Hijau', required: false },
    ],
    dimensionOrder: [],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: {},
    notes: 'Mendukung lampu penerangan, pilot light panel, dan ballast.',
  },
  {
    id: 'pressure_gauge',
    name: 'Pressure Gauge / Manometer',
    category: 'electrical',
    template: 'electrical',
    keywords: ['pressure gauge', 'press. gauge', 'manometer', 'magnehelic', 'vacuum gauge'],
    params: [
      { key: 'RANGE', label: 'Rentang Tekanan', shortLabel: 'Range', unit: '', role: 'spec', inputType: 'text', placeholder: 'cth: 0-10 bar, 0-250 Pa', required: true },
      { key: 'THREAD', label: 'Ukuran Drat', shortLabel: 'Drat', unit: '', role: 'spec', inputType: 'select', options: ['1/8"', '1/4"', '3/8"', '1/2"'], required: false },
      { key: 'DIAL', label: 'Diameter Dial', shortLabel: 'Dial', unit: 'mm', role: 'spec', inputType: 'number', placeholder: 'cth: 63, 100', required: false },
    ],
    dimensionOrder: [],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: {},
    notes: 'Gunakan untuk manometer, vacuum gauge, dan magnehelic.',
  },
  {
    id: 'thermocouple',
    name: 'Thermocouple / RTD PT100',
    category: 'electrical',
    template: 'electrical',
    keywords: ['thermocouple', 'thermokopel', 'rtd', 'pt100'],
    params: [
      { key: 'TYPE', label: 'Tipe Sensor Suhu', shortLabel: 'Tipe', unit: '', role: 'spec', inputType: 'select', options: ['K', 'J', 'PT100', 'PT1000', 'NTC'], required: true },
      { key: 'DIA', label: 'Ø Probe', shortLabel: 'Ø', unit: 'mm', role: 'spec', inputType: 'number', placeholder: 'cth: 3, 4, 5, 6', required: false },
      { key: 'LEN', label: 'Panjang Probe', shortLabel: 'L', unit: 'mm', role: 'spec', inputType: 'number', placeholder: 'cth: 50, 100, 200', required: false },
      { key: 'THREAD', label: 'Drat / Kabel', shortLabel: 'Koneksi', unit: '', role: 'spec', inputType: 'text', placeholder: 'cth: M6, 1/2", 2m', required: false },
    ],
    dimensionOrder: [],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: {},
    notes: 'Sensor suhu industri tipe K, J, atau RTD PT100.',
  },
  {
    id: 'battery',
    name: 'Baterai / Accu',
    category: 'electrical',
    template: 'electrical',
    keywords: ['baterai', 'battery', 'accu', 'aki', 'cr2032', 'er6c'],
    params: [
      { key: 'CODE', label: 'Kode / Seri', shortLabel: 'Seri', unit: '', role: 'spec', inputType: 'text', placeholder: 'cth: CR2032, ER6C, 1/2AA', required: true },
      { key: 'VOLT', label: 'Tegangan', shortLabel: 'V', unit: 'V', role: 'spec', inputType: 'number', placeholder: 'cth: 1.5, 3, 3.6, 12', required: false },
      { key: 'CAP', label: 'Kapasitas (Ah/mAh)', shortLabel: 'Kap.', unit: '', role: 'spec', inputType: 'text', placeholder: 'cth: 220mAh, 7Ah', required: false },
    ],
    dimensionOrder: [],
    autoCalcMode: 'none',
    autoParamKey: null,
    sampleValues: {},
    notes: 'Mencakup baterai kancing PLC/CMOS, lithium industri, dan accu.',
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
  customLocationRules: [],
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

/** Extract normalized searchable tokens from a synonym group's title (label) and terms */
export function extractSynonymGroupTokens(g: SearchSynonymGroup): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (raw: string) => {
    const clean = raw.trim().toLowerCase();
    if (clean.length < 2 || seen.has(clean)) return;
    seen.add(clean);
    out.push(clean);
  };
  if (g.label) {
    const labelRaw = g.label.trim().toLowerCase();
    labelRaw.split(/[\/,]+/).forEach(push);
    if (!labelRaw.includes('/') && !labelRaw.includes(',')) push(labelRaw);
  }
  for (const t of g.terms || []) {
    push(t);
  }
  return out;
}

/**
 * Sync enabled search synonym groups (both judul/label and alias terms) into matching dimension type keywords.
 * When prevSynonyms is provided, stale terms removed from an edited/disabled synonym group are also cleaned up.
 */
export function syncDimensionKeywordsWithSynonyms(
  dimensionTypes: PartDimensionType[],
  synonyms: SearchSynonymGroup[],
  prevSynonyms?: SearchSynonymGroup[],
): PartDimensionType[] {
  const activeGroups = (synonyms || [])
    .filter((g) => g.enabled !== false)
    .map((g) => extractSynonymGroupTokens(g))
    .filter((tokens) => tokens.length >= 1);

  const prevGroups = (prevSynonyms || [])
    .map((g) => extractSynonymGroupTokens(g))
    .filter((tokens) => tokens.length >= 1);

  if (activeGroups.length === 0 && prevGroups.length === 0) return dimensionTypes;

  let changedAny = false;
  const next = dimensionTypes.map((dt) => {
    const nameNorm = dt.name.trim().toLowerCase();
    const initialList = dt.keywords.map((k) => k.trim().toLowerCase()).filter(Boolean);
    const existingSet = new Set(initialList);

    const doesOverlap = (tokens: string[]) =>
      tokens.some(
        (term) =>
          existingSet.has(term) ||
          (nameNorm.length >= 2 && (nameNorm === term || nameNorm.includes(term))),
      );

    // Build active additions from matching enabled groups
    const activeMatchedTokens = new Set<string>();
    for (const tokens of activeGroups) {
      if (doesOverlap(tokens)) {
        tokens.forEach((t) => activeMatchedTokens.add(t));
      }
    }

    // Identify stale tokens that belonged to previously matched synonym groups but are no longer active
    const staleTokens = new Set<string>();
    for (const tokens of prevGroups) {
      if (doesOverlap(tokens)) {
        for (const t of tokens) {
          if (!activeMatchedTokens.has(t) && t !== nameNorm) {
            staleTokens.add(t);
          }
        }
      }
    }

    const finalList: string[] = [];
    const seen = new Set<string>();
    const addUnique = (k: string) => {
      if (!k || seen.has(k)) return;
      seen.add(k);
      finalList.push(k);
    };

    for (const k of initialList) {
      if (!staleTokens.has(k)) addUnique(k);
    }
    for (const t of activeMatchedTokens) {
      addUnique(t);
    }

    const isSame =
      finalList.length === dt.keywords.length &&
      finalList.every((val, idx) => val === dt.keywords[idx]);

    if (isSame) return dt;
    changedAny = true;
    return {
      ...dt,
      keywords: finalList,
    };
  });

  return changedAny ? next : dimensionTypes;
}

/**
 * Ensure the part type's own display name (normalized) is always included in searchable keywords
 * alongside any custom comma-separated aliases entered by the user.
 */
export function buildKeywordsWithPartName(name: string, rawKeywords: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (val: string) => {
    const clean = val.trim().toLowerCase();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    out.push(clean);
  };
  push(name);
  for (const kw of rawKeywords) push(kw);
  return out;
}
