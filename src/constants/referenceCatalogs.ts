import type { SavedDimensionRef } from '../types';
import { STANDARD_BEARING_REFS } from './bearingCatalog';
import { detectBearingVariantFromText, getBearingVariantMeta } from './bearingVariants';

const SEEDED_TS = '2026-12-26T00:00:00.000Z';

function makeRef(
  idSuffix: string,
  partTypeId: string,
  partTypeName: string,
  queryKey: string,
  orderSnapshot: string[],
  values: Record<string, number>,
  referenceTitle: string,
  notes: string,
  specValues?: Record<string, string>,
  searchCodes?: string[],
): SavedDimensionRef {
  return {
    id: `ref_std_${idSuffix.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    partTypeId,
    partTypeName,
    queryKey,
    orderSnapshot,
    values,
    ...(specValues && Object.keys(specValues).length > 0 ? { specValues } : {}),
    ...(searchCodes && searchCodes.length > 0 ? { searchCodes } : {}),
    source: 'manual',
    referenceTitle,
    notes,
    savedAt: SEEDED_TS,
  };
}

// ── 1. Extended Bearings (Pillow Block UCP/UCF/UCFL, Cam Follower CF/KR, Taper/Spherical) ──
const EXTENDED_BEARING_SPECS: Array<[string, string, number, number, number, string]> = [
  ['UCP204', 'Pillow Block Bearing (UCP)', 20, 47, 31, 'Insert bearing UC204 + rumah P204. Shaft(d)=20 mm, B=31 mm.'],
  ['UCP205', 'Pillow Block Bearing (UCP)', 25, 52, 34.1, 'Insert bearing UC205 + rumah P205. Shaft(d)=25 mm, B=34.1 mm.'],
  ['UCP206', 'Pillow Block Bearing (UCP)', 30, 62, 38.1, 'Insert bearing UC206 + rumah P206. Shaft(d)=30 mm, B=38.1 mm.'],
  ['UCP207', 'Pillow Block Bearing (UCP)', 35, 72, 42.9, 'Insert bearing UC207 + rumah P207. Shaft(d)=35 mm, B=42.9 mm.'],
  ['UCP208', 'Pillow Block Bearing (UCP)', 40, 80, 49.2, 'Insert bearing UC208 + rumah P208. Shaft(d)=40 mm, B=49.2 mm.'],
  ['UCP209', 'Pillow Block Bearing (UCP)', 45, 85, 49.2, 'Insert bearing UC209 + rumah P209. Shaft(d)=45 mm, B=49.2 mm.'],
  ['UCP210', 'Pillow Block Bearing (UCP)', 50, 90, 51.6, 'Insert bearing UC210 + rumah P210. Shaft(d)=50 mm, B=51.6 mm.'],
  ['UCF204', 'Flange Bearing 4-Bolt (UCF)', 20, 47, 31, 'Square flange bearing 4 baut UCF204. Shaft(d)=20 mm, lebar ring dalam B=31 mm.'],
  ['UCF205', 'Flange Bearing 4-Bolt (UCF)', 25, 52, 34.1, 'Square flange bearing 4 baut UCF205. Shaft(d)=25 mm, lebar ring dalam B=34.1 mm.'],
  ['UCF206', 'Flange Bearing 4-Bolt (UCF)', 30, 62, 38.1, 'Square flange bearing 4 baut UCF206. Shaft(d)=30 mm, lebar ring dalam B=38.1 mm.'],
  ['UCF207', 'Flange Bearing 4-Bolt (UCF)', 35, 72, 42.9, 'Square flange bearing 4 baut UCF207. Shaft(d)=35 mm, lebar ring dalam B=42.9 mm.'],
  ['UCF208', 'Flange Bearing 4-Bolt (UCF)', 40, 80, 49.2, 'Square flange bearing 4 baut UCF208. Shaft(d)=40 mm, lebar ring dalam B=49.2 mm.'],
  ['UCFL204', 'Flange Bearing 2-Bolt (UCFL)', 20, 47, 31, 'Oval flange bearing 2 baut UCFL204. Shaft(d)=20 mm, B=31 mm.'],
  ['UCFL205', 'Flange Bearing 2-Bolt (UCFL)', 25, 52, 34.1, 'Oval flange bearing 2 baut UCFL205. Shaft(d)=25 mm, B=34.1 mm.'],
  ['UCFL206', 'Flange Bearing 2-Bolt (UCFL)', 30, 62, 38.1, 'Oval flange bearing 2 baut UCFL206. Shaft(d)=30 mm, B=38.1 mm.'],
  ['UCFL207', 'Flange Bearing 2-Bolt (UCFL)', 35, 72, 42.9, 'Oval flange bearing 2 baut UCFL207. Shaft(d)=35 mm, B=42.9 mm.'],
  ['UCFL208', 'Flange Bearing 2-Bolt (UCFL)', 40, 80, 49.2, 'Oval flange bearing 2 baut UCFL208. Shaft(d)=40 mm, B=49.2 mm.'],
  ['CF6 / KR16', 'Cam Follower (Stud Type)', 6, 16, 11, 'Cam follower CF6 (KR16). Stud(d1)=6 × Roller OD=16 × Width(C)=11 mm.'],
  ['CF8 / KR19', 'Cam Follower (Stud Type)', 8, 19, 11, 'Cam follower CF8 (KR19). Stud(d1)=8 × Roller OD=19 × Width(C)=11 mm.'],
  ['CF10 / KR22', 'Cam Follower (Stud Type)', 10, 22, 12, 'Cam follower CF10 (KR22). Stud(d1)=10 × Roller OD=22 × Width(C)=12 mm.'],
  ['CF12 / KR30', 'Cam Follower (Stud Type)', 12, 30, 14, 'Cam follower CF12 (KR30). Stud(d1)=12 × Roller OD=30 × Width(C)=14 mm.'],
  ['CF16 / KR35', 'Cam Follower (Stud Type)', 16, 35, 18, 'Cam follower CF16 (KR35). Stud(d1)=16 × Roller OD=35 × Width(C)=18 mm.'],
  ['CF18 / KR40', 'Cam Follower (Stud Type)', 18, 40, 20, 'Cam follower CF18 (KR40). Stud(d1)=18 × Roller OD=40 × Width(C)=20 mm.'],
  ['CF20 / KR52', 'Cam Follower (Stud Type)', 20, 52, 24, 'Cam follower CF20 (KR52). Stud(d1)=20 × Roller OD=52 × Width(C)=24 mm.'],
  ['32205', 'Tapered Roller Bearing (32200)', 25, 52, 19.25, 'Tapered roller bearing beban berat 32205. d=25 × D=52 × T=19.25 mm.'],
  ['32206', 'Tapered Roller Bearing (32200)', 30, 62, 21.25, 'Tapered roller bearing beban berat 32206. d=30 × D=62 × T=21.25 mm.'],
  ['32208', 'Tapered Roller Bearing (32200)', 40, 80, 24.75, 'Tapered roller bearing beban berat 32208. d=40 × D=80 × T=24.75 mm.'],
  ['22206', 'Spherical Roller Bearing (22200)', 30, 62, 20, 'Spherical roller bearing double-row 22206. d=30 × D=62 × B=20 mm.'],
  ['22210', 'Spherical Roller Bearing (22200)', 50, 90, 23, 'Spherical roller bearing double-row 22210. d=50 × D=90 × B=23 mm.'],
  // Popular SKF / NSK / NTN Self-Aligning, Angular Contact, Tapered & Cylindrical Bearings
  ['1204', 'Self-Aligning Ball Bearing (1200)', 20, 47, 14, 'Self-aligning double-row ball bearing SKF/NSK/NTN 1204. d=20 × D=47 × B=14 mm.'],
  ['1205', 'Self-Aligning Ball Bearing (1200)', 25, 52, 15, 'Self-aligning double-row ball bearing SKF/NSK/NTN 1205. d=25 × D=52 × B=15 mm.'],
  ['1206', 'Self-Aligning Ball Bearing (1200)', 30, 62, 16, 'Self-aligning double-row ball bearing SKF/NSK/NTN 1206. d=30 × D=62 × B=16 mm.'],
  ['2205', 'Self-Aligning Ball Bearing (2200)', 25, 52, 18, 'Self-aligning double-row ball bearing lebar 2205 (2RS/K). d=25 × D=52 × B=18 mm.'],
  ['2206', 'Self-Aligning Ball Bearing (2200)', 30, 62, 20, 'Self-aligning double-row ball bearing lebar 2206 (2RS/K). d=30 × D=62 × B=20 mm.'],
  ['7204', 'Angular Contact Ball Bearing (7200)', 20, 47, 14, 'Angular contact ball bearing SKF/NSK/NTN 7204 (B/BE). d=20 × D=47 × B=14 mm.'],
  ['7205', 'Angular Contact Ball Bearing (7200)', 25, 52, 15, 'Angular contact ball bearing SKF/NSK/NTN 7205 (B/BE). d=25 × D=52 × B=15 mm.'],
  ['7206', 'Angular Contact Ball Bearing (7200)', 30, 62, 16, 'Angular contact ball bearing SKF/NSK/NTN 7206 (B/BE). d=30 × D=62 × B=16 mm.'],
  ['7305', 'Angular Contact Ball Bearing (7300)', 25, 62, 17, 'Angular contact ball bearing heavy 7305 (B/BE). d=25 × D=62 × B=17 mm.'],
  ['7306', 'Angular Contact Ball Bearing (7300)', 30, 72, 19, 'Angular contact ball bearing heavy 7306 (B/BE). d=30 × D=72 × B=19 mm.'],
  ['30207', 'Tapered Roller Bearing (30200)', 35, 72, 18.25, 'Tapered roller bearing SKF/NSK/NTN 30207. d=35 × D=72 × T=18.25 mm.'],
  ['30208', 'Tapered Roller Bearing (30200)', 40, 80, 19.75, 'Tapered roller bearing SKF/NSK/NTN 30208. d=40 × D=80 × T=19.75 mm.'],
  ['NU207', 'Cylindrical Roller Bearing (NU)', 35, 72, 17, 'Cylindrical roller bearing SKF/NSK/NTN NU207. d=35 × D=72 × B=17 mm.'],
  ['NU208', 'Cylindrical Roller Bearing (NU)', 40, 80, 18, 'Cylindrical roller bearing SKF/NSK/NTN NU208. d=40 × D=80 × B=18 mm.'],
  ['22207', 'Spherical Roller Bearing (22200)', 35, 72, 23, 'Spherical roller bearing SKF/NSK/NTN 22207. d=35 × D=72 × B=23 mm.'],
  ['22209', 'Spherical Roller Bearing (22200)', 45, 85, 23, 'Spherical roller bearing SKF/NSK/NTN 22209. d=45 × D=85 × B=23 mm.'],
  ['UC204', 'Insert Ball Bearing (UC)', 20, 47, 31, 'Insert bearing set-screw NTN/SKF/NSK UC204. Shaft(d)=20 × D=47 × B=31 mm.'],
  ['UC205', 'Insert Ball Bearing (UC)', 25, 52, 34.1, 'Insert bearing set-screw NTN/SKF/NSK UC205. Shaft(d)=25 × D=52 × B=34.1 mm.'],
  ['UC206', 'Insert Ball Bearing (UC)', 30, 62, 38.1, 'Insert bearing set-screw NTN/SKF/NSK UC206. Shaft(d)=30 × D=62 × B=38.1 mm.'],
  ['UC207', 'Insert Ball Bearing (UC)', 35, 72, 42.9, 'Insert bearing set-screw NTN/SKF/NSK UC207. Shaft(d)=35 × D=72 × B=42.9 mm.'],
  ['UC208', 'Insert Ball Bearing (UC)', 40, 80, 49.2, 'Insert bearing set-screw NTN/SKF/NSK UC208. Shaft(d)=40 × D=80 × B=49.2 mm.'],
];

// ── 2. O-Ring (JIS B 2401 P / G / S & AS568 Dash Sizes) ──
const ORING_SPECS: Array<[string, string, number, number]> = [
  // JIS P-series
  ['JIS P5', 'O-Ring JIS B 2401 P', 1.9, 4.8],
  ['JIS P6', 'O-Ring JIS B 2401 P', 1.9, 5.8],
  ['JIS P7', 'O-Ring JIS B 2401 P', 1.9, 6.8],
  ['JIS P8', 'O-Ring JIS B 2401 P', 1.9, 7.8],
  ['JIS P9', 'O-Ring JIS B 2401 P', 1.9, 8.8],
  ['JIS P10', 'O-Ring JIS B 2401 P', 1.9, 9.8],
  ['JIS P11', 'O-Ring JIS B 2401 P', 2.4, 10.8],
  ['JIS P12', 'O-Ring JIS B 2401 P', 2.4, 11.8],
  ['JIS P14', 'O-Ring JIS B 2401 P', 2.4, 13.8],
  ['JIS P15', 'O-Ring JIS B 2401 P', 2.4, 14.8],
  ['JIS P16', 'O-Ring JIS B 2401 P', 2.4, 15.8],
  ['JIS P18', 'O-Ring JIS B 2401 P', 2.4, 17.8],
  ['JIS P20', 'O-Ring JIS B 2401 P', 2.4, 19.8],
  ['JIS P22', 'O-Ring JIS B 2401 P', 2.4, 21.8],
  ['JIS P22A', 'O-Ring JIS B 2401 P', 3.5, 21.7],
  ['JIS P24', 'O-Ring JIS B 2401 P', 3.5, 23.7],
  ['JIS P25', 'O-Ring JIS B 2401 P', 3.5, 24.7],
  ['JIS P26', 'O-Ring JIS B 2401 P', 3.5, 25.7],
  ['JIS P28', 'O-Ring JIS B 2401 P', 3.5, 27.7],
  ['JIS P30', 'O-Ring JIS B 2401 P', 3.5, 29.7],
  ['JIS P32', 'O-Ring JIS B 2401 P', 3.5, 31.7],
  ['JIS P34', 'O-Ring JIS B 2401 P', 3.5, 33.7],
  ['JIS P36', 'O-Ring JIS B 2401 P', 3.5, 35.7],
  ['JIS P38', 'O-Ring JIS B 2401 P', 3.5, 37.7],
  ['JIS P40', 'O-Ring JIS B 2401 P', 3.5, 39.7],
  ['JIS P45', 'O-Ring JIS B 2401 P', 3.5, 44.7],
  ['JIS P50', 'O-Ring JIS B 2401 P', 3.5, 49.7],
  // JIS G-series (Fixed / Static)
  ['JIS G25', 'O-Ring JIS B 2401 G', 3.1, 24.4],
  ['JIS G30', 'O-Ring JIS B 2401 G', 3.1, 29.4],
  ['JIS G35', 'O-Ring JIS B 2401 G', 3.1, 34.4],
  ['JIS G40', 'O-Ring JIS B 2401 G', 3.1, 39.4],
  ['JIS G45', 'O-Ring JIS B 2401 G', 3.1, 44.4],
  ['JIS G50', 'O-Ring JIS B 2401 G', 3.1, 49.4],
  ['JIS G55', 'O-Ring JIS B 2401 G', 3.1, 54.4],
  ['JIS G60', 'O-Ring JIS B 2401 G', 3.1, 59.4],
  ['JIS G65', 'O-Ring JIS B 2401 G', 3.1, 64.4],
  ['JIS G70', 'O-Ring JIS B 2401 G', 3.1, 69.4],
  ['JIS G75', 'O-Ring JIS B 2401 G', 3.1, 74.4],
  ['JIS G80', 'O-Ring JIS B 2401 G', 3.1, 79.4],
  ['JIS G85', 'O-Ring JIS B 2401 G', 3.1, 84.4],
  ['JIS G90', 'O-Ring JIS B 2401 G', 3.1, 89.4],
  ['JIS G95', 'O-Ring JIS B 2401 G', 3.1, 94.4],
  ['JIS G100', 'O-Ring JIS B 2401 G', 3.1, 99.4],
  // JIS S-series
  ['JIS S10', 'O-Ring JIS B 2401 S', 1.5, 9.5],
  ['JIS S12', 'O-Ring JIS B 2401 S', 1.5, 11.5],
  ['JIS S16', 'O-Ring JIS B 2401 S', 1.5, 15.5],
  ['JIS S20', 'O-Ring JIS B 2401 S', 1.5, 19.5],
  ['JIS S25', 'O-Ring JIS B 2401 S', 2.0, 24.5],
  ['JIS S30', 'O-Ring JIS B 2401 S', 2.0, 29.5],
  ['JIS S40', 'O-Ring JIS B 2401 S', 2.0, 39.5],
  ['JIS S50', 'O-Ring JIS B 2401 S', 2.0, 49.5],
  // AS568 Dash Sizes
  ['AS568-005', 'O-Ring AS568', 1.78, 2.57],
  ['AS568-006', 'O-Ring AS568', 1.78, 2.9],
  ['AS568-007', 'O-Ring AS568', 1.78, 3.68],
  ['AS568-008', 'O-Ring AS568', 1.78, 4.47],
  ['AS568-009', 'O-Ring AS568', 1.78, 5.28],
  ['AS568-010', 'O-Ring AS568', 1.78, 6.07],
  ['AS568-011', 'O-Ring AS568', 1.78, 7.65],
  ['AS568-012', 'O-Ring AS568', 1.78, 9.25],
  ['AS568-013', 'O-Ring AS568', 1.78, 10.82],
  ['AS568-014', 'O-Ring AS568', 1.78, 12.42],
  ['AS568-015', 'O-Ring AS568', 1.78, 14.0],
  ['AS568-016', 'O-Ring AS568', 1.78, 15.6],
  ['AS568-119', 'O-Ring AS568', 2.62, 23.47],
  ['AS568-136', 'O-Ring AS568', 2.62, 50.47],
  ['AS568-219', 'O-Ring AS568', 3.53, 32.92],
  ['AS568-252', 'O-Ring AS568', 3.53, 132.94],
  ['AS568-358', 'O-Ring AS568', 5.33, 142.24],
  ['AS568-426', 'O-Ring AS568', 6.99, 116.84],
];

// ── 3. V-Belt & Timing Belt Profiles ──
const VBELT_SPECS: Array<[string, number, number, number, string, string]> = [
  ['A-30', 13, 8, 762, 'A', 'V-Belt A-30: Panjang dalam Li ≈ 762 mm (30"), lebar atas 13 mm, tebal 8 mm.'],
  ['A-36', 13, 8, 914, 'A', 'V-Belt A-36: Panjang dalam Li ≈ 914 mm (36"), lebar atas 13 mm, tebal 8 mm.'],
  ['A-40', 13, 8, 1016, 'A', 'V-Belt A-40: Panjang dalam Li ≈ 1016 mm (40"), lebar atas 13 mm, tebal 8 mm.'],
  ['A-45', 13, 8, 1143, 'A', 'V-Belt A-45: Panjang dalam Li ≈ 1143 mm (45"), lebar atas 13 mm, tebal 8 mm.'],
  ['A-51', 13, 8, 1295, 'A', 'V-Belt A-51: Panjang dalam Li ≈ 1295 mm (51"), lebar atas 13 mm, tebal 8 mm.'],
  ['A-60', 13, 8, 1524, 'A', 'V-Belt A-60: Panjang dalam Li ≈ 1524 mm (60"), lebar atas 13 mm, tebal 8 mm.'],
  ['B-42', 17, 11, 1067, 'B', 'V-Belt B-42: Panjang dalam Li ≈ 1067 mm (42"), lebar atas 17 mm, tebal 11 mm.'],
  ['B-52', 17, 11, 1321, 'B', 'V-Belt B-52: Panjang dalam Li ≈ 1321 mm (52"), lebar atas 17 mm, tebal 11 mm.'],
  ['B-60', 17, 11, 1524, 'B', 'V-Belt B-60: Panjang dalam Li ≈ 1524 mm (60"), lebar atas 17 mm, tebal 11 mm.'],
  ['B-68', 17, 11, 1727, 'B', 'V-Belt B-68: Panjang dalam Li ≈ 1727 mm (68"), lebar atas 17 mm, tebal 11 mm.'],
  ['B-80', 17, 11, 2032, 'B', 'V-Belt B-80: Panjang dalam Li ≈ 2032 mm (80"), lebar atas 17 mm, tebal 11 mm.'],
  ['C-75', 22, 14, 1905, 'C', 'V-Belt C-75: Panjang dalam Li ≈ 1905 mm (75"), lebar atas 22 mm, tebal 14 mm.'],
  ['C-90', 22, 14, 2286, 'C', 'V-Belt C-90: Panjang dalam Li ≈ 2286 mm (90"), lebar atas 22 mm, tebal 14 mm.'],
  ['SPZ-1000', 9.7, 8, 1000, 'SPZ', 'Narrow V-Belt SPZ-1000: Lw 1000 mm, lebar atas 9.7 mm × tinggi 8 mm.'],
  ['SPA-1250', 12.7, 10, 1250, 'SPA', 'Narrow V-Belt SPA-1250: Lw 1250 mm, lebar atas 12.7 mm × tinggi 10 mm.'],
  ['SPB-1400', 16.3, 13, 1400, 'SPB', 'Narrow V-Belt SPB-1400: Lw 1400 mm, lebar atas 16.3 mm × tinggi 13 mm.'],
];

const TIMING_BELT_SPECS: Array<[string, number, number, number, string]> = [
  ['MXL', 2.032, 6, 203.2, 'Timing Belt MXL: Pitch 2.032 mm (0.080"). Kode contoh 080MXL025 = L 8.0", lebar 0.25".'],
  ['XL', 5.08, 9.5, 254, 'Timing Belt XL: Pitch 5.08 mm (0.200"). Contoh 100XL037 = L 10.0" (254 mm), W 0.37".'],
  ['L', 9.525, 12.7, 381, 'Timing Belt L: Pitch 9.525 mm (0.375"). Contoh 150L050 = L 15.0" (381 mm), W 0.50".'],
  ['H', 12.7, 25.4, 914.4, 'Timing Belt H: Pitch 12.7 mm (0.500"). Contoh 360H150 = L 36.0" (914.4 mm), W 1.50" (38.1 mm).'],
  ['HTD 3M', 3, 9, 300, 'Timing Belt HTD 3M: Pitch gigi bulat 3 mm. Kode contoh 300-3M-09 = Lp 300 mm, lebar 9 mm.'],
  ['HTD 5M', 5, 15, 500, 'Timing Belt HTD 5M: Pitch gigi bulat 5 mm. Kode contoh 500-5M-15 = Lp 500 mm, lebar 15 mm.'],
  ['HTD 8M', 8, 20, 800, 'Timing Belt HTD 8M: Pitch gigi bulat 8 mm. Kode contoh 800-8M-20 = Lp 800 mm, lebar 20 mm.'],
  ['T5', 5, 10, 500, 'Timing Belt PU T5: Pitch 5 mm trapesium. Contoh T5-500-10 = Lp 500 mm, lebar 10 mm.'],
  ['T10', 10, 25, 1000, 'Timing Belt PU T10: Pitch 10 mm trapesium. Contoh T10-1000-25 = Lp 1000 mm, lebar 25 mm.'],
  ['AT10', 10, 25, 1000, 'Timing Belt PU AT10 (High Torque): Pitch 10 mm. Contoh AT10-1000-25 = Lp 1000 mm, lebar 25 mm.'],
];

// ── 4. Oil Seal & Hydraulic Seal (TC / DHS / UHS / UPH / LBH / DKI) ──
const OIL_SEAL_SPECS: Array<[string, number, number, number, string]> = [
  ['TC 12x22x7', 12, 22, 7, 'Oil Seal TC (double lip + pegas): ID=12 × OD=22 × B=7 mm.'],
  ['TC 15x25x7', 15, 25, 7, 'Oil Seal TC: ID=15 × OD=25 × B=7 mm.'],
  ['TC 17x30x7', 17, 30, 7, 'Oil Seal TC: ID=17 × OD=30 × B=7 mm.'],
  ['TC 20x35x7', 20, 35, 7, 'Oil Seal TC: ID=20 × OD=35 × B=7 mm.'],
  ['TC 25x42x7', 25, 42, 7, 'Oil Seal TC: ID=25 × OD=42 × B=7 mm.'],
  ['TC 25x47x7', 25, 47, 7, 'Oil Seal TC: ID=25 × OD=47 × B=7 mm.'],
  ['TC 30x45x8', 30, 45, 8, 'Oil Seal TC: ID=30 × OD=45 × B=8 mm.'],
  ['TC 30x52x8', 30, 52, 8, 'Oil Seal TC: ID=30 × OD=52 × B=8 mm.'],
  ['TC 35x52x8', 35, 52, 8, 'Oil Seal TC: ID=35 × OD=52 × B=8 mm.'],
  ['TC 40x62x8', 40, 62, 8, 'Oil Seal TC: ID=40 × OD=62 × B=8 mm.'],
  ['TC 45x68x10', 45, 68, 10, 'Oil Seal TC: ID=45 × OD=68 × B=10 mm.'],
  ['TC 50x72x10', 50, 72, 10, 'Oil Seal TC: ID=50 × OD=72 × B=10 mm.'],
];

const HYD_SEAL_SPECS: Array<[string, number, number, number, string]> = [
  ['DHS 20', 20, 28, 4.5, 'Wiper/Dust seal DHS-20: ID=20 × OD=28 × T=4.5/6 mm.'],
  ['DHS 25', 25, 33, 4.5, 'Wiper/Dust seal DHS-25: ID=25 × OD=33 × T=4.5/6 mm.'],
  ['DHS 32', 32, 40, 5, 'Wiper/Dust seal DHS-32: ID=32 × OD=40 × T=5/6.5 mm.'],
  ['DHS 40', 40, 48, 5, 'Wiper/Dust seal DHS-40: ID=40 × OD=48 × T=5/6.5 mm.'],
  ['DHS 50', 50, 58, 5, 'Wiper/Dust seal DHS-50: ID=50 × OD=58 × T=5/6.5 mm.'],
  ['UHS 20', 20, 28, 5, 'Hydraulic U-Cup Seal UHS-20 (PU): ID=20 × OD=28 × T=5 mm.'],
  ['UHS 25', 25, 33, 5, 'Hydraulic U-Cup Seal UHS-25 (PU): ID=25 × OD=33 × T=5 mm.'],
  ['UHS 32', 32, 40, 6, 'Hydraulic U-Cup Seal UHS-32 (PU): ID=32 × OD=40 × T=6 mm.'],
  ['UHS 40', 40, 48, 6, 'Hydraulic U-Cup Seal UHS-40 (PU): ID=40 × OD=48 × T=6 mm.'],
  ['UPH 25', 25, 35, 6, 'Hydraulic Piston/Rod Seal UPH-25: ID=25 × OD=35 × T=6 mm.'],
  ['UPH 40', 40, 50, 6, 'Hydraulic Piston/Rod Seal UPH-40: ID=40 × OD=50 × T=6 mm.'],
  ['LBH 25', 25, 33, 4.5, 'Dust Seal NOK LBH-25: ID=25 × OD=33 × T=4.5/6 mm.'],
  ['DKI 25', 25, 37, 7, 'Dust Seal NOK DKI-25 (steel case): ID=25 × OD=37 × T=7/10 mm.'],
];

// ── 5. Snap Ring / Circlip (DIN 471 S / DIN 472 H / DIN 6799 E) ──
const SNAP_RING_SPECS: Array<[string, number, number, number, string]> = [
  ['DIN 471 S-10', 10, 14.5, 1.0, 'External Snap Ring poros Ø10 mm (DIN 471). Groove d2=9.6 mm, tebal s=1.0 mm.'],
  ['DIN 471 S-12', 12, 17, 1.0, 'External Snap Ring poros Ø12 mm (DIN 471). Groove d2=11.5 mm, tebal s=1.0 mm.'],
  ['DIN 471 S-15', 15, 20, 1.0, 'External Snap Ring poros Ø15 mm (DIN 471). Groove d2=14.3 mm, tebal s=1.0 mm.'],
  ['DIN 471 S-17', 17, 22.5, 1.0, 'External Snap Ring poros Ø17 mm (DIN 471). Groove d2=16.2 mm, tebal s=1.0 mm.'],
  ['DIN 471 S-20', 20, 26, 1.2, 'External Snap Ring poros Ø20 mm (DIN 471). Groove d2=19.0 mm, tebal s=1.2 mm.'],
  ['DIN 471 S-25', 25, 31.5, 1.2, 'External Snap Ring poros Ø25 mm (DIN 471). Groove d2=23.9 mm, tebal s=1.2 mm.'],
  ['DIN 471 S-30', 30, 37, 1.5, 'External Snap Ring poros Ø30 mm (DIN 471). Groove d2=28.6 mm, tebal s=1.5 mm.'],
  ['DIN 471 S-35', 35, 42.5, 1.5, 'External Snap Ring poros Ø35 mm (DIN 471). Groove d2=33.0 mm, tebal s=1.5 mm.'],
  ['DIN 471 S-40', 40, 48, 1.75, 'External Snap Ring poros Ø40 mm (DIN 471). Groove d2=37.5 mm, tebal s=1.75 mm.'],
  ['DIN 472 H-24', 24, 25.2, 1.2, 'Internal Snap Ring lubang Ø24 mm (DIN 472). Tebal s=1.2 mm.'],
  ['DIN 472 H-26', 26, 27.2, 1.2, 'Internal Snap Ring lubang Ø26 mm (DIN 472). Tebal s=1.2 mm.'],
  ['DIN 472 H-28', 28, 29.4, 1.2, 'Internal Snap Ring lubang Ø28 mm (DIN 472). Tebal s=1.2 mm.'],
  ['DIN 472 H-32', 32, 33.7, 1.2, 'Internal Snap Ring lubang Ø32 mm (DIN 472). Tebal s=1.2 mm.'],
  ['DIN 472 H-35', 35, 37.0, 1.5, 'Internal Snap Ring lubang Ø35 mm (DIN 472). Tebal s=1.5 mm.'],
  ['DIN 472 H-40', 40, 42.5, 1.75, 'Internal Snap Ring lubang Ø40 mm (DIN 472). Tebal s=1.75 mm.'],
  ['DIN 472 H-42', 42, 44.5, 1.75, 'Internal Snap Ring lubang Ø42 mm (DIN 472). Tebal s=1.75 mm.'],
  ['DIN 472 H-47', 47, 49.5, 1.75, 'Internal Snap Ring lubang Ø47 mm (DIN 472). Tebal s=1.75 mm.'],
  ['DIN 472 H-52', 52, 55.0, 2.0, 'Internal Snap Ring lubang Ø52 mm (DIN 472). Tebal s=2.0 mm.'],
  ['DIN 472 H-62', 62, 65.0, 2.0, 'Internal Snap Ring lubang Ø62 mm (DIN 472). Tebal s=2.0 mm.'],
  ['DIN 6799 E-3.2', 3.2, 7.0, 0.6, 'E-Ring DIN 6799 E-3.2 (poros 3.5–5 mm, groove 3.2 mm, OD 7 mm, s=0.6 mm).'],
  ['DIN 6799 E-4', 4.0, 9.0, 0.7, 'E-Ring DIN 6799 E-4 (poros 5–7 mm, groove 4.0 mm, OD 9 mm, s=0.7 mm).'],
  ['DIN 6799 E-5', 5.0, 11.0, 0.7, 'E-Ring DIN 6799 E-5 (poros 6–8 mm, groove 5.0 mm, OD 11 mm, s=0.7 mm).'],
  ['DIN 6799 E-6', 6.0, 12.0, 0.7, 'E-Ring DIN 6799 E-6 (poros 7–9 mm, groove 6.0 mm, OD 12 mm, s=0.7 mm).'],
  ['DIN 6799 E-8', 8.0, 16.0, 1.0, 'E-Ring DIN 6799 E-8 (poros 10–14 mm, groove 8.0 mm, OD 16 mm, s=1.0 mm).'],
  ['DIN 6799 E-10', 10.0, 20.0, 1.2, 'E-Ring DIN 6799 E-10 (poros 12–18 mm, groove 10.0 mm, OD 20 mm, s=1.2 mm).'],
];

// ── 6. Roller Chain (DIN / ANSI) ──
const CHAIN_SPECS: Array<[string, string]> = [
  ['04B (DIN)', 'Pitch 6.0 mm × Inner Width 2.8 mm × Roller Ø4.0 mm.'],
  ['06B (DIN)', 'Pitch 9.525 mm (3/8") × Inner Width 5.72 mm × Roller Ø6.35 mm.'],
  ['08B (DIN)', 'Pitch 12.7 mm (1/2") × Inner Width 7.75 mm × Roller Ø8.51 mm.'],
  ['10B (DIN)', 'Pitch 15.875 mm (5/8") × Inner Width 9.65 mm × Roller Ø10.16 mm.'],
  ['12B (DIN)', 'Pitch 19.05 mm (3/4") × Inner Width 11.68 mm × Roller Ø12.07 mm.'],
  ['RS35 (ANSI)', 'Pitch 9.525 mm (3/8") × Inner Width 4.77 mm × Bushing Ø5.08 mm.'],
  ['RS40 (ANSI)', 'Pitch 12.7 mm (1/2") × Inner Width 7.95 mm × Roller Ø7.95 mm.'],
  ['RS50 (ANSI)', 'Pitch 15.875 mm (5/8") × Inner Width 9.53 mm × Roller Ø10.16 mm.'],
  ['RS60 (ANSI)', 'Pitch 19.05 mm (3/4") × Inner Width 12.70 mm × Roller Ø11.91 mm.'],
  ['RS80 (ANSI)', 'Pitch 25.4 mm (1") × Inner Width 15.88 mm × Roller Ø15.88 mm.'],
  ['420', 'Pitch 12.7 mm (1/2") × Inner Width 6.35 mm × Roller Ø7.77 mm.'],
  ['428', 'Pitch 12.7 mm (1/2") × Inner Width 7.94 mm × Roller Ø8.51 mm.'],
];

// ── 7. Metric Bolts (ISO 4762 Socket Cap / ISO 4017 Hex / ISO 7991 Countersunk) ──
const BOLT_SPECS: Array<[string, number, number, number, string]> = [
  ['M3 (ISO 4762/4017)', 3, 5.5, 10, 'Ulir M3 (pitch 0.5 mm). Kepala L=5.5 mm (kunci L2.5) | Hex=5.5 mm | Countersunk=6 mm.'],
  ['M4 (ISO 4762/4017)', 4, 7, 16, 'Ulir M4 (pitch 0.7 mm). Kepala L=7 mm (kunci L3) | Hex=7 mm | Countersunk=8 mm.'],
  ['M5 (ISO 4762/4017)', 5, 8.5, 20, 'Ulir M5 (pitch 0.8 mm). Kepala L=8.5 mm (kunci L4) | Hex=8 mm | Countersunk=10 mm.'],
  ['M6 (ISO 4762/4017)', 6, 10, 25, 'Ulir M6 (pitch 1.0 mm). Kepala L=10 mm (kunci L5) | Hex=10 mm | Countersunk=12 mm.'],
  ['M8 (ISO 4762/4017)', 8, 13, 30, 'Ulir M8 (pitch 1.25 mm). Kepala L=13 mm (kunci L6) | Hex=13 mm | Countersunk=16 mm.'],
  ['M10 (ISO 4762/4017)', 10, 16, 40, 'Ulir M10 (pitch 1.5 mm). Kepala L=16 mm (kunci L8) | Hex=17 mm | Countersunk=20 mm.'],
  ['M12 (ISO 4762/4017)', 12, 18, 50, 'Ulir M12 (pitch 1.75 mm). Kepala L=18 mm (kunci L10) | Hex=19 mm | Countersunk=24 mm.'],
  ['M16 (ISO 4762/4017)', 16, 24, 60, 'Ulir M16 (pitch 2.0 mm). Kepala L=24 mm (kunci L14) | Hex=24 mm | Countersunk=30 mm.'],
  ['M20 (ISO 4762/4017)', 20, 30, 80, 'Ulir M20 (pitch 2.5 mm). Kepala L=30 mm (kunci L17) | Hex=30 mm.'],
  ['M24 (ISO 4762/4017)', 24, 36, 100, 'Ulir M24 (pitch 3.0 mm). Kepala L=36 mm (kunci L19) | Hex=36 mm.'],
];

// ── 8. Flange & Triclover Ferrule (JIS 10K / PN16 / DIN 32676) ──
const FLANGE_SPECS: Array<[string, string]> = [
  ['JIS 10K DN25 (1")', 'OD flange 125 mm, PCD 90 mm, 4 × Ø19 mm baut, tebal 14 mm.'],
  ['JIS 10K DN40 (1.5")', 'OD flange 140 mm, PCD 105 mm, 4 × Ø19 mm baut, tebal 16 mm.'],
  ['JIS 10K DN50 (2")', 'OD flange 155 mm, PCD 120 mm, 4 × Ø19 mm baut, tebal 16 mm.'],
  ['JIS 10K DN65 (2.5")', 'OD flange 175 mm, PCD 140 mm, 4 × Ø19 mm baut, tebal 18 mm.'],
  ['JIS 10K DN80 (3")', 'OD flange 185 mm, PCD 150 mm, 8 × Ø19 mm baut, tebal 18 mm.'],
  ['JIS 10K DN100 (4")', 'OD flange 210 mm, PCD 175 mm, 8 × Ø19 mm baut, tebal 18 mm.'],
  ['PN16 DN25 (1")', 'OD flange 115 mm, PCD 85 mm, 4 × Ø14 mm baut, tebal 18 mm.'],
  ['PN16 DN50 (2")', 'OD flange 165 mm, PCD 125 mm, 4 × Ø18 mm baut, tebal 20 mm.'],
  ['PN16 DN80 (3")', 'OD flange 200 mm, PCD 160 mm, 8 × Ø18 mm baut, tebal 20 mm.'],
  ['PN16 DN100 (4")', 'OD flange 220 mm, PCD 180 mm, 8 × Ø18 mm baut, tebal 20 mm.'],
  ['Triclover DN15 (1/2")', 'Ferrule OD 34 mm (DIN/ISO mini), pipa Ø19/12.7 mm.'],
  ['Triclover DN25 (1")', 'Ferrule OD 50.5 mm (umum 1" & 1.5"), pipa Ø25.4 mm.'],
  ['Triclover DN40 (1.5")', 'Ferrule OD 50.5 mm (sama dgn 1"), pipa Ø38.1 mm.'],
  ['Triclover DN50 (2")', 'Ferrule OD 64 mm, pipa Ø50.8 mm.'],
  ['Triclover DN65 (2.5")', 'Ferrule OD 77.5 mm, pipa Ø63.5 mm.'],
  ['Triclover DN80 (3")', 'Ferrule OD 91 mm, pipa Ø76.1 mm.'],
  ['Triclover DN100 (4")', 'Ferrule OD 119 mm, pipa Ø101.6 mm.'],
];

// ── 9. Pneumatic Cylinders & Push-In Fittings (Festo, SMC, CKD) ──
const PNEU_SPECS: Array<[string, string, string]> = [
  ['DSNU-16-50', 'pneumatic_cylinder', 'Silinder bulat ISO 6432: Bore 16 mm, Stroke 50 mm, port M5, drat rod M6.'],
  ['DSNU-20-100', 'pneumatic_cylinder', 'Silinder bulat ISO 6432: Bore 20 mm, Stroke 100 mm, port G1/8, drat rod M8.'],
  ['DSNU-25-100', 'pneumatic_cylinder', 'Silinder bulat ISO 6432: Bore 25 mm, Stroke 100 mm, port G1/8, drat rod M10×1.25.'],
  ['DNC-32-100', 'pneumatic_cylinder', 'Silinder profil ISO 15552: Bore 32 mm, Stroke 100 mm, port G1/8, drat rod M10×1.25.'],
  ['DNC-40-200', 'pneumatic_cylinder', 'Silinder profil ISO 15552: Bore 40 mm, Stroke 200 mm, port G1/4, drat rod M12×1.25.'],
  ['DSBC-50-100', 'pneumatic_cylinder', 'Silinder profil ISO 15552: Bore 50 mm, Stroke 100 mm, port G1/4, drat rod M16×1.5.'],
  ['ADVU-32-50', 'pneumatic_cylinder', 'Compact cylinder ADVU: Bore 32 mm, Stroke 50 mm, port G1/8.'],
  ['ADN-20-25', 'pneumatic_cylinder', 'Compact cylinder ISO 21287 ADN: Bore 20 mm, Stroke 25 mm, port M5.'],
  ['DFM-20-50', 'pneumatic_cylinder', 'Guided drive cylinder DFM: Bore 20 mm, Stroke 50 mm, twin guide rod.'],
  // SMC Cylinders
  ['SMC CDJ2B-16-50', 'pneumatic_cylinder', 'Silinder mini stainless SMC CJ2B: Bore 16 mm, Stroke 50 mm, port M5.'],
  ['SMC CDJ2B-16-100', 'pneumatic_cylinder', 'Silinder mini stainless SMC CJ2B: Bore 16 mm, Stroke 100 mm, port M5.'],
  ['SMC CQ2B-20-25', 'pneumatic_cylinder', 'Compact cylinder SMC CQ2B: Bore 20 mm, Stroke 25 mm, port M5.'],
  ['SMC CQ2B-32-50', 'pneumatic_cylinder', 'Compact cylinder SMC CQ2B: Bore 32 mm, Stroke 50 mm, port Rc1/8.'],
  ['SMC CQ2B-40-50', 'pneumatic_cylinder', 'Compact cylinder SMC CQ2B: Bore 40 mm, Stroke 50 mm, port Rc1/8.'],
  ['SMC MBB-32-100', 'pneumatic_cylinder', 'Tie-rod cylinder SMC MB: Bore 32 mm, Stroke 100 mm, port Rc1/8.'],
  ['SMC MBB-40-100', 'pneumatic_cylinder', 'Tie-rod cylinder SMC MB: Bore 40 mm, Stroke 100 mm, port Rc1/4.'],
  ['SMC MGPM-20-50', 'pneumatic_cylinder', 'Guided compact cylinder SMC MGPM: Bore 20 mm, Stroke 50 mm, slide bearing.'],
  ['SMC MGPM-25-50', 'pneumatic_cylinder', 'Guided compact cylinder SMC MGPM: Bore 25 mm, Stroke 50 mm, slide bearing.'],
  // CKD Cylinders
  ['CKD CMK2-20-50', 'pneumatic_cylinder', 'Silinder bulat CKD CMK2-CA/CB: Bore 20 mm, Stroke 50 mm, port Rc1/8.'],
  ['CKD CMK2-25-100', 'pneumatic_cylinder', 'Silinder bulat CKD CMK2-CA/CB: Bore 25 mm, Stroke 100 mm, port Rc1/8.'],
  ['CKD CMK2-32-100', 'pneumatic_cylinder', 'Silinder bulat CKD CMK2-CA/CB: Bore 32 mm, Stroke 100 mm, port Rc1/8.'],
  ['CKD SSD-32-50', 'pneumatic_cylinder', 'Compact cylinder CKD Super Compact SSD: Bore 32 mm, Stroke 50 mm, port Rc1/8.'],
  ['CKD SSD-40-50', 'pneumatic_cylinder', 'Compact cylinder CKD Super Compact SSD: Bore 40 mm, Stroke 50 mm, port Rc1/8.'],
  // Festo QS Fittings
  ['QS-G1/8-6', 'pneumatic_fitting', 'Straight push-in drat G1/8 × tubing Ø6 mm.'],
  ['QS-G1/4-8', 'pneumatic_fitting', 'Straight push-in drat G1/4 × tubing Ø8 mm.'],
  ['QSL-G1/8-6', 'pneumatic_fitting', 'Elbow L push-in drat G1/8 × tubing Ø6 mm.'],
  ['QSL-G1/4-8', 'pneumatic_fitting', 'Elbow L push-in drat G1/4 × tubing Ø8 mm.'],
  ['QSL-G1/4-10', 'pneumatic_fitting', 'Elbow L push-in drat G1/4 × tubing Ø10 mm.'],
  ['QSY-6', 'pneumatic_fitting', 'Y-branch push-in union tubing Ø6 mm.'],
  ['QST-8', 'pneumatic_fitting', 'T-branch push-in union tubing Ø8 mm.'],
  // SMC KQ2 One-Touch Fittings
  ['SMC KQ2H06-01AS', 'pneumatic_fitting', 'SMC Straight push-in drat R1/8 × tubing Ø6 mm (KQ2H).'],
  ['SMC KQ2H08-02AS', 'pneumatic_fitting', 'SMC Straight push-in drat R1/4 × tubing Ø8 mm (KQ2H).'],
  ['SMC KQ2L06-01AS', 'pneumatic_fitting', 'SMC Elbow L push-in drat R1/8 × tubing Ø6 mm (KQ2L).'],
  ['SMC KQ2L08-02AS', 'pneumatic_fitting', 'SMC Elbow L push-in drat R1/4 × tubing Ø8 mm (KQ2L).'],
  ['SMC KQ2L10-02AS', 'pneumatic_fitting', 'SMC Elbow L push-in drat R1/4 × tubing Ø10 mm (KQ2L).'],
  ['SMC KQ2T06-00A', 'pneumatic_fitting', 'SMC Tee union tubing Ø6 mm (KQ2T).'],
  ['SMC KQ2T08-00A', 'pneumatic_fitting', 'SMC Tee union tubing Ø8 mm (KQ2T).'],
  ['SMC KQ2U06-00A', 'pneumatic_fitting', 'SMC Y-branch union tubing Ø6 mm (KQ2U).'],
];

// ── 10. Bushing DU / MB ──
const BUSHING_SPECS: Array<[string, number, number, number]> = [
  ['MB0606 / DU0606', 6, 8, 6],
  ['MB0810 / DU0810', 8, 10, 10],
  ['MB1010 / DU1010', 10, 12, 10],
  ['MB1015 / DU1015', 10, 12, 15],
  ['MB1212 / DU1212', 12, 14, 12],
  ['MB1220 / DU1220', 12, 14, 20],
  ['MB1415 / DU1415', 14, 16, 15],
  ['MB1515 / DU1515', 15, 17, 15],
  ['MB1620 / DU1620', 16, 18, 20],
  ['MB1820 / DU1820', 18, 20, 20],
  ['MB2020 / DU2020', 20, 23, 20],
  ['MB2025 / DU2025', 20, 23, 25],
  ['MB2525 / DU2525', 25, 28, 25],
  ['MB2530 / DU2530', 25, 28, 30],
];

// ── 11. Standard Cables & Ampacity ──
const CABLE_SPECS: Array<[string, number, number, number, string]> = [
  ['NYA 1.5 mm²', 1.5, 3.0, 1, 'Kabel tunggal kaku PVC. KHA bebas ≈ 18A, dalam pipa ≈ 15A.'],
  ['NYA 2.5 mm²', 2.5, 3.6, 1, 'Kabel tunggal kaku PVC. KHA bebas ≈ 24A, dalam pipa ≈ 19A.'],
  ['NYAF 1.5 mm²', 1.5, 3.2, 1, 'Kabel panel serabut fleksibel PVC. KHA ≈ 15–18A.'],
  ['NYAF 2.5 mm²', 2.5, 3.8, 1, 'Kabel panel serabut fleksibel PVC. KHA ≈ 20–24A.'],
  ['NYM 3×1.5 mm²', 1.5, 9.5, 3, 'Kabel instalasi 3 core kaku. KHA ≈ 15A, tegangan 300/500V.'],
  ['NYM 3×2.5 mm²', 2.5, 11.0, 3, 'Kabel instalasi 3 core kaku. KHA ≈ 19–21A, tegangan 300/500V.'],
  ['NYY 4×2.5 mm²', 2.5, 12.5, 4, 'Kabel power outdoor/tanam 4 core 0.6/1kV. KHA ≈ 25A.'],
  ['NYY 4×4 mm²', 4, 14.0, 4, 'Kabel power outdoor/tanam 4 core 0.6/1kV. KHA ≈ 34A.'],
  ['NYY 4×6 mm²', 6, 15.5, 4, 'Kabel power outdoor/tanam 4 core 0.6/1kV. KHA ≈ 43A.'],
];

// ── 12. Batteries & Button Cells ──
const BATTERY_SPECS: Array<[string, number, string, string]> = [
  ['CR2025', 3, '165mAh', 'Lithium 3V koin Ø20 × 2.5 mm (≈165 mAh). Pengganti darurat tipis CR2032.'],
  ['CR2032', 3, '225mAh', 'Lithium 3V koin Ø20 × 3.2 mm (≈225 mAh). Umum di PLC/BIOS/timbangan.'],
  ['CR2430', 3, '290mAh', 'Lithium 3V koin Ø24.5 × 3.0 mm (≈290 mAh).'],
  ['CR2450', 3, '600mAh', 'Lithium 3V koin Ø24.5 × 5.0 mm (≈600 mAh).'],
  ['CR2477', 3, '1000mAh', 'Lithium 3V koin Ø24.5 × 7.7 mm (≈1000 mAh).'],
  ['ER6C (AA)', 3.6, '2000mAh', 'Lithium Thionyl 3.6V AA (14×50 mm, ≈2000 mAh) untuk PLC Mitsubishi/Omron/Fanuc.'],
  ['ER14250 (1/2AA)', 3.6, '1200mAh', 'Lithium Thionyl 3.6V 1/2AA (14×25 mm, ≈1200 mAh) memori PLC/CNC.'],
  ['LR44 / AG13', 1.5, '150mAh', 'Alkaline 1.5V koin Ø11.6 × 5.4 mm (≈150 mAh).'],
  ['SR626SW / 377', 1.55, '28mAh', 'Silver Oxide 1.55V koin Ø6.8 × 2.6 mm (jam/indikator).'],
];

// ── 13. Standard Pneumatic PU / PTFE Tubing ──
const HOSE_TUBING_SPECS: Array<[string, number, number, string, string[], string]> = [
  ['PUN-4x0.75 / TU0425', 4, 2.5, 'PU', ['PUN-4', 'TU0425'], 'Selang PU pneumatik OD=4 mm × ID=2.5 mm.'],
  ['PUN-6x1 / TU0640', 6, 4, 'PU', ['PUN-6', 'TU0640'], 'Selang PU pneumatik OD=6 mm × ID=4 mm.'],
  ['PUN-8x1.25 / TU0855', 8, 5.5, 'PU', ['PUN-8', 'TU0855'], 'Selang PU pneumatik OD=8 mm × ID=5.5 mm (sering tertulis 8x5 atau 8x5.5).'],
  ['PUN-10x1.5 / TU1065', 10, 6.5, 'PU', ['PUN-10', 'TU1065'], 'Selang PU pneumatik OD=10 mm × ID=6.5 mm.'],
  ['PUN-12x1.75 / TU1280', 12, 8, 'PU', ['PUN-12', 'TU1280'], 'Selang PU pneumatik OD=12 mm × ID=8 mm.'],
  ['PUN-16x2.5 / TU1611', 16, 11, 'PU', ['PUN-16', 'TU1611'], 'Selang PU pneumatik OD=16 mm × ID=11 mm.'],
  ['PTFE 6x4', 6, 4, 'PTFE', ['PTFE 6x4'], 'Selang PTFE tahan panas/kimia OD=6 mm × ID=4 mm.'],
  ['PTFE 8x6', 8, 6, 'PTFE', ['PTFE 8x6'], 'Selang PTFE tahan panas/kimia OD=8 mm × ID=6 mm.'],
];

// ── 14. Electrical: Inverter / VFD ──
const INVERTER_SPECS: Array<[string, number, string, string, string[], string]> = [
  ['ATV12H075M2', 0.75, '1P 220V', 'Schneider', ['ATV12H075M2', 'ATV12'], 'Inverter Schneider Altivar 12 0.75 kW (1 HP) input 1P 220V.'],
  ['ATV310H075N4E', 0.75, '3P 380V', 'Schneider', ['ATV310H075N4E', 'ATV310H075N4'], 'Inverter Schneider Easy Altivar 310 0.75 kW input 3P 380V.'],
  ['ATV310HU15N4E', 1.5, '3P 380V', 'Schneider', ['ATV310HU15N4E', 'ATV310HU15N4'], 'Inverter Schneider Easy Altivar 310 1.5 kW (2 HP) input 3P 380V.'],
  ['ATV310HU22N4E', 2.2, '3P 380V', 'Schneider', ['ATV310HU22N4E', 'ATV310HU22N4'], 'Inverter Schneider Easy Altivar 310 2.2 kW (3 HP) input 3P 380V.'],
  ['ATV310HU40N4E', 4, '3P 380V', 'Schneider', ['ATV310HU40N4E', 'ATV310HU40N4'], 'Inverter Schneider Easy Altivar 310 4.0 kW (5 HP) input 3P 380V.'],
  ['ATV310HU55N4E', 5.5, '3P 380V', 'Schneider', ['ATV310HU55N4E', 'ATV310HU55N4'], 'Inverter Schneider Easy Altivar 310 5.5 kW (7.5 HP) input 3P 380V.'],
  ['ATV310HU75N4E', 7.5, '3P 380V', 'Schneider', ['ATV310HU75N4E', 'ATV310HU75N4'], 'Inverter Schneider Easy Altivar 310 7.5 kW (10 HP) input 3P 380V.'],
  ['ATV310HD11N4E', 11, '3P 380V', 'Schneider', ['ATV310HD11N4E', 'ATV310HD11N4'], 'Inverter Schneider Easy Altivar 310 11 kW (15 HP) input 3P 380V.'],
  ['VFD007M21A', 0.75, '1P 220V', 'Delta', ['VFD007M21A', 'VFD-M 0.75'], 'Inverter Delta VFD-M 0.75 kW input 1P 220V.'],
  ['VFD015M21A', 1.5, '1P 220V', 'Delta', ['VFD015M21A'], 'Inverter Delta VFD-M 1.5 kW input 1P 220V.'],
  ['VFD015M43B', 1.5, '3P 380V', 'Delta', ['VFD015M43B', 'VFD015M43A'], 'Inverter Delta VFD-M 1.5 kW input 3P 380V.'],
  ['VFD022M43B', 2.2, '3P 380V', 'Delta', ['VFD022M43B', 'VFD022M43A'], 'Inverter Delta VFD-M 2.2 kW input 3P 380V.'],
  ['VFD037M43A', 3.7, '3P 380V', 'Delta', ['VFD037M43A'], 'Inverter Delta VFD-M 3.7 kW input 3P 380V.'],
  ['VFD055M43A', 5.5, '3P 380V', 'Delta', ['VFD055M43A'], 'Inverter Delta VFD-M 5.5 kW input 3P 380V.'],
  ['FR-D720S-042SC', 0.75, '1P 220V', 'Mitsubishi', ['FR-D720S-042SC', 'FR-D720S'], 'Inverter Mitsubishi FR-D700 0.75 kW input 1P 220V.'],
  ['FR-D740-036SC', 1.5, '3P 380V', 'Mitsubishi', ['FR-D740-036SC', 'FR-D740-1.5'], 'Inverter Mitsubishi FR-D740 1.5 kW input 3P 380V.'],
  ['FR-D740-050SC', 2.2, '3P 380V', 'Mitsubishi', ['FR-D740-050SC', 'FR-D740-2.2'], 'Inverter Mitsubishi FR-D740 2.2 kW input 3P 380V.'],
  ['FR-D740-080SC', 3.7, '3P 380V', 'Mitsubishi', ['FR-D740-080SC'], 'Inverter Mitsubishi FR-D740 3.7 kW input 3P 380V.'],
  ['FR-D740-120SC', 5.5, '3P 380V', 'Mitsubishi', ['FR-D740-120SC'], 'Inverter Mitsubishi FR-D740 5.5 kW input 3P 380V.'],
  ['3G3MX2-AB007', 0.75, '1P 220V', 'Omron', ['3G3MX2-AB007'], 'Inverter Omron 3G3MX2 0.75 kW input 1P 220V.'],
  ['3G3MX2-A4015', 1.5, '3P 380V', 'Omron', ['3G3MX2-A4015'], 'Inverter Omron 3G3MX2 1.5 kW input 3P 380V.'],
  ['3G3MX2-A4022', 2.2, '3P 380V', 'Omron', ['3G3MX2-A4022'], 'Inverter Omron 3G3MX2 2.2 kW input 3P 380V.'],
  // Siemens SINAMICS V20 & G120C
  ['6SL3210-5BB17-5UV1', 0.75, '1P 220V', 'Siemens', ['6SL3210-5BB17-5UV1', 'V20 0.75kW'], 'Inverter Siemens SINAMICS V20 0.75 kW input 1P 220V.'],
  ['6SL3210-5BB21-5UV1', 1.5, '1P 220V', 'Siemens', ['6SL3210-5BB21-5UV1', 'V20 1.5kW'], 'Inverter Siemens SINAMICS V20 1.5 kW input 1P 220V.'],
  ['6SL3210-5BE22-2UV0', 2.2, '3P 380V', 'Siemens', ['6SL3210-5BE22-2UV0', 'V20 2.2kW'], 'Inverter Siemens SINAMICS V20 2.2 kW input 3P 380V.'],
  ['6SL3210-5BE24-0UV0', 4, '3P 380V', 'Siemens', ['6SL3210-5BE24-0UV0', 'V20 4kW'], 'Inverter Siemens SINAMICS V20 4.0 kW input 3P 380V.'],
  ['6SL3210-5BE25-5UV0', 5.5, '3P 380V', 'Siemens', ['6SL3210-5BE25-5UV0', 'V20 5.5kW'], 'Inverter Siemens SINAMICS V20 5.5 kW input 3P 380V.'],
  ['G120C 2.2kW (6SL3210-1KE15)', 2.2, '3P 380V', 'Siemens', ['6SL3210-1KE15', 'G120C 2.2kW'], 'Inverter Siemens SINAMICS G120C 2.2 kW input 3P 380V.'],
  ['G120C 5.5kW (6SL3210-1KE21)', 5.5, '3P 380V', 'Siemens', ['6SL3210-1KE21', 'G120C 5.5kW'], 'Inverter Siemens SINAMICS G120C 5.5 kW input 3P 380V.'],
  // LS Electric Starvert iG5A / S100
  ['SV008iG5A-2', 0.75, '1P 220V', 'LS', ['SV008iG5A-2', 'SV008iG5A'], 'Inverter LS Starvert iG5A 0.75 kW input 1P 220V.'],
  ['SV015iG5A-4', 1.5, '3P 380V', 'LS', ['SV015iG5A-4', 'SV015iG5A'], 'Inverter LS Starvert iG5A 1.5 kW input 3P 380V.'],
  ['SV022iG5A-4', 2.2, '3P 380V', 'LS', ['SV022iG5A-4', 'SV022iG5A'], 'Inverter LS Starvert iG5A 2.2 kW input 3P 380V.'],
  ['SV037iG5A-4', 3.7, '3P 380V', 'LS', ['SV037iG5A-4', 'SV037iG5A'], 'Inverter LS Starvert iG5A 3.7 kW input 3P 380V.'],
  ['SV055iG5A-4', 5.5, '3P 380V', 'LS', ['SV055iG5A-4', 'SV055iG5A'], 'Inverter LS Starvert iG5A 5.5 kW input 3P 380V.'],
];

// ── 15. Electrical: MCB (Miniature Circuit Breaker) ──
const MCB_SPECS: Array<[string, number, string, string, string[], string]> = [
  ['iC60N C2 1P', 2, '1P', 'Schneider', ['iC60N C2 1P', 'C2 1P', 'A9F74102'], 'MCB Schneider Acti9 iC60N 1 Pole 2A kurva C (6kA).'],
  ['iC60N C4 1P', 4, '1P', 'Schneider', ['iC60N C4 1P', 'C4 1P', 'A9F74104'], 'MCB Schneider Acti9 iC60N 1 Pole 4A kurva C (6kA).'],
  ['iC60N C6 1P', 6, '1P', 'Schneider', ['iC60N C6 1P', 'C6 1P', 'C6N 1P', 'A9F74106'], 'MCB Schneider Acti9 iC60N 1 Pole 6A kurva C (6kA).'],
  ['iC60N C10 1P', 10, '1P', 'Schneider', ['iC60N C10 1P', 'C10 1P', 'C10N 1P', 'A9F74110'], 'MCB Schneider Acti9 iC60N 1 Pole 10A kurva C (6kA).'],
  ['iC60N C16 1P', 16, '1P', 'Schneider', ['iC60N C16 1P', 'C16 1P', 'C16N 1P', 'A9F74116'], 'MCB Schneider Acti9 iC60N 1 Pole 16A kurva C (6kA).'],
  ['iC60N C20 1P', 20, '1P', 'Schneider', ['iC60N C20 1P', 'C20 1P', 'C20N 1P', 'A9F74120'], 'MCB Schneider Acti9 iC60N 1 Pole 20A kurva C (6kA).'],
  ['iC60N C25 1P', 25, '1P', 'Schneider', ['iC60N C25 1P', 'C25 1P', 'C25N 1P', 'A9F74125'], 'MCB Schneider Acti9 iC60N 1 Pole 25A kurva C (6kA).'],
  ['iC60N C32 1P', 32, '1P', 'Schneider', ['iC60N C32 1P', 'C32 1P', 'C32N 1P', 'A9F74132'], 'MCB Schneider Acti9 iC60N 1 Pole 32A kurva C (6kA).'],
  ['iC60N C6 3P', 6, '3P', 'Schneider', ['iC60N C6 3P', 'C6N 3P', 'C6 3P', 'A9F74306'], 'MCB Schneider Acti9 iC60N 3 Pole 6A kurva C (6kA).'],
  ['iC60N C10 3P', 10, '3P', 'Schneider', ['iC60N C10 3P', 'C10N 3P', 'C10 3P', 'A9F74310'], 'MCB Schneider Acti9 iC60N 3 Pole 10A kurva C (6kA).'],
  ['iC60N C16 3P', 16, '3P', 'Schneider', ['iC60N C16 3P', 'C16N 3P', 'C16 3P', 'A9F74316'], 'MCB Schneider Acti9 iC60N 3 Pole 16A kurva C (6kA).'],
  ['iC60N C20 3P', 20, '3P', 'Schneider', ['iC60N C20 3P', 'C20N 3P', 'C20 3P', 'A9F74320'], 'MCB Schneider Acti9 iC60N 3 Pole 20A kurva C (6kA).'],
  ['iC60N C25 3P', 25, '3P', 'Schneider', ['iC60N C25 3P', 'C25N 3P', 'C25 3P', 'A9F74325'], 'MCB Schneider Acti9 iC60N 3 Pole 25A kurva C (6kA).'],
  ['iC60N C32 3P', 32, '3P', 'Schneider', ['iC60N C32 3P', 'C32N 3P', 'C32 3P', 'A9F74332'], 'MCB Schneider Acti9 iC60N 3 Pole 32A kurva C (6kA).'],
  ['iC60N C40 3P', 40, '3P', 'Schneider', ['iC60N C40 3P', 'C40N 3P', 'C40 3P', 'A9F74340'], 'MCB Schneider Acti9 iC60N 3 Pole 40A kurva C (6kA).'],
  ['iC60N C50 3P', 50, '3P', 'Schneider', ['iC60N C50 3P', 'C50N 3P', 'C50 3P', 'A9F74350'], 'MCB Schneider Acti9 iC60N 3 Pole 50A kurva C (6kA).'],
  ['iC60N C63 3P', 63, '3P', 'Schneider', ['iC60N C63 3P', 'C63N 3P', 'C63 3P', 'A9F74363'], 'MCB Schneider Acti9 iC60N 3 Pole 63A kurva C (6kA).'],
  ['SH201-C10', 10, '1P', 'ABB', ['SH201-C10', 'SH201 C10'], 'MCB ABB SH201 1 Pole 10A kurva C.'],
  ['SH201-C16', 16, '1P', 'ABB', ['SH201-C16', 'SH201 C16'], 'MCB ABB SH201 1 Pole 16A kurva C.'],
  ['SH203-C16', 16, '3P', 'ABB', ['SH203-C16', 'SH203 C16'], 'MCB ABB SH203 3 Pole 16A kurva C.'],
  ['SH203-C32', 32, '3P', 'ABB', ['SH203-C32', 'SH203 C32'], 'MCB ABB SH203 3 Pole 32A kurva C.'],
  // Siemens 5SY4 / 5SL6
  ['5SL6106-7', 6, '1P', 'Siemens', ['5SL6106-7', '5SL6 C6 1P'], 'MCB Siemens 5SL6 1 Pole 6A kurva C (6kA).'],
  ['5SL6110-7', 10, '1P', 'Siemens', ['5SL6110-7', '5SL6 C10 1P'], 'MCB Siemens 5SL6 1 Pole 10A kurva C (6kA).'],
  ['5SL6116-7', 16, '1P', 'Siemens', ['5SL6116-7', '5SL6 C16 1P'], 'MCB Siemens 5SL6 1 Pole 16A kurva C (6kA).'],
  ['5SL6316-7', 16, '3P', 'Siemens', ['5SL6316-7', '5SL6 C16 3P'], 'MCB Siemens 5SL6 3 Pole 16A kurva C (6kA).'],
  ['5SL6332-7', 32, '3P', 'Siemens', ['5SL6332-7', '5SL6 C32 3P'], 'MCB Siemens 5SL6 3 Pole 32A kurva C (6kA).'],
  // LS Electric BKN
  ['BKN 1P C6', 6, '1P', 'LS', ['BKN C6 1P', 'BKN 1P C6'], 'MCB LS Electric BKN 1 Pole 6A kurva C (6kA).'],
  ['BKN 1P C10', 10, '1P', 'LS', ['BKN C10 1P', 'BKN 1P C10'], 'MCB LS Electric BKN 1 Pole 10A kurva C (6kA).'],
  ['BKN 1P C16', 16, '1P', 'LS', ['BKN C16 1P', 'BKN 1P C16'], 'MCB LS Electric BKN 1 Pole 16A kurva C (6kA).'],
  ['BKN 3P C16', 16, '3P', 'LS', ['BKN C16 3P', 'BKN 3P C16'], 'MCB LS Electric BKN 3 Pole 16A kurva C (6kA).'],
  ['BKN 3P C20', 20, '3P', 'LS', ['BKN C20 3P', 'BKN 3P C20'], 'MCB LS Electric BKN 3 Pole 20A kurva C (6kA).'],
  ['BKN 3P C32', 32, '3P', 'LS', ['BKN C32 3P', 'BKN 3P C32'], 'MCB LS Electric BKN 3 Pole 32A kurva C (6kA).'],
  // Chint NXB-63
  ['NXB-63 1P C6', 6, '1P', 'Chint', ['NXB-63 C6 1P', 'NXB-63 1P C6'], 'MCB Chint NXB-63 1 Pole 6A kurva C (6kA).'],
  ['NXB-63 1P C10', 10, '1P', 'Chint', ['NXB-63 C10 1P', 'NXB-63 1P C10'], 'MCB Chint NXB-63 1 Pole 10A kurva C (6kA).'],
  ['NXB-63 1P C16', 16, '1P', 'Chint', ['NXB-63 C16 1P', 'NXB-63 1P C16'], 'MCB Chint NXB-63 1 Pole 16A kurva C (6kA).'],
  ['NXB-63 3P C16', 16, '3P', 'Chint', ['NXB-63 3P C16', 'NXB-63 C16 3P'], 'MCB Chint NXB-63 3 Pole 16A kurva C (6kA).'],
  ['NXB-63 3P C25', 25, '3P', 'Chint', ['NXB-63 3P C25', 'NXB-63 C25 3P'], 'MCB Chint NXB-63 3 Pole 25A kurva C (6kA).'],
  ['NXB-63 3P C32', 32, '3P', 'Chint', ['NXB-63 3P C32', 'NXB-63 C32 3P'], 'MCB Chint NXB-63 3 Pole 32A kurva C (6kA).'],
  ['NXB-63 3P C40', 40, '3P', 'Chint', ['NXB-63 3P C40', 'NXB-63 C40 3P'], 'MCB Chint NXB-63 3 Pole 40A kurva C (6kA).'],
];

// ── 16. Electrical: Proximity & Photoelectric Sensors ──
const SENSOR_SPECS: Array<[string, string, string, string, number, string[], string]> = [
  ['Omron E2E-X2ME1', 'NPN', '12-24VDC', 'NO', 2, ['E2E-X2ME1'], 'Inductive proximity M8/M12 Omron E2E-X2ME1: NPN NO jarak 2 mm (shielded).'],
  ['Omron E2E-X2MF1', 'NPN', '12-24VDC', 'NC', 2, ['E2E-X2MF1'], 'Inductive proximity Omron E2E-X2MF1: NPN NC jarak 2 mm.'],
  ['Omron E2E-X2E1', 'NPN', '12-24VDC', 'NO', 2, ['E2E-X2E1'], 'Inductive proximity M12 Omron E2E-X2E1: NPN NO jarak 2 mm.'],
  ['Omron E2E-X5ME1', 'NPN', '12-24VDC', 'NO', 5, ['E2E-X5ME1'], 'Inductive proximity M12/M18 Omron E2E-X5ME1: NPN NO jarak 5 mm.'],
  ['Omron E2E-X5MF1', 'NPN', '12-24VDC', 'NC', 5, ['E2E-X5MF1'], 'Inductive proximity Omron E2E-X5MF1: NPN NC jarak 5 mm.'],
  ['Omron E2E-X5MB1', 'PNP', '12-24VDC', 'NO', 5, ['E2E-X5MB1'], 'Inductive proximity M12/M18 Omron E2E-X5MB1: PNP NO jarak 5 mm.'],
  ['Omron E2E-X5MC1', 'PNP', '12-24VDC', 'NC', 5, ['E2E-X5MC1'], 'Inductive proximity Omron E2E-X5MC1: PNP NC jarak 5 mm.'],
  ['Omron E2E-X10ME1', 'NPN', '12-24VDC', 'NO', 10, ['E2E-X10ME1'], 'Inductive proximity M18 Omron E2E-X10ME1: NPN NO jarak 10 mm.'],
  ['Omron E2E-X10MB1', 'PNP', '12-24VDC', 'NO', 10, ['E2E-X10MB1'], 'Inductive proximity M18 Omron E2E-X10MB1: PNP NO jarak 10 mm.'],
  ['Omron E2E-X18ME1', 'NPN', '12-24VDC', 'NO', 18, ['E2E-X18ME1'], 'Inductive proximity M30 Omron E2E-X18ME1: NPN NO jarak 18 mm.'],
  ['Autonics PR12-4DN', 'NPN', '12-24VDC', 'NO', 4, ['PR12-4DN'], 'Inductive proximity M12 Autonics PR12-4DN: NPN NO jarak 4 mm.'],
  ['Autonics PR12-4DP', 'PNP', '12-24VDC', 'NO', 4, ['PR12-4DP'], 'Inductive proximity M12 Autonics PR12-4DP: PNP NO jarak 4 mm.'],
  ['Autonics PR18-8DN', 'NPN', '12-24VDC', 'NO', 8, ['PR18-8DN'], 'Inductive proximity M18 Autonics PR18-8DN: NPN NO jarak 8 mm.'],
  ['Autonics PR18-8DP', 'PNP', '12-24VDC', 'NO', 8, ['PR18-8DP'], 'Inductive proximity M18 Autonics PR18-8DP: PNP NO jarak 8 mm.'],
  ['Autonics PR18-8AO', 'Relay', '220VAC', 'NO', 8, ['PR18-8AO'], 'Inductive proximity AC 2-wire Autonics PR18-8AO: 100-240VAC NO jarak 8 mm.'],
  ['Omron E3Z-D61', 'NPN', '12-24VDC', 'NO/NC', 100, ['E3Z-D61', 'E3Z-D62'], 'Photoelectric diffuse Omron E3Z-D61: NPN selektif NO/NC jarak 100 mm.'],
  ['Omron E3Z-D81', 'PNP', '12-24VDC', 'NO/NC', 100, ['E3Z-D81', 'E3Z-D82'], 'Photoelectric diffuse Omron E3Z-D81: PNP selektif NO/NC jarak 100 mm.'],
];

// ── 17. Electrical: Contactor / Relay / Timer / OLR ──
const CONTACTOR_RELAY_SPECS: Array<[string, string, string, number, string, string[], string]> = [
  ['Schneider LC1D09BD', 'Contactor', '24VDC', 9, 'Schneider', ['LC1D09BD', 'LC1D09'], 'Magnetic Contactor TeSys D 9A (AC-3) koil 24VDC.'],
  ['Schneider LC1D09M7', 'Contactor', '220VAC', 9, 'Schneider', ['LC1D09M7', 'LC1D09'], 'Magnetic Contactor TeSys D 9A (AC-3) koil 220VAC.'],
  ['Schneider LC1D12M7', 'Contactor', '220VAC', 12, 'Schneider', ['LC1D12M7', 'LC1D12'], 'Magnetic Contactor TeSys D 12A (AC-3) koil 220VAC.'],
  ['Schneider LC1D18BD', 'Contactor', '24VDC', 18, 'Schneider', ['LC1D18BD', 'LC1D18'], 'Magnetic Contactor TeSys D 18A (AC-3) koil 24VDC.'],
  ['Schneider LC1D18M7', 'Contactor', '220VAC', 18, 'Schneider', ['LC1D18M7', 'LC1D18'], 'Magnetic Contactor TeSys D 18A (AC-3) koil 220VAC.'],
  ['Schneider LC1D18Q7', 'Contactor', '380VAC', 18, 'Schneider', ['LC1D18Q7', 'LC1D18'], 'Magnetic Contactor TeSys D 18A (AC-3) koil 380VAC.'],
  ['Schneider LC1D25M7', 'Contactor', '220VAC', 25, 'Schneider', ['LC1D25M7', 'LC1D25'], 'Magnetic Contactor TeSys D 25A (AC-3) koil 220VAC.'],
  ['Schneider LC1D32M7', 'Contactor', '220VAC', 32, 'Schneider', ['LC1D32M7', 'LC1D32'], 'Magnetic Contactor TeSys D 32A (AC-3) koil 220VAC.'],
  ['Schneider LC1D40AM7', 'Contactor', '220VAC', 40, 'Schneider', ['LC1D40AM7', 'LC1D40M7', 'LC1D40'], 'Magnetic Contactor TeSys D 40A (AC-3) koil 220VAC.'],
  ['Schneider LC1D50AM7', 'Contactor', '220VAC', 50, 'Schneider', ['LC1D50AM7', 'LC1D50M7', 'LC1D50'], 'Magnetic Contactor TeSys D 50A (AC-3) koil 220VAC.'],
  ['Schneider LC1D65AM7', 'Contactor', '220VAC', 65, 'Schneider', ['LC1D65AM7', 'LC1D65M7', 'LC1D65'], 'Magnetic Contactor TeSys D 65A (AC-3) koil 220VAC.'],
  ['Omron MY2N-GS 24VDC', 'Relay', '24VDC', 5, 'Omron', ['MY2N-GS', 'MY2N-J', 'MY2N'], 'Mini power relay 8 pin DPDT 5A koil 24VDC.'],
  ['Omron MY2N-GS 220VAC', 'Relay', '220VAC', 5, 'Omron', ['MY2N-GS', 'MY2N-J', 'MY2N'], 'Mini power relay 8 pin DPDT 5A koil 220VAC.'],
  ['Omron MY4N-GS 24VDC', 'Relay', '24VDC', 3, 'Omron', ['MY4N-GS', 'MY4N-J', 'MY4N'], 'Mini power relay 14 pin 4PDT 3A koil 24VDC.'],
  ['Omron MY4N-GS 220VAC', 'Relay', '220VAC', 3, 'Omron', ['MY4N-GS', 'MY4N-J', 'MY4N'], 'Mini power relay 14 pin 4PDT 3A koil 220VAC.'],
  ['Omron G2R-2-SN 24VDC', 'Relay', '24VDC', 5, 'Omron', ['G2R-2-SN', 'G2R-2'], 'Slim PCB/socket relay DPDT 5A koil 24VDC.'],
  ['Omron H3CR-A8 100-240VAC', 'Timer', '220VAC', 5, 'Omron', ['H3CR-A8', 'H3CR'], 'Multi-range timer analog 8 pin DIN 48×48mm koil 100-240VAC.'],
  ['Omron H3CR-A8 24VDC', 'Timer', '24VDC', 5, 'Omron', ['H3CR-A8', 'H3CR'], 'Multi-range timer analog 8 pin koil 12-48VDC/24VAC.'],
  ['Schneider LRD16 (9-13A)', 'Overload (OLR)', '380VAC', 13, 'Schneider', ['LRD16'], 'Thermal overload relay TeSys 9–13A untuk kontaktor LC1D09–LC1D32.'],
  ['Schneider LRD21 (12-18A)', 'Overload (OLR)', '380VAC', 18, 'Schneider', ['LRD21'], 'Thermal overload relay TeSys 12–18A untuk kontaktor LC1D18–LC1D32.'],
  ['Schneider LRD32 (23-32A)', 'Overload (OLR)', '380VAC', 32, 'Schneider', ['LRD32'], 'Thermal overload relay TeSys 23–32A untuk kontaktor LC1D25–LC1D38.'],
  // Siemens SIRIUS 3RT2
  ['Siemens 3RT2016-1AN21', 'Contactor', '220VAC', 9, 'Siemens', ['3RT2016-1AN21', '3RT2016'], 'Contactor Siemens SIRIUS S00 9A (4kW) koil 220VAC.'],
  ['Siemens 3RT2016-1BB41', 'Contactor', '24VDC', 9, 'Siemens', ['3RT2016-1BB41', '3RT2016'], 'Contactor Siemens SIRIUS S00 9A (4kW) koil 24VDC.'],
  ['Siemens 3RT2017-1AN21', 'Contactor', '220VAC', 12, 'Siemens', ['3RT2017-1AN21', '3RT2017'], 'Contactor Siemens SIRIUS S00 12A (5.5kW) koil 220VAC.'],
  ['Siemens 3RT2024-1AN20', 'Contactor', '220VAC', 12, 'Siemens', ['3RT2024-1AN20', '3RT2024'], 'Contactor Siemens SIRIUS S0 12A koil 220VAC.'],
  ['Siemens 3RT2026-1AN20', 'Contactor', '220VAC', 25, 'Siemens', ['3RT2026-1AN20', '3RT2026'], 'Contactor Siemens SIRIUS S0 25A (11kW) koil 220VAC.'],
  ['Siemens 3RT2027-1AN20', 'Contactor', '220VAC', 32, 'Siemens', ['3RT2027-1AN20', '3RT2027'], 'Contactor Siemens SIRIUS S0 32A (15kW) koil 220VAC.'],
  // LS Electric Metasol MC
  ['LS MC-9b 220VAC', 'Contactor', '220VAC', 9, 'LS', ['MC-9b', 'MC9b'], 'Contactor LS Metasol MC-9b 9A (AC-3) koil 220VAC.'],
  ['LS MC-12b 220VAC', 'Contactor', '220VAC', 12, 'LS', ['MC-12b', 'MC12b'], 'Contactor LS Metasol MC-12b 12A (AC-3) koil 220VAC.'],
  ['LS MC-18b 220VAC', 'Contactor', '220VAC', 18, 'LS', ['MC-18b', 'MC18b'], 'Contactor LS Metasol MC-18b 18A (AC-3) koil 220VAC.'],
  ['LS MC-22b 220VAC', 'Contactor', '220VAC', 22, 'LS', ['MC-22b', 'MC22b'], 'Contactor LS Metasol MC-22b 22A (AC-3) koil 220VAC.'],
  ['LS MC-32a 220VAC', 'Contactor', '220VAC', 32, 'LS', ['MC-32a', 'MC32a'], 'Contactor LS Metasol MC-32a 32A (AC-3) koil 220VAC.'],
  ['LS MC-40a 220VAC', 'Contactor', '220VAC', 40, 'LS', ['MC-40a', 'MC40a'], 'Contactor LS Metasol MC-40a 40A (AC-3) koil 220VAC.'],
  // Chint NXC
  ['Chint NXC-09 220VAC', 'Contactor', '220VAC', 9, 'Chint', ['NXC-09', 'NXC09'], 'Contactor Chint NXC-09 9A (AC-3) koil 220VAC.'],
  ['Chint NXC-12 220VAC', 'Contactor', '220VAC', 12, 'Chint', ['NXC-12', 'NXC12'], 'Contactor Chint NXC-12 12A (AC-3) koil 220VAC.'],
  ['Chint NXC-18 220VAC', 'Contactor', '220VAC', 18, 'Chint', ['NXC-18', 'NXC18'], 'Contactor Chint NXC-18 18A (AC-3) koil 220VAC.'],
  ['Chint NXC-25 220VAC', 'Contactor', '220VAC', 25, 'Chint', ['NXC-25', 'NXC25'], 'Contactor Chint NXC-25 25A (AC-3) koil 220VAC.'],
  ['Chint NXC-32 220VAC', 'Contactor', '220VAC', 32, 'Chint', ['NXC-32', 'NXC32'], 'Contactor Chint NXC-32 32A (AC-3) koil 220VAC.'],
  // Mitsubishi S-T
  ['Mitsubishi S-T10 220VAC', 'Contactor', '220VAC', 9, 'Mitsubishi', ['S-T10'], 'Contactor Mitsubishi MS-T S-T10 9A (AC-3) koil 220VAC.'],
  ['Mitsubishi S-T12 220VAC', 'Contactor', '220VAC', 12, 'Mitsubishi', ['S-T12'], 'Contactor Mitsubishi MS-T S-T12 12A (AC-3) koil 220VAC.'],
  ['Mitsubishi S-T20 220VAC', 'Contactor', '220VAC', 20, 'Mitsubishi', ['S-T20'], 'Contactor Mitsubishi MS-T S-T20 20A (AC-3) koil 220VAC.'],
  ['Mitsubishi S-T21 220VAC', 'Contactor', '220VAC', 21, 'Mitsubishi', ['S-T21'], 'Contactor Mitsubishi MS-T S-T21 21A (AC-3) koil 220VAC.'],
  ['Mitsubishi S-T32 220VAC', 'Contactor', '220VAC', 32, 'Mitsubishi', ['S-T32'], 'Contactor Mitsubishi MS-T S-T32 32A (AC-3) koil 220VAC.'],
];

// ── 18. Electrical: MCCB / NFB ──
const MCCB_SPECS: Array<[string, number, string, number, string, string[], string]> = [
  ['EZC100F3063 (63A 3P)', 63, '3P', 10, 'Schneider', ['EZC100F3063', 'EZC100F 63A', 'EZC100 63A'], 'MCCB Schneider EasyPact EZC100F 3 Pole 63A 10kA.'],
  ['EZC100F3100 (100A 3P)', 100, '3P', 10, 'Schneider', ['EZC100F3100', 'EZC100F 100A', 'EZC100 100A'], 'MCCB Schneider EasyPact EZC100F 3 Pole 100A 10kA.'],
  ['NSX100F 63A 3P', 63, '3P', 36, 'Schneider', ['NSX100F 63A', 'LV429632'], 'MCCB Schneider Compact NSX100F 3 Pole 63A 36kA.'],
  ['NSX100F 100A 3P', 100, '3P', 36, 'Schneider', ['NSX100F 100A', 'LV429630'], 'MCCB Schneider Compact NSX100F 3 Pole 100A 36kA.'],
  ['NF125-CV 3P 100A', 100, '3P', 25, 'Mitsubishi', ['NF125-CV', 'NF125 100A'], 'NFB / MCCB Mitsubishi WS-V NF125-CV 3 Pole 100A 25kA.'],
  ['NM1-125S/3300 63A 3P', 63, '3P', 25, 'Chint', ['NM1-125S 63A', 'NM1-125 63A'], 'MCCB Chint NM1-125S 3 Pole 63A 25kA.'],
  ['NM1-125S/3300 100A 3P', 100, '3P', 25, 'Chint', ['NM1-125S 100A', 'NM1-125 100A'], 'MCCB Chint NM1-125S 3 Pole 100A 25kA.'],
  ['ABN103c 60A 3P', 60, '3P', 18, 'LS', ['ABN103c 60A', 'ABN103 60A'], 'MCCB LS Electric Susol ABN103c 3 Pole 60A 18kA.'],
  ['ABN103c 100A 3P', 100, '3P', 18, 'LS', ['ABN103c 100A', 'ABN103 100A'], 'MCCB LS Electric Susol ABN103c 3 Pole 100A 18kA.'],
  ['3VA1110-4ED32 100A 3P', 100, '3P', 36, 'Siemens', ['3VA1110-4ED32', '3VA1110 100A'], 'MCCB Siemens SENTRON 3VA1 3 Pole 100A 36kA.'],
];

export const EXTRA_STANDARD_REFS: SavedDimensionRef[] = [
  ...EXTENDED_BEARING_SPECS.map(([code, family, idMm, odMm, wMm, notes]) => {
    const splitCodes = code
      .split(/\s*\/\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    const variant = detectBearingVariantFromText(`${code} ${family}`) || 'deep_groove';
    const variantMeta = getBearingVariantMeta(variant);
    return makeRef(
      `brg_ext_${code}`,
      'bearing',
      variantMeta.label,
      `${idMm}x${odMm}x${wMm}`,
      ['ID', 'OD', 'W'],
      { ID: idMm, OD: odMm, W: wMm },
      `${code} — ${family}`,
      notes,
      undefined,
      splitCodes,
    );
  }),
  ...ORING_SPECS.map(([code, family, cs, id]) => {
    const od = Number((id + 2 * cs).toFixed(2));
    const bareCode = code.replace(/^JIS\s+/i, '').trim();
    const asDash = code.match(/^AS568-(\d{3})$/i)?.[1];
    const codes = asDash
      ? [code, `OR-${asDash}`, `OR${asDash}`, asDash]
      : bareCode !== code
        ? [code, bareCode]
        : [code];
    return makeRef(
      `oring_${code}`,
      'oring',
      'O-Ring',
      `${cs}x${id}`,
      ['CS', 'ID'],
      { CS: cs, ID: id, OD: od },
      `${code} — ${family}`,
      `${family} ${code}: CS=${cs} mm × ID=${id} mm (OD ≈ ${od} mm).`,
      undefined,
      codes,
    );
  }),
  ...VBELT_SPECS.map(([code, topW, h, li, profile, notes]) =>
    makeRef(
      `vbelt_${code}`,
      'v_belt',
      'V-Belt',
      `${li}x${topW}x${h}`,
      ['ID', 'OD', 'W'],
      { ID: li, OD: topW, W: h },
      `V-Belt ${code}`,
      notes,
      { PROFILE: profile },
      [code, code.replace(/-/g, '')],
    ),
  ),
  ...TIMING_BELT_SPECS.map(([code, pitch, w, lp, notes]) => {
    const shortProf = code.replace(/^HTD\s+/i, '');
    const codes = Array.from(new Set([code, code.replace(/\s+/g, ''), shortProf]));
    return makeRef(
      `tbelt_${code}`,
      'timing_belt',
      'Timing Belt',
      `${lp}x${pitch}x${w}`,
      ['ID', 'OD', 'W'],
      { ID: lp, OD: pitch, W: w },
      `Timing Belt ${code}`,
      notes,
      { PROFILE: shortProf },
      codes,
    );
  }),
  ...OIL_SEAL_SPECS.map(([code, id, od, w, notes]) =>
    makeRef(
      `oseal_${code}`,
      'oil_seal',
      'Oil Seal',
      `${id}x${od}x${w}`,
      ['ID', 'OD', 'W'],
      { ID: id, OD: od, W: w },
      code,
      notes,
      undefined,
      [code, `${id}x${od}x${w}`, `${id}x${od}x${w} TC`],
    ),
  ),
  ...HYD_SEAL_SPECS.map(([code, id, od, w, notes]) => {
    const compact = code.replace(/\s+/g, '');
    const hyphenated = code.replace(/\s+/g, '-');
    return makeRef(
      `hseal_${code}`,
      'rod_wiper_seal',
      'Rod / Wiper / Piston Seal',
      `${id}x${od}x${w}`,
      ['ID', 'OD', 'W'],
      { ID: id, OD: od, W: w },
      code,
      notes,
      undefined,
      Array.from(new Set([code, hyphenated, compact])),
    );
  }),
  ...SNAP_RING_SPECS.map(([code, id, od, s, notes]) => {
    const shortMatch = code.match(/\b([SHE]-\d+(?:\.\d+)?)$/i);
    const shortCode = shortMatch ? shortMatch[1] : '';
    const typ = shortCode.startsWith('S')
      ? 'S (External DIN 471)'
      : shortCode.startsWith('H')
        ? 'H (Internal DIN 472)'
        : 'E (E-Clip DIN 6799)';
    const dinBase = code.match(/^(DIN\s+\d+)/i)?.[1];
    const codes = shortCode
      ? Array.from(
          new Set([
            shortCode,
            shortCode.replace('-', ''),
            code,
            ...(dinBase ? [`${dinBase} ${id}`] : []),
          ]),
        )
      : [code];
    return makeRef(
      `snap_${code}`,
      'snap_ring',
      'Snap Ring / Circlip',
      `${id}x${od}x${s}`,
      ['ID', 'OD', 'W'],
      { ID: id, OD: od, W: s },
      code,
      notes,
      { TYPE: typ },
      codes,
    );
  }),
  ...CHAIN_SPECS.map(([code, notes]) => {
    const ser = code.split(' ')[0];
    const codes = [ser];
    if (/^RS\d+$/i.test(ser)) {
      const n = ser.slice(2);
      codes.push(`RS-${n}`, `${n}-1`);
    } else if (/^\d{2}B$/i.test(ser)) {
      codes.push(`${ser}-1`);
    }
    return makeRef(
      `chain_${code}`,
      'chain_sprocket',
      'Rantai & Sprocket',
      ser,
      [],
      {},
      `Roller Chain ${code}`,
      notes,
      { SERIES: ser },
      codes,
    );
  }),
  ...BOLT_SPECS.map(([code, m, head, l, notes]) => {
    const mCode = code.split(' ')[0];
    return makeRef(
      `bolt_${code}`,
      'fastener',
      'Baut / Screw / Ring',
      `${m}x${l}`,
      ['ID', 'W'],
      { ID: m, OD: head, W: l },
      `Baut Metrik ${code}`,
      notes,
      undefined,
      [mCode],
    );
  }),
  ...FLANGE_SPECS.map(([code, notes]) => {
    const cleanCode = code.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
    const dnMatch = code.match(/\b(DN\d+)\b/i);
    const stdMatch = code.match(/\b(JIS\s*10K|PN\d+|Triclover)\b/i);
    const inchMatch = code.match(/\(([\d.]+)"\)/);
    const codes = Array.from(
      new Set([
        code,
        cleanCode,
        ...(stdMatch && dnMatch ? [`${stdMatch[1]} ${dnMatch[1]}`] : []),
        ...(stdMatch && inchMatch ? [`${stdMatch[1]} ${inchMatch[1]}"`, `${stdMatch[1]} ${inchMatch[1]} inci`] : []),
      ]),
    );
    return makeRef(`flange_${code}`, 'pipe_fitting', 'Fitting Pipa & Flendes', code, [], {}, code, notes, undefined, codes);
  }),
  ...PNEU_SPECS.map(([code, ptId, notes]) => {
    const brandMatch = code.match(/^(SMC|CKD)\s+(.+)$/i);
    const brand = brandMatch ? brandMatch[1].toUpperCase() : 'Festo';
    const modelCode = brandMatch ? brandMatch[2].trim() : code;
    const title = brandMatch ? `${brand} ${modelCode}` : `Festo ${code}`;
    if (ptId === 'pneumatic_cylinder') {
      const m = modelCode.match(/^([A-Z0-9]+)-(\d+)-(\d+)$/i);
      const specVals: Record<string, string> = {
        BRAND: brand,
        ...(m ? { SERIES: m[1].toUpperCase() } : {}),
      };
      const numVals: Record<string, number> = m
        ? { BORE: Number(m[2]), STROKE: Number(m[3]) }
        : {};
      return makeRef(
        `pneu_${code}`,
        ptId,
        'Silinder Pneumatik',
        modelCode,
        ['BORE', 'STROKE'],
        numVals,
        title,
        notes,
        specVals,
        [modelCode],
      );
    }
    const mFit = modelCode.match(/^([A-Z]+)-(?:([GR]\d\/\d)-)?(\d+)$/i);
    const mSmc = modelCode.match(/^(KQ2[A-Z])(\d{2})-(\d{2}[A-Z]*|M5)$/i);
    const smcTypeToFesto: Record<string, string> = {
      KQ2H: 'QS',
      KQ2L: 'QSL',
      KQ2T: 'QST',
      KQ2U: 'QSY',
    };
    const smcThreadMap: Record<string, string> = {
      '01': 'R1/8',
      '02': 'R1/4',
      '03': 'R3/8',
      '04': 'R1/2',
      M5: 'M5',
    };
    const smcThreadKey = mSmc ? mSmc[3].slice(0, 2).toUpperCase() : '';
    const fitSpecs: Record<string, string> = mFit
      ? {
          BRAND: brand,
          TYPE: mFit[1],
          ...(mFit[2] ? { THREAD: mFit[2] } : {}),
          TUBE: mFit[3],
        }
      : mSmc
        ? {
            BRAND: brand,
            TYPE: smcTypeToFesto[mSmc[1].toUpperCase()] || mSmc[1],
            ...(smcThreadMap[smcThreadKey] ? { THREAD: smcThreadMap[smcThreadKey] } : {}),
            TUBE: String(Number(mSmc[2])),
          }
        : { BRAND: brand };
    const pneuCodes = [modelCode];
    if (mFit && mFit[2]) {
      pneuCodes.push(`${mFit[1]}-${mFit[2].replace(/^[GR]/i, '')}-${mFit[3]}`);
    }
    if (mSmc) {
      pneuCodes.push(`${mSmc[1]}${mSmc[2]}-${mSmc[3].replace(/AS$/i, 'S')}`);
    }
    return makeRef(
      `pneu_${code}`,
      ptId,
      'Push-In Fitting Pneumatik',
      modelCode,
      [],
      {},
      title,
      notes,
      fitSpecs,
      Array.from(new Set(pneuCodes)),
    );
  }),
  ...BUSHING_SPECS.map(([code, id, od, l]) => {
    const splitCodes = code
      .split(/\s*\/\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    const numSuffix = splitCodes[0]?.match(/(\d{4})$/)?.[1];
    const codes = numSuffix ? Array.from(new Set([...splitCodes, numSuffix])) : splitCodes;
    return makeRef(
      `bush_${code}`,
      'bushing',
      'Bushing / Sleeve / DU Bush',
      `${id}x${od}x${l}`,
      ['ID', 'OD', 'W'],
      { ID: id, OD: od, W: l },
      `Bushing ${code}`,
      `Dry bushing/DU/MB ${code}: ID=${id} mm × OD=${od} mm × L=${l} mm.`,
      undefined,
      codes,
    );
  }),
  ...CABLE_SPECS.map(([code, mm2, od, core, notes]) => {
    const kind = code.split(' ')[0];
    return makeRef(
      `cable_${code}`,
      'cable',
      'Kabel & Skun',
      `${core}x${mm2}`,
      ['W', 'ID'],
      { ID: mm2, OD: od, W: core },
      `Kabel ${code}`,
      notes,
      { TYPE: kind },
      [`${kind} ${core}x${mm2}`, `${kind} ${core}×${mm2}`],
    );
  }),
  ...BATTERY_SPECS.map(([code, volt, cap, notes]) => {
    const primary = code.split(' ')[0];
    const altMatch = code.match(/\(([^)]+)\)/);
    const slashSplit = code.split(/\s*\/\s*/).map((s) => s.trim()).filter(Boolean);
    const codes = Array.from(new Set([primary, ...(altMatch ? [altMatch[1]] : []), ...slashSplit]));
    return makeRef(
      `batt_${code}`,
      'battery',
      'Baterai / Accu',
      primary,
      [],
      { VOLT: volt },
      `Baterai ${code}`,
      notes,
      { CODE: primary, CAP: cap },
      codes,
    );
  }),
  ...HOSE_TUBING_SPECS.map(([code, od, id, mat, searchCodes, notes]) =>
    makeRef(
      `tube_${code}`,
      'hose_tubing',
      'Selang / Tubing / Pipa',
      `${od}x${id}`,
      ['OD', 'ID'],
      { OD: od, ID: id },
      code,
      notes,
      { MAT: mat },
      searchCodes,
    ),
  ),
  ...INVERTER_SPECS.map(([code, kw, vin, brand, searchCodes, notes]) =>
    makeRef(
      `inv_${code}`,
      'inverter',
      'Inverter / VFD',
      `${kw}kW ${vin}`,
      ['KW'],
      { KW: kw },
      `${brand} ${code} (${kw} kW ${vin})`,
      notes,
      { VIN: vin, BRAND: brand },
      searchCodes,
    ),
  ),
  ...MCB_SPECS.map(([code, amp, pole, brand, searchCodes, notes]) =>
    makeRef(
      `mcb_${code}`,
      'mcb',
      'MCB / Circuit Breaker',
      `${amp}A ${pole}`,
      ['AMP'],
      { AMP: amp },
      `${brand} ${code}`,
      notes,
      { POLE: pole, BRAND: brand },
      searchCodes,
    ),
  ),
  ...SENSOR_SPECS.map(([code, out, volt, contact, dist, searchCodes, notes]) =>
    makeRef(
      `sens_${code}`,
      'sensor',
      'Sensor (Proximity / Photo)',
      `${out} ${contact} ${dist}mm`,
      ['DIST'],
      { DIST: dist },
      `${code} (${out} · ${contact} · ${dist} mm)`,
      notes,
      { OUT: out, VOLT: volt, CONTACT: contact },
      searchCodes,
    ),
  ),
  ...CONTACTOR_RELAY_SPECS.map(([code, kind, coil, amp, brand, searchCodes, notes]) =>
    makeRef(
      `ctrl_${code}`,
      'contactor_relay',
      'Contactor / Relay / Timer / OLR',
      `${kind} ${amp}A ${coil}`,
      ['AMP'],
      { AMP: amp },
      `${code} (${kind} · ${amp}A · ${coil})`,
      notes,
      { KIND: kind, COIL: coil, BRAND: brand },
      searchCodes,
    ),
  ),
  ...MCCB_SPECS.map(([code, amp, pole, ka, brand, searchCodes, notes]) =>
    makeRef(
      `mccb_${code}`,
      'mccb',
      'MCCB / NFB / ELCB / RCBO',
      `${amp}A ${pole} ${ka}kA`,
      ['AMP', 'KA'],
      { AMP: amp, KA: ka },
      `${brand} ${code}`,
      notes,
      { POLE: pole, BRAND: brand },
      searchCodes,
    ),
  ),
];

export const ALL_STANDARD_REFS: SavedDimensionRef[] = [
  ...STANDARD_BEARING_REFS,
  ...EXTRA_STANDARD_REFS,
];

export const STANDARD_CATALOG_SUMMARY = [
  { key: 'bearing', label: 'Bearing (Ball/Needle/Thrust/UCP/UCF/CF)', count: STANDARD_BEARING_REFS.length + EXTENDED_BEARING_SPECS.length },
  { key: 'oring', label: 'O-Ring JIS B 2401 & AS568', count: ORING_SPECS.length },
  { key: 'belt', label: 'V-Belt & Timing Belt', count: VBELT_SPECS.length + TIMING_BELT_SPECS.length },
  { key: 'seal', label: 'Oil Seal TC & Hydraulic Seal', count: OIL_SEAL_SPECS.length + HYD_SEAL_SPECS.length },
  { key: 'snap', label: 'Snap Ring DIN 471/472/6799', count: SNAP_RING_SPECS.length },
  { key: 'chain', label: 'Roller Chain DIN / ANSI', count: CHAIN_SPECS.length },
  { key: 'bolt', label: 'Baut Metrik ISO 4762/4017/7991', count: BOLT_SPECS.length },
  { key: 'flange', label: 'Flange JIS 10K/PN16 & Triclover', count: FLANGE_SPECS.length },
  { key: 'pneu', label: 'Silinder & Fitting Pneumatik (Festo/SMC/CKD)', count: PNEU_SPECS.length },
  { key: 'bushing', label: 'Bushing DU / MB', count: BUSHING_SPECS.length },
  { key: 'tubing', label: 'Selang & Tubing PU/PTFE', count: HOSE_TUBING_SPECS.length },
  { key: 'cable', label: 'Kabel Standar NYA/NYM/NYY', count: CABLE_SPECS.length },
  { key: 'battery', label: 'Baterai & Koin PLC', count: BATTERY_SPECS.length },
  { key: 'inverter', label: 'Elektrik: Inverter / VFD', count: INVERTER_SPECS.length },
  { key: 'mcb_mccb', label: 'Elektrik: MCB & MCCB / NFB', count: MCB_SPECS.length + MCCB_SPECS.length },
  { key: 'sensor', label: 'Elektrik: Proximity & Photo Sensor', count: SENSOR_SPECS.length },
  { key: 'contactor', label: 'Elektrik: Contactor / Relay / Timer / OLR', count: CONTACTOR_RELAY_SPECS.length },
];
