import type { PartDimensionType, SavedDimensionRef, SparePart } from '../types';

// ────────────────────────────────────────────────────────────────────────────
// Read-only derived analytics & smart decoders.
// IMPORTANT: Never mutates core SparePart fields (kode, machineCode,
// namaBarang, notes, saldo, lokasi) so monthly file re-imports stay clean.
// ────────────────────────────────────────────────────────────────────────────

export interface AutoCategoryDef {
  id: string;
  label: string;
  color: string;
  keywords: string[];
}

export const AUTO_CATEGORIES: AutoCategoryDef[] = [
  {
    id: 'elektrik',
    label: 'Elektrik & Kontrol',
    color: 'bg-sky-50 text-sky-700 border-sky-200',
    keywords: [
      'contactor', 'kontaktor', 'relay', 'realy', 'overload', 'overloand', 'olr',
      'mcb', 'mccb', 'nfb', 'elcb', 'rcbo', 'fuse', 'sekring', 'inverter', 'inventer',
      'vfd', 'vsd', 'plc', 'hmi', 'power supply', 'trafo', 'travo', 'capacitor',
      'capasitor', 'kapasitor', 'resistor', 'diode', 'ssr', 'timer', 'kabel', 'cable',
      'skun', 'lampu', 'lamp', 'led', 'ballast', 'steker', 'stop kontak', 'saklar',
      'push button', 'selector', 'buzzer', 'servo', 'sensor', 'proximity', 'encoder',
      'thermocouple', 'thermokopel', 'thermocontrol', 'pt100', 'heater', 'baterai', 'battery', 'accu', 'aki',
    ],
  },
  {
    id: 'pneumatik',
    label: 'Pneumatik & Hidrolik',
    color: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    keywords: [
      'festo', 'smc', 'airtac', 'dsnu', 'dnc', 'dsbc', 'advu', 'adn', 'dfm',
      'qsl-', 'qs-', 'qsy-', 'qst-', 'push in', 'pneumatic', 'pneumatik',
      'solenoid', 'selenoid', 'selenoide', 'silinder', 'cylinder', 'regulator',
      'frl', 'lubricator', 'silencer', 'muffler', 'manometer', 'pressure gauge', 'press. gauge',
      'hidrolik', 'hydraulic',
    ],
  },
  {
    id: 'seal',
    label: 'Seal & O-Ring',
    color: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    keywords: [
      'o-ring', 'oring', 'o ring', 'oil seal', 'oilseal', 'lip seal', 'lipseal',
      'rod seal', 'wiper seal', 'piston seal', 'mechanical seal', 'mech. seal',
      'gasket', 'packing', 'paking', 'dhs', 'uhs', 'uph', 'lbh', 'dki', 'teflon', 'ptfe sheet',
    ],
  },
  {
    id: 'bearing_transmisi',
    label: 'Bearing & Transmisi',
    color: 'bg-amber-50 text-amber-700 border-amber-200',
    keywords: [
      'bearing', 'laher', 'ucp', 'ucf', 'ucfl', 'cam follower', 'bushing', 'du bush',
      'v-belt', 'vbelt', 'v belt', 'timing belt', 'timming belt', 'tooth belt', 'fan belt', 'van belt',
      'pulley', 'pully', 'sprocket', 'rantai', 'chain', 'coupling', 'kopling', 'koupling',
      'gear', 'gearbox', 'spie', 'parallel key', 'snap ring', 'snapring', 'circlip', 'e-ring',
      'spring', 'pegas', 'carbon brush', 'brostel', 'motor',
    ],
  },
  {
    id: 'piping_valve',
    label: 'Piping & Valve',
    color: 'bg-cyan-50 text-cyan-700 border-cyan-200',
    keywords: [
      'valve', 'klep', 'ball valve', 'check valve', 'butterfly', 'steam trap', 'steamtrap',
      'tusson', 'tosson', 'flange', 'flendes', 'elbow', 'elboch', 'tee ', 'sock', 'verlop',
      'reducer', 'ferrule', 'ferule', 'nipple', 'neple', 'water mur', 'watermur',
      'pipa', 'pipe', 'selang', 'slang', 'hose', 'tubing', 'klem', 'clamp', 'clam', 'nozzle',
    ],
  },
  {
    id: 'fastener',
    label: 'Fastener & Baut',
    color: 'bg-slate-100 text-slate-700 border-slate-300',
    keywords: [
      'baut', 'baul', 'bolt', 'screw', 'mur ', 'nut ', 'ring plat', 'ring per',
      'washer', 'dinabolt', 'as drat', 'dowel', 'pin tirus', 'taper pin', 'split pin',
      'rivet', 'paku', 'sekrup',
    ],
  },
  {
    id: 'filter_hvac',
    label: 'Filter & HVAC',
    color: 'bg-teal-50 text-teal-700 border-teal-200',
    keywords: [
      'hepa', 'pre filter', 'medium filter', 'bag filter', 'filter', 'cartridge',
      'fan ', 'blower', 'exhauster', 'ac ', 'freon', 'kompresor', 'compressor', 'magnehelic',
    ],
  },
  {
    id: 'lab_hplc',
    label: 'Lab / HPLC / Waters',
    color: 'bg-violet-50 text-violet-700 border-violet-200',
    keywords: [
      'waters', 'agilent', 'shimadzu', 'hplc', 'column', 'vial', 'syringe', 'septa',
      'lamp d2', 'deuterium', 'check valve cartridge', 'pump seal', 'plunger', 'chromatography',
      'lab ', 'pipet', 'beaker', 'ph meter', 'buffer',
    ],
  },
  {
    id: 'otomotif',
    label: 'Otomotif & Forklift',
    color: 'bg-orange-50 text-orange-700 border-orange-200',
    keywords: [
      'forklift', 'toyota', 'komatsu', 'tcm', 'ban ', 'tire', 'velg', 'kampas',
      'rem ', 'brake', 'radiator', 'busi', 'filter oli', 'filter solar', 'aki ',
      'roda caster', 'roda coster', 'trolley', 'pallet', 'hand pallet',
    ],
  },
  {
    id: 'alat_las',
    label: 'Alat Kerja & Las',
    color: 'bg-rose-50 text-rose-700 border-rose-200',
    keywords: [
      'batu gerinda', 'batu grenda', 'cutting wheel', 'amplas', 'mata bor', 'matabor',
      'tap ', 'sneij', 'endmill', 'kikir', 'obeng', 'tang ', 'kunci ', 'palu',
      'kawat las', 'elektroda', 'argon', 'mig ', 'tig ', 'welding', 'stang las', 'gerinda',
      'meteran', 'sigmat', 'caliper', 'kuas', 'cat ', 'thinner', 'lem ', 'wd-40', 'grease', 'oli ', 'olie',
    ],
  },
];

export function classifyPartCategory(part: SparePart): AutoCategoryDef {
  const notesText = Array.isArray(part.notes) ? part.notes.map((n) => n.text).join(' ') : '';
  const hay = `${part.namaBarang || ''} ${notesText}`.toLowerCase();
  for (const cat of AUTO_CATEGORIES) {
    if (cat.keywords.some((kw) => hay.includes(kw))) return cat;
  }
  return {
    id: 'lainnya',
    label: 'Lainnya / Umum',
    color: 'bg-stone-100 text-stone-600 border-stone-200',
    keywords: [],
  };
}

const KNOWN_BRANDS = [
  'SKF', 'FAG', 'NTN', 'NSK', 'NACHI', 'KOYO', 'INA', 'TIMKEN', 'IKO', 'THK', 'HIWIN', 'NOK', 'EBI',
  'FESTO', 'SMC', 'AIRTAC', 'PARKER', 'CKD', 'NORGREN', 'ASCO', 'BURKERT',
  'OMRON', 'SCHNEIDER', 'ABB', 'SIEMENS', 'DELTA', 'MITSUBISHI', 'FUJI', 'LS', 'KEYENCE',
  'AUTONICS', 'SICK', 'IFM', 'P&F', 'PEPPERL', 'BALLUFF', 'BANNER', 'HANYOUNG', 'MEANWELL',
  'EATON', 'DANFOSS', 'WEIDMULLER', 'PHOENIX', 'WAGO', 'YASKAWA', 'PANASONIC', 'TOSHIBA',
  'HITACHI', 'MAKITA', 'BOSCH', 'DEWALT', 'STANLEY', 'KRISBOW', 'TEKIRO', 'Mitutoyo',
  'GRUNDFOS', 'EBARA', 'WILO', 'KSB', 'EAGLEBURGMANN', 'JOHN CRANE', 'KITZ', 'SPIRAX',
  'BANDO', 'MITSUBOSHI', 'GATES', 'OPTIBELT', 'CONTITECH', 'MEGAFLEX', 'TSUBAKI', 'DID',
  'WATERS', 'AGILENT', 'SHIMADZU', 'METTLER', 'SARTORIUS', '3M', 'LOCTITE', 'WD-40', 'SHELL', 'MOBIL',
  'TOYOTA', 'KOMATSU', 'TCM', 'NICHIYU',
];

const KNOWN_MATERIALS = [
  'VITON', 'FKM', 'FPM', 'NBR', 'BUNA-N', 'EPDM', 'SILICONE', 'VMQ', 'PTFE', 'TEFLON', 'PU', 'POLYURETHANE',
  'SS304', 'SS316', 'SS316L', 'SUS304', 'SUS316', 'STAINLESS', 'INOX',
  'KUNINGAN', 'BRASS', 'TEMBAGA', 'COPPER', 'ALUMINIUM', 'ALUMINUM', 'BESI', 'BAJA', 'STEEL',
  'GALVANIS', 'CHROME', 'NYLON', 'POM', 'DELRIN', 'PEEK', 'PVC', 'UPVC', 'HDPE', 'PP', 'KARET', 'RUBBER', 'CERAMIC', 'SIC', 'CARBON',
];

const KNOWN_BRAND_MATCHERS = KNOWN_BRANDS.map((b) => {
  const label = b.toUpperCase();
  const esc = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return { label, rx: new RegExp(`(^|[^A-Z0-9])${esc}($|[^A-Z0-9])`) };
});

const KNOWN_MATERIAL_MATCHERS = KNOWN_MATERIALS.map((m) => {
  const esc = m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return { label: m, rx: new RegExp(`(^|[^A-Z0-9])${esc}($|[^A-Z0-9])`) };
});

export interface ExtractedPartMeta {
  brands: string[];
  materials: string[];
  partNumbers: string[];
}

export function extractPartMetadata(namaBarang: string): ExtractedPartMeta {
  const upper = (namaBarang || '').toUpperCase();
  const brands: string[] = [];
  const materials: string[] = [];
  const partNumbers: string[] = [];

  for (let i = 0; i < KNOWN_BRAND_MATCHERS.length; i++) {
    const matcher = KNOWN_BRAND_MATCHERS[i];
    if (matcher.rx.test(upper) && !brands.includes(matcher.label)) {
      brands.push(matcher.label);
    }
  }

  for (let i = 0; i < KNOWN_MATERIAL_MATCHERS.length; i++) {
    const matcher = KNOWN_MATERIAL_MATCHERS[i];
    if (matcher.rx.test(upper) && !materials.includes(matcher.label)) {
      materials.push(matcher.label);
    }
  }

  // Extract likely alphanumeric model/part numbers (ignore pure dimensions like 20x47x14 or plain words)
  const pnMatches = upper.match(/\b(?:[A-Z]{1,6}[-/]?\d{2,}[A-Z0-9./-]*|\d{4,}[A-Z]{1,4})\b/g) || [];
  const ignoreSet = new Set(['SS304', 'SS316', 'SUS304', 'SUS316', '304', '316', '220V', '380V', '110V', '24VDC', '24VAC', '12VDC', '50HZ', '60HZ', '100MM', '200MM']);
  for (const token of pnMatches) {
    if (token.length < 4 || token.length > 24) continue;
    if (ignoreSet.has(token)) continue;
    if (/^\d+(?:[X*]\d+)+$/.test(token)) continue;
    if (!partNumbers.includes(token)) partNumbers.push(token);
    if (partNumbers.length >= 4) break;
  }

  return { brands, materials, partNumbers };
}

// ── Duplicate / similar name normalization (read-only audit) ──
const NORMALIZE_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\btimming\b/g, 'timing'],
  [/\btootbelt\b|\btoothbelt\b/g, 'tooth belt'],
  [/\bflendes\b|\bflenge\b/g, 'flange'],
  [/\belboch\b/g, 'elbow'],
  [/\boverloand\b/g, 'overload'],
  [/\binventer\b/g, 'inverter'],
  [/\bcapasitor\b|\bkapasitor\b/g, 'capacitor'],
  [/\brealy\b/g, 'relay'],
  [/\bselenoide\b|\bselenoid\b/g, 'solenoid'],
  [/\bbrostel\b/g, 'carbon brush'],
  [/\bkoupling\b|\bkopling\b/g, 'coupling'],
  [/\bbatu grenda\b/g, 'batu gerinda'],
  [/\broda coster\b/g, 'roda caster'],
  [/\bneple\b|\bneppel\b/g, 'nipple'],
  [/\bferule\b/g, 'ferrule'],
  [/\bproxymity\b/g, 'proximity'],
  [/\bencorder\b/g, 'encoder'],
  [/\btravo\b/g, 'trafo'],
  [/\bstecker\b/g, 'steker'],
  [/\bsakelar\b/g, 'saklar'],
  [/\bslang\b/g, 'selang'],
  [/\buk\.?\s*/g, ''],
  [/\bmm\b/g, ''],
  [/\s*x\s*/g, 'x'],
  [/[^a-z0-9x]+/g, ' '],
];

export function normalizeNameForSimilarity(name: string): string {
  let s = (name || '').toLowerCase().trim();
  for (const [re, rep] of NORMALIZE_REPLACEMENTS) {
    s = s.replace(re, rep);
  }
  return s.replace(/\s+/g, ' ').trim();
}

export interface SimilarNameCluster {
  key: string;
  variants: Array<{ nama: string; count: number; kodes: string[] }>;
  totalParts: number;
}

export function findSimilarNameGroups(parts: SparePart[], limit = 60): SimilarNameCluster[] {
  const buckets = new Map<string, Map<string, { count: number; kodes: string[] }>>();
  for (const p of parts) {
    const raw = (p.namaBarang || '').trim();
    if (!raw || raw.length < 4) continue;
    const key = normalizeNameForSimilarity(raw);
    if (!key || key.length < 3) continue;
    let m = buckets.get(key);
    if (!m) {
      m = new Map();
      buckets.set(key, m);
    }
    const cur = m.get(raw) || { count: 0, kodes: [] };
    cur.count += 1;
    if (cur.kodes.length < 3) cur.kodes.push(p.kode);
    m.set(raw, cur);
  }

  const out: SimilarNameCluster[] = [];
  for (const [key, variantMap] of buckets) {
    if (variantMap.size < 2) continue;
    const variants = Array.from(variantMap.entries())
      .map(([nama, info]) => ({ nama, count: info.count, kodes: info.kodes }))
      .sort((a, b) => b.count - a.count);
    const totalParts = variants.reduce((s, v) => s + v.count, 0);
    out.push({ key, variants, totalParts });
  }
  out.sort((a, b) => b.totalParts - a.totalParts || b.variants.length - a.variants.length);
  return out.slice(0, limit);
}

// ── Store / remark notes embedded inside namaBarang (read-only audit) ──
const STORE_NOTE_RE = /\b(tokopedia|shopee|bukalapak|lazada|blibli|olx|by\.?\s*[a-z]{2,12}|tidak ada nama kode barang|nama kosong|no name|temp|belum ada nama|hapus)\b/i;

export interface StoreNoteFinding {
  kode: string;
  namaBarang: string;
  matchedTag: string;
  suggestedClean: string;
  lokasi: string;
}

export function findStoreNotesInNames(parts: SparePart[], limit = 100): StoreNoteFinding[] {
  const out: StoreNoteFinding[] = [];
  for (const p of parts) {
    const raw = (p.namaBarang || '').trim();
    if (!raw) {
      out.push({ kode: p.kode, namaBarang: '(Nama Kosong)', matchedTag: 'Nama Kosong', suggestedClean: '(Perlu diisi di file sumber)', lokasi: p.lokasi || '-' });
      continue;
    }
    const m = raw.match(STORE_NOTE_RE);
    if (m) {
      const cleaned = raw
        .replace(/\(\s*(?:tokopedia|shopee|bukalapak|lazada|blibli|by\.?\s*[^)]+)\s*\)/gi, '')
        .replace(/\b(?:tokopedia|shopee|bukalapak|lazada|blibli|by\.?\s*[a-z0-9._-]+)\b/gi, '')
        .replace(/\s*[-/,|]\s*$/, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
      out.push({
        kode: p.kode,
        namaBarang: raw,
        matchedTag: m[0],
        suggestedClean: cleaned || raw,
        lokasi: p.lokasi || '-',
      });
    }
    if (out.length >= limit) break;
  }
  return out;
}

// ── Inch ↔ mm converter ──
export interface InchMmResult {
  mmText: string;
  inchText: string;
  summary: string;
}

function parseFraction(s: string): number | null {
  const clean = s.trim().replace(/"/g, '').replace(/''/g, '').replace(/in(?:ch)?$/i, '').trim();
  const mixed = clean.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/);
  if (mixed) {
    const denom = Number(mixed[3]);
    if (!denom) return null;
    return Number(mixed[1]) + Number(mixed[2]) / denom;
  }
  const frac = clean.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (frac) {
    const denom = Number(frac[2]);
    if (!denom) return null;
    return Number(frac[1]) / denom;
  }
  const n = Number(clean.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

export function convertInchMm(raw: string): InchMmResult | null {
  const text = raw.trim();
  if (!text) return null;

  // Multi-dimension e.g. 24x24x12"
  const parts = text.replace(/["'”]/g, '').split(/\s*[xX×]\s*/).filter(Boolean);
  if (parts.length > 1) {
    const nums = parts.map(parseFraction);
    if (nums.every((n): n is number => n !== null && n > 0)) {
      const mmArr = nums.map((n) => Number((n * 25.4).toFixed(1)));
      const inArr = nums.map((n) => Number((n / 25.4).toFixed(3)));
      return {
        mmText: `${mmArr.join(' × ')} mm`,
        inchText: `${inArr.join(' × ')} "`,
        summary: `${parts.join('×')}" = ${mmArr.join('×')} mm`,
      };
    }
  }

  const val = parseFraction(text);
  if (val === null || val <= 0) return null;
  const toMm = Number((val * 25.4).toFixed(2));
  const toIn = Number((val / 25.4).toFixed(3));
  return {
    mmText: `${toMm} mm`,
    inchText: `${toIn} "`,
    summary: `${val}" = ${toMm} mm  |  ${val} mm = ${toIn}"`,
  };
}

// ── Auto-detect Standard Codes inside Dimension Finder search bar ──
export interface AutoDetectedStandard {
  partTypeId: string;
  label: string;
  detail: string;
  numericValues: Record<string, string>;
  specValues: Record<string, string>;
}

const VBELT_PROFILE_DIM: Record<string, { w: number; h: number }> = {
  Z: { w: 10, h: 6 },
  M: { w: 10, h: 6 },
  A: { w: 13, h: 8 },
  B: { w: 17, h: 11 },
  C: { w: 22, h: 14 },
  SPZ: { w: 9.7, h: 8 },
  SPA: { w: 12.7, h: 10 },
  SPB: { w: 16.3, h: 13 },
  SPC: { w: 22, h: 18 },
};

const TIMING_PITCH: Record<string, number> = {
  MXL: 2.032,
  XL: 5.08,
  L: 9.525,
  H: 12.7,
};

export function autoDetectStandardCode(
  query: string,
  dimensionTypes: PartDimensionType[],
  allRefs: SavedDimensionRef[],
): AutoDetectedStandard | null {
  const raw = query.trim();
  if (raw.length < 3) return null;
  const upper = raw.toUpperCase();
  const hasType = (id: string) => dimensionTypes.some((t) => t.id === id);

  // 1) V-Belt: e.g. "A-51", "A51", "B-68", "C 75", "SPB-1400"
  const vb = upper.match(/^(SPZ|SPA|SPB|SPC|Z|A|B|C|M)[-\s]?(\d{2,4}(?:\.\d+)?)$/);
  if (vb && hasType('v_belt')) {
    const prof = vb[1];
    const num = Number(vb[2]);
    const dims = VBELT_PROFILE_DIM[prof];
    if (dims && num >= 10 && num <= 5000) {
      const isMetric = prof.startsWith('SP');
      const liMm = isMetric ? num : Number((num * 25.4).toFixed(0));
      return {
        partTypeId: 'v_belt',
        label: `V-Belt ${prof}-${vb[2]}`,
        detail: isMetric
          ? `Profil ${prof}: Lw=${liMm} mm, Lebar atas ${dims.w} mm, Tinggi ${dims.h} mm.`
          : `Profil ${prof}: ${num}" ≈ ${liMm} mm (Li), Lebar atas ${dims.w} mm, Tinggi ${dims.h} mm.`,
        numericValues: { ID: String(liMm), OD: String(dims.w), W: String(dims.h) },
        specValues: { PROFILE: prof },
      };
    }
  }

  // 2) Imperial Timing Belt: e.g. "360H150", "150L050", "100XL037"
  const tb = upper.match(/^(\d{2,4})(MXL|XL|L|H)(\d{2,3})$/);
  if (tb && hasType('timing_belt')) {
    const lenIn = Number(tb[1]) / 10;
    const prof = tb[2];
    const wIn = Number(tb[3]) / 100;
    const lpMm = Number((lenIn * 25.4).toFixed(1));
    const wMm = Number((wIn * 25.4).toFixed(1));
    const pitch = TIMING_PITCH[prof] || 12.7;
    return {
      partTypeId: 'timing_belt',
      label: `Timing Belt ${raw.toUpperCase()}`,
      detail: `Panjang ${lenIn}" (${lpMm} mm) • Pitch ${prof} ${pitch} mm • Lebar ${wIn}" (${wMm} mm).`,
      numericValues: { ID: String(lpMm), OD: String(pitch), W: String(wMm) },
      specValues: { PROFILE: prof },
    };
  }

  // 3) Metric Timing Belt HTD / T: e.g. "500-5M-15" or "T10-1000-25"
  const htd = upper.match(/^(\d{2,4})[- ](3M|5M|8M|14M)[- ](\d{1,3})$/);
  if (htd && hasType('timing_belt')) {
    const pitch = Number(htd[2].replace('M', ''));
    return {
      partTypeId: 'timing_belt',
      label: `Timing Belt HTD ${htd[1]}-${htd[2]}-${htd[3]}`,
      detail: `Lp=${htd[1]} mm • Pitch ${pitch} mm • Lebar ${htd[3]} mm.`,
      numericValues: { ID: htd[1], OD: String(pitch), W: htd[3] },
      specValues: { PROFILE: htd[2] },
    };
  }

  // 4) Festo Pneumatic Cylinders: DSNU-25-100, DNC-40-200, ADVU-32-50, ADN-20-25, DSBC-50-100, DFM-20-50
  const cyl = upper.match(/^(DSNU|DNC|DSBC|ADVU|ADN|DFM)[-\s]?(\d{2,3})[-\s]?(\d{1,4})/);
  if (cyl && hasType('pneumatic_cylinder')) {
    return {
      partTypeId: 'pneumatic_cylinder',
      label: `Silinder ${cyl[1]}-${cyl[2]}-${cyl[3]}`,
      detail: `Seri ${cyl[1]} • Bore Ø${cyl[2]} mm • Stroke ${cyl[3]} mm.`,
      numericValues: {},
      specValues: { SERIES: cyl[1], BORE: cyl[2], STROKE: cyl[3] },
    };
  }

  // 5) Push-In Pneumatic Fitting: QSL-G1/4-8, QS-1/8-6, QSY-6, QST-8
  const qs = upper.match(/^(QSL|QSY|QST|QSM|NPQH|QS)[-\s]?(?:(M5|[GR]?\d\/\d)[-\s])?(\d{1,2})$/);
  if (qs && hasType('pneumatic_fitting')) {
    const thread = qs[2] ? (qs[2].match(/^\d/) ? `G${qs[2]}` : qs[2]) : '';
    return {
      partTypeId: 'pneumatic_fitting',
      label: `Push-In ${raw.toUpperCase()}`,
      detail: `Tipe ${qs[1]}${thread ? ` • Drat ${thread}` : ''} • Tubing Ø${qs[3]} mm.`,
      numericValues: {},
      specValues: { TYPE: qs[1], ...(thread ? { THREAD: thread } : {}), TUBE: qs[3] },
    };
  }

  // 6) Bushing MB / DU: MB1620, DU2025
  const bush = upper.match(/^(MB|DU)[-\s]?(\d{2})(\d{2})$/);
  if (bush && hasType('bushing')) {
    const id = Number(bush[2]);
    const len = Number(bush[3]);
    const od = id >= 20 ? id + 3 : id + 2;
    return {
      partTypeId: 'bushing',
      label: `Bushing ${bush[1]}${bush[2]}${bush[3]}`,
      detail: `ID=${id} mm • OD estimasi ${od} mm • Panjang ${len} mm.`,
      numericValues: { ID: String(id), OD: String(od), W: String(len) },
      specValues: {},
    };
  }

  // 7) O-Ring standard codes: "ORING 219", "G75", "P20", "S16", "AS568-219"
  const orMatch = upper.match(/^(?:O[-\s]?RING\s+)?(?:(AS568[-\s]?)(\d{3})|(?:JIS\s+)?([PGS])(\d{1,3}A?))$/);
  if (orMatch && hasType('oring')) {
    const code = orMatch[2] ? `AS568-${orMatch[2]}` : `JIS ${orMatch[3]}${orMatch[4]}`;
    const found = allRefs.find((r) => r.partTypeId === 'oring' && (r.referenceTitle || '').toUpperCase().startsWith(code));
    if (found) {
      return {
        partTypeId: 'oring',
        label: `O-Ring ${code}`,
        detail: `CS=${found.values.CS} mm × ID=${found.values.ID} mm (OD ≈ ${found.values.OD} mm).`,
        numericValues: {
          CS: String(found.values.CS ?? ''),
          ID: String(found.values.ID ?? ''),
          OD: String(found.values.OD ?? ''),
        },
        specValues: {},
      };
    }
  }

  // 8) Exact catalog match on all bearing families (511/512 thrust, AXK, HK/NK, 302/320/322 tapered, NU, 222, 12/22, 72/73, UC/UCP/UCF/UCFL, CF/KR, 6xxx/608/625)
  const brgMatch = upper.match(
    /^(?:(?:BEARING|LAHER|BERING)\s+)?(UCFL|UCF|UCP|UC|AXK|HK|NK|NU|CF|KR|51[1234]\d{2}|52[23]\d{2}|302\d{2}|32[02]\d{2}|22[23]\d{2}|7[23]\d{2}|1[23]\d{2}|2[23]\d{2}|6[02389]\d{2}|6(?:08|25|26|27|29))(\d{1,4}(?:\/\d{2})?)?/,
  );
  if (brgMatch && hasType('bearing')) {
    const key = `${brgMatch[1]}${brgMatch[2] || ''}`.replace(/\s+/g, '');
    // Match exact code token first (searchCodes or title prefix before " —")
    const found =
      allRefs.find(
        (r) =>
          r.partTypeId === 'bearing' &&
          (r.searchCodes || []).some((c) => c.toUpperCase().replace(/\s+/g, '') === key),
      ) ||
      allRefs.find(
        (r) =>
          r.partTypeId === 'bearing' &&
          (r.referenceTitle || '').toUpperCase().split(/[—/]/)[0].trim().replace(/\s+/g, '') === key,
      ) ||
      allRefs.find(
        (r) =>
          r.partTypeId === 'bearing' &&
          key.length >= 4 &&
          (r.referenceTitle || '').toUpperCase().startsWith(key),
      );
    if (found) {
      return {
        partTypeId: 'bearing',
        label: found.referenceTitle || key,
        detail: found.notes || `d=${found.values.ID} × D=${found.values.OD} × B/T=${found.values.W} mm`,
        numericValues: {
          ID: String(found.values.ID ?? ''),
          OD: String(found.values.OD ?? ''),
          W: String(found.values.W ?? ''),
        },
        specValues: {},
      };
    }
  }

  return null;
}

// ── Bearing / Dimension Equivalents (Read-only suggestions) ──
const BEARING_SUFFIX_MAP = ['2RS', '2RSR', '2RSH', 'LLU', 'DDU', 'ZZ', '2Z', 'Z', 'OPEN'];

export function findEquivalentParts(
  parts: SparePart[],
  currentQuery: string,
  excludeKodes: Set<string>,
  limit = 10,
): Array<{ part: SparePart; reason: string }> {
  const q = currentQuery.trim().toUpperCase();
  if (q.length < 3) return [];

  // Match bearing base number e.g. 6204-2RS -> base 6204
  const bm = q.match(/\b(6\d{3}|60[0-9]|62[0-9]|63[0-9]|30[23]\d{2}|32[02]\d{2}|51[12]\d{2}|22[23]\d{2}|HK\d{4}|NU\d{3,4}|UCP\d{3}|UCF\d{3})(?:[-\s]?(2RSR|2RSH|2RS|LLU|DDU|2Z|ZZ|Z))?\b/);
  if (bm) {
    const base = bm[1];
    const reqSuffix = bm[2] || '';
    const out: Array<{ part: SparePart; reason: string }> = [];
    for (const p of parts) {
      if (excludeKodes.has(p.kode)) continue;
      const u = (p.namaBarang || '').toUpperCase();
      if (!u.includes(base)) continue;
      const matchedSuffix = BEARING_SUFFIX_MAP.find((sf) => u.includes(sf)) || '';
      const sameFamily = matchedSuffix !== reqSuffix || reqSuffix === '';
      if (sameFamily) {
        out.push({
          part: p,
          reason: matchedSuffix
            ? `Seri dasar sama (${base}), varian tutup ${matchedSuffix}`
            : `Seri dasar sama (${base})`,
        });
        if (out.length >= limit) break;
      }
    }
    return out;
  }

  return [];
}

// ── ISO Metric Bolt Thread (M) ↔ Wrench / Hex Key (L) Interlock ──
export interface MetricBoltSpec {
  thread: number; // e.g. 8 for M8
  hexWrench: number; // Across flats for Hex Bolt (DIN 933/931), e.g. 13
  socketKey: number; // Hex key "L" size for Socket Cap (DIN 912), e.g. 6
}

export const METRIC_BOLT_INTERLOCK: MetricBoltSpec[] = [
  { thread: 2, hexWrench: 4, socketKey: 1.5 },
  { thread: 2.5, hexWrench: 5, socketKey: 2 },
  { thread: 3, hexWrench: 5.5, socketKey: 2.5 },
  { thread: 4, hexWrench: 7, socketKey: 3 },
  { thread: 5, hexWrench: 8, socketKey: 4 },
  { thread: 6, hexWrench: 10, socketKey: 5 },
  { thread: 8, hexWrench: 13, socketKey: 6 },
  { thread: 10, hexWrench: 17, socketKey: 8 },
  { thread: 12, hexWrench: 19, socketKey: 10 },
  { thread: 14, hexWrench: 22, socketKey: 12 },
  { thread: 16, hexWrench: 24, socketKey: 14 },
  { thread: 18, hexWrench: 27, socketKey: 14 },
  { thread: 20, hexWrench: 30, socketKey: 17 },
  { thread: 22, hexWrench: 32, socketKey: 17 },
  { thread: 24, hexWrench: 36, socketKey: 19 },
  { thread: 27, hexWrench: 41, socketKey: 19 },
  { thread: 30, hexWrench: 46, socketKey: 22 },
  { thread: 36, hexWrench: 55, socketKey: 27 },
];

export function formatBoltKeySize(threadMm: number, headType?: string): string {
  const spec = METRIC_BOLT_INTERLOCK.find((s) => s.thread === threadMm);
  if (!spec) return '';
  const ht = (headType || '').toLowerCase();
  if (ht.includes('socket') || ht.startsWith('l ') || ht === 'l' || ht.includes('verseng')) {
    return `L${spec.socketKey}`;
  }
  return String(spec.hexWrench);
}

export function lookupBoltThreadFromKey(rawKey: string, headType?: string): number | null {
  const s = rawKey.trim().toUpperCase().replace(',', '.');
  if (!s) return null;
  const isL = s.startsWith('L');
  const numStr = s.replace(/^(L|KUNCI|K)\s*/i, '').trim();
  const n = Number.parseFloat(numStr);
  if (!Number.isFinite(n) || n <= 0) return null;

  const ht = (headType || '').toLowerCase();
  const preferL = isL || ht.includes('socket') || ht.startsWith('l ') || ht === 'l' || ht.includes('verseng');

  if (preferL) {
    const bySocket = METRIC_BOLT_INTERLOCK.find((b) => b.socketKey === n);
    if (bySocket) return bySocket.thread;
    const byHex = METRIC_BOLT_INTERLOCK.find((b) => b.hexWrench === n);
    return byHex ? byHex.thread : null;
  }
  const byHex = METRIC_BOLT_INTERLOCK.find((b) => b.hexWrench === n);
  if (byHex) return byHex.thread;
  const bySocket = METRIC_BOLT_INTERLOCK.find((b) => b.socketKey === n);
  return bySocket ? bySocket.thread : null;
}

