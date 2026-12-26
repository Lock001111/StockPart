import type { SavedDimensionRef } from '../types';
import { STANDARD_BEARING_REFS } from './bearingCatalog';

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
): SavedDimensionRef {
  return {
    id: `ref_std_${idSuffix.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    partTypeId,
    partTypeName,
    queryKey,
    orderSnapshot,
    values,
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
const VBELT_SPECS: Array<[string, number, number, number, string]> = [
  ['Profil Z (M)', 10, 6, 1000, 'V-Belt profil Z/M: Lebar atas 10 mm × Tinggi 6 mm. Kode angka = panjang inci (mis. Z-30 ≈ 762 mm).'],
  ['Profil A', 13, 8, 1000, 'V-Belt profil A: Lebar atas 13 mm × Tinggi 8 mm. Contoh A-51 = 51 inci ≈ 1295 mm (Li).'],
  ['Profil B', 17, 11, 1000, 'V-Belt profil B: Lebar atas 17 mm × Tinggi 11 mm. Contoh B-68 = 68 inci ≈ 1727 mm (Li).'],
  ['Profil C', 22, 14, 1000, 'V-Belt profil C: Lebar atas 22 mm × Tinggi 14 mm. Contoh C-75 = 75 inci ≈ 1905 mm (Li).'],
  ['Profil SPZ', 9.7, 8, 1000, 'Narrow V-Belt SPZ: Lebar atas 9.7 mm × Tinggi 8 mm. Angka kode langsung mm (Lw).'],
  ['Profil SPA', 12.7, 10, 1000, 'Narrow V-Belt SPA: Lebar atas 12.7 mm × Tinggi 10 mm. Angka kode langsung mm (Lw).'],
  ['Profil SPB', 16.3, 13, 1000, 'Narrow V-Belt SPB: Lebar atas 16.3 mm × Tinggi 13 mm. Angka kode langsung mm (Lw).'],
  ['A-51', 13, 8, 1295, 'V-Belt A-51: Panjang dalam Li ≈ 1295 mm (51"), lebar atas 13 mm, tebal 8 mm.'],
  ['B-68', 17, 11, 1727, 'V-Belt B-68: Panjang dalam Li ≈ 1727 mm (68"), lebar atas 17 mm, tebal 11 mm.'],
  ['C-75', 22, 14, 1905, 'V-Belt C-75: Panjang dalam Li ≈ 1905 mm (75"), lebar atas 22 mm, tebal 14 mm.'],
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

// ── 9. Festo Pneumatic Cylinders & QS Push-In Fittings ──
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
  ['QS-G1/8-6', 'pneumatic_fitting', 'Straight push-in drat G1/8 × tubing Ø6 mm.'],
  ['QS-G1/4-8', 'pneumatic_fitting', 'Straight push-in drat G1/4 × tubing Ø8 mm.'],
  ['QSL-G1/8-6', 'pneumatic_fitting', 'Elbow L push-in drat G1/8 × tubing Ø6 mm.'],
  ['QSL-G1/4-8', 'pneumatic_fitting', 'Elbow L push-in drat G1/4 × tubing Ø8 mm.'],
  ['QSL-G1/4-10', 'pneumatic_fitting', 'Elbow L push-in drat G1/4 × tubing Ø10 mm.'],
  ['QSY-6', 'pneumatic_fitting', 'Y-branch push-in union tubing Ø6 mm.'],
  ['QST-8', 'pneumatic_fitting', 'T-branch push-in union tubing Ø8 mm.'],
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
const BATTERY_SPECS: Array<[string, string]> = [
  ['CR2025', 'Lithium 3V koin Ø20 × 2.5 mm (≈165 mAh). Pengganti darurat tipis CR2032.'],
  ['CR2032', 'Lithium 3V koin Ø20 × 3.2 mm (≈225 mAh). Umum di PLC/BIOS/timbangan.'],
  ['CR2430', 'Lithium 3V koin Ø24.5 × 3.0 mm (≈290 mAh).'],
  ['CR2450', 'Lithium 3V koin Ø24.5 × 5.0 mm (≈600 mAh).'],
  ['CR2477', 'Lithium 3V koin Ø24.5 × 7.7 mm (≈1000 mAh).'],
  ['ER6C (AA)', 'Lithium Thionyl 3.6V AA (14×50 mm, ≈2000 mAh) untuk PLC Mitsubishi/Omron/Fanuc.'],
  ['1/2AA (ER14250)', 'Lithium Thionyl 3.6V 1/2AA (14×25 mm, ≈1200 mAh) memori PLC/CNC.'],
  ['LR44 / AG13', 'Alkaline 1.5V koin Ø11.6 × 5.4 mm (≈150 mAh).'],
  ['SR626SW / 377', 'Silver Oxide 1.55V koin Ø6.8 × 2.6 mm (jam/indikator).'],
];

export const EXTRA_STANDARD_REFS: SavedDimensionRef[] = [
  ...EXTENDED_BEARING_SPECS.map(([code, family, idMm, odMm, wMm, notes]) =>
    makeRef(`brg_ext_${code}`, 'bearing', 'Bearing (Bola Radial)', `${idMm}x${odMm}x${wMm}`, ['ID', 'OD', 'W'], { ID: idMm, OD: odMm, W: wMm }, `${code} — ${family}`, notes),
  ),
  ...ORING_SPECS.map(([code, family, cs, id]) => {
    const od = Number((id + 2 * cs).toFixed(2));
    return makeRef(`oring_${code}`, 'oring', 'O-Ring', `${cs}x${id}`, ['CS', 'ID'], { CS: cs, ID: id, OD: od }, `${code} — ${family}`, `${family} ${code}: CS=${cs} mm × ID=${id} mm (OD ≈ ${od} mm).`);
  }),
  ...VBELT_SPECS.map(([code, topW, h, li, notes]) =>
    makeRef(`vbelt_${code}`, 'v_belt', 'V-Belt', `${li}x${topW}x${h}`, ['ID', 'OD', 'W'], { ID: li, OD: topW, W: h }, `V-Belt ${code}`, notes),
  ),
  ...TIMING_BELT_SPECS.map(([code, pitch, w, lp, notes]) =>
    makeRef(`tbelt_${code}`, 'timing_belt', 'Timing Belt', `${lp}x${pitch}x${w}`, ['ID', 'OD', 'W'], { ID: lp, OD: pitch, W: w }, `Timing Belt ${code}`, notes),
  ),
  ...OIL_SEAL_SPECS.map(([code, id, od, w, notes]) =>
    makeRef(`oseal_${code}`, 'oil_seal', 'Oil Seal', `${id}x${od}x${w}`, ['ID', 'OD', 'W'], { ID: id, OD: od, W: w }, code, notes),
  ),
  ...HYD_SEAL_SPECS.map(([code, id, od, w, notes]) =>
    makeRef(`hseal_${code}`, 'rod_wiper_seal', 'Rod / Wiper / Piston Seal', `${id}x${od}x${w}`, ['ID', 'OD', 'W'], { ID: id, OD: od, W: w }, code, notes),
  ),
  ...SNAP_RING_SPECS.map(([code, id, od, s, notes]) =>
    makeRef(`snap_${code}`, 'snap_ring', 'Snap Ring / Circlip', `${id}x${od}x${s}`, ['ID', 'OD', 'W'], { ID: id, OD: od, W: s }, code, notes),
  ),
  ...CHAIN_SPECS.map(([code, notes]) =>
    makeRef(`chain_${code}`, 'chain_sprocket', 'Rantai & Sprocket', code.split(' ')[0], [], {}, `Roller Chain ${code}`, notes),
  ),
  ...BOLT_SPECS.map(([code, m, head, l, notes]) =>
    makeRef(`bolt_${code}`, 'fastener', 'Baut / Screw / Ring', `${m}x${l}`, ['ID', 'W'], { ID: m, OD: head, W: l }, `Baut Metrik ${code}`, notes),
  ),
  ...FLANGE_SPECS.map(([code, notes]) =>
    makeRef(`flange_${code}`, 'pipe_fitting', 'Fitting Pipa & Flendes', code, [], {}, code, notes),
  ),
  ...PNEU_SPECS.map(([code, ptId, notes]) =>
    makeRef(
      `pneu_${code}`,
      ptId,
      ptId === 'pneumatic_cylinder' ? 'Silinder Pneumatik' : 'Push-In Fitting Pneumatik',
      code,
      [],
      {},
      `Festo ${code}`,
      notes,
    ),
  ),
  ...BUSHING_SPECS.map(([code, id, od, l]) =>
    makeRef(`bush_${code}`, 'bushing', 'Bushing / Sleeve / DU Bush', `${id}x${od}x${l}`, ['ID', 'OD', 'W'], { ID: id, OD: od, W: l }, `Bushing ${code}`, `Dry bushing/DU/MB ${code}: ID=${id} mm × OD=${od} mm × L=${l} mm.`),
  ),
  ...CABLE_SPECS.map(([code, mm2, od, core, notes]) =>
    makeRef(`cable_${code}`, 'cable', 'Kabel & Skun', `${core}x${mm2}`, ['W', 'ID'], { ID: mm2, OD: od, W: core }, `Kabel ${code}`, notes),
  ),
  ...BATTERY_SPECS.map(([code, notes]) =>
    makeRef(`batt_${code}`, 'battery', 'Baterai / Accu', code.split(' ')[0], [], {}, `Baterai ${code}`, notes),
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
  { key: 'pneu', label: 'Festo Silinder & QS Fitting', count: PNEU_SPECS.length },
  { key: 'bushing', label: 'Bushing DU / MB', count: BUSHING_SPECS.length },
  { key: 'cable', label: 'Kabel Standar NYA/NYM/NYY', count: CABLE_SPECS.length },
  { key: 'battery', label: 'Baterai & Koin PLC', count: BATTERY_SPECS.length },
];
