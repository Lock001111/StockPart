import type { SavedDimensionRef } from '../types';
import { detectBearingVariantFromText, getBearingVariantMeta } from './bearingVariants';

interface BearingCatalogSpec {
  code: string;
  family:
    | 'Deep Groove Ball Bearing (Miniatur)'
    | 'Deep Groove Ball Bearing (6000 Light)'
    | 'Deep Groove Ball Bearing (6200 Medium)'
    | 'Deep Groove Ball Bearing (6300 Heavy)'
    | 'Deep Groove Ball Bearing (6800 Thin)'
    | 'Deep Groove Ball Bearing (6900 Thin)'
    | 'Needle Roller Bearing (HK Drawn Cup)'
    | 'Needle Roller Bearing (NK Machined)'
    | 'Thrust Needle Roller Bearing (AXK)'
    | 'Thrust Ball Bearing (51100 Slim)'
    | 'Thrust Ball Bearing (51200 Medium)'
    | 'Tapered Roller Bearing (30200)'
    | 'Tapered Roller Bearing (32000)'
    | 'Cylindrical Roller Bearing (NU)'
    | 'Spherical Roller Bearing (22200)';
  idMm: number;
  odMm: number;
  wMm: number;
  notes: string;
}

const CATALOG_SPECS: BearingCatalogSpec[] = [
  // Miniature Deep Groove Ball Bearings
  { code: '625', family: 'Deep Groove Ball Bearing (Miniatur)', idMm: 5, odMm: 16, wMm: 5, notes: 'Ball bearing miniatur seri 625 (Open / ZZ / 2RS). ID=5 × OD=16 × B=5 mm.' },
  { code: '626', family: 'Deep Groove Ball Bearing (Miniatur)', idMm: 6, odMm: 19, wMm: 6, notes: 'Ball bearing miniatur seri 626 (Open / ZZ / 2RS). ID=6 × OD=19 × B=6 mm.' },
  { code: '627', family: 'Deep Groove Ball Bearing (Miniatur)', idMm: 7, odMm: 22, wMm: 7, notes: 'Ball bearing miniatur seri 627 (Open / ZZ / 2RS). ID=7 × OD=22 × B=7 mm.' },
  { code: '608', family: 'Deep Groove Ball Bearing (Miniatur)', idMm: 8, odMm: 22, wMm: 7, notes: 'Ball bearing populer seri 608 (Open / ZZ / 2RS). ID=8 × OD=22 × B=7 mm.' },
  { code: '629', family: 'Deep Groove Ball Bearing (Miniatur)', idMm: 9, odMm: 26, wMm: 8, notes: 'Ball bearing miniatur seri 629 (Open / ZZ / 2RS). ID=9 × OD=26 × B=8 mm.' },

  // 6000 Series (Light Duty)
  { code: '6000', family: 'Deep Groove Ball Bearing (6000 Light)', idMm: 10, odMm: 26, wMm: 8, notes: 'Ball bearing 6000 (Open / ZZ / 2RS). ID=10 × OD=26 × B=8 mm.' },
  { code: '6001', family: 'Deep Groove Ball Bearing (6000 Light)', idMm: 12, odMm: 28, wMm: 8, notes: 'Ball bearing 6001 (Open / ZZ / 2RS). ID=12 × OD=28 × B=8 mm.' },
  { code: '6002', family: 'Deep Groove Ball Bearing (6000 Light)', idMm: 15, odMm: 32, wMm: 9, notes: 'Ball bearing 6002 (Open / ZZ / 2RS). ID=15 × OD=32 × B=9 mm.' },
  { code: '6003', family: 'Deep Groove Ball Bearing (6000 Light)', idMm: 17, odMm: 35, wMm: 10, notes: 'Ball bearing 6003 (Open / ZZ / 2RS). ID=17 × OD=35 × B=10 mm.' },
  { code: '6004', family: 'Deep Groove Ball Bearing (6000 Light)', idMm: 20, odMm: 42, wMm: 12, notes: 'Ball bearing 6004 (Open / ZZ / 2RS). ID=20 × OD=42 × B=12 mm.' },
  { code: '6005', family: 'Deep Groove Ball Bearing (6000 Light)', idMm: 25, odMm: 47, wMm: 12, notes: 'Ball bearing 6005 (Open / ZZ / 2RS). ID=25 × OD=47 × B=12 mm.' },
  { code: '6006', family: 'Deep Groove Ball Bearing (6000 Light)', idMm: 30, odMm: 55, wMm: 13, notes: 'Ball bearing 6006 (Open / ZZ / 2RS). ID=30 × OD=55 × B=13 mm.' },
  { code: '6007', family: 'Deep Groove Ball Bearing (6000 Light)', idMm: 35, odMm: 62, wMm: 14, notes: 'Ball bearing 6007 (Open / ZZ / 2RS). ID=35 × OD=62 × B=14 mm.' },
  { code: '6008', family: 'Deep Groove Ball Bearing (6000 Light)', idMm: 40, odMm: 68, wMm: 15, notes: 'Ball bearing 6008 (Open / ZZ / 2RS). ID=40 × OD=68 × B=15 mm.' },
  { code: '6009', family: 'Deep Groove Ball Bearing (6000 Light)', idMm: 45, odMm: 75, wMm: 16, notes: 'Ball bearing 6009 (Open / ZZ / 2RS). ID=45 × OD=75 × B=16 mm.' },
  { code: '6010', family: 'Deep Groove Ball Bearing (6000 Light)', idMm: 50, odMm: 80, wMm: 16, notes: 'Ball bearing 6010 (Open / ZZ / 2RS). ID=50 × OD=80 × B=16 mm.' },

  // 6200 Series (Medium / Standard)
  { code: '6200', family: 'Deep Groove Ball Bearing (6200 Medium)', idMm: 10, odMm: 30, wMm: 9, notes: 'Ball bearing 6200 (Open / ZZ / 2RS). ID=10 × OD=30 × B=9 mm.' },
  { code: '6201', family: 'Deep Groove Ball Bearing (6200 Medium)', idMm: 12, odMm: 32, wMm: 10, notes: 'Ball bearing 6201 (Open / ZZ / 2RS). ID=12 × OD=32 × B=10 mm.' },
  { code: '6202', family: 'Deep Groove Ball Bearing (6200 Medium)', idMm: 15, odMm: 35, wMm: 11, notes: 'Ball bearing 6202 (Open / ZZ / 2RS). ID=15 × OD=35 × B=11 mm.' },
  { code: '6203', family: 'Deep Groove Ball Bearing (6200 Medium)', idMm: 17, odMm: 40, wMm: 12, notes: 'Ball bearing 6203 (Open / ZZ / 2RS). ID=17 × OD=40 × B=12 mm.' },
  { code: '6204', family: 'Deep Groove Ball Bearing (6200 Medium)', idMm: 20, odMm: 47, wMm: 14, notes: 'Ball bearing 6204 (Open / ZZ / 2RS). ID=20 × OD=47 × B=14 mm.' },
  { code: '6205', family: 'Deep Groove Ball Bearing (6200 Medium)', idMm: 25, odMm: 52, wMm: 15, notes: 'Ball bearing 6205 (Open / ZZ / 2RS). ID=25 × OD=52 × B=15 mm.' },
  { code: '6206', family: 'Deep Groove Ball Bearing (6200 Medium)', idMm: 30, odMm: 62, wMm: 16, notes: 'Ball bearing 6206 (Open / ZZ / 2RS). ID=30 × OD=62 × B=16 mm.' },
  { code: '6207', family: 'Deep Groove Ball Bearing (6200 Medium)', idMm: 35, odMm: 72, wMm: 17, notes: 'Ball bearing 6207 (Open / ZZ / 2RS). ID=35 × OD=72 × B=17 mm.' },
  { code: '6208', family: 'Deep Groove Ball Bearing (6200 Medium)', idMm: 40, odMm: 80, wMm: 18, notes: 'Ball bearing 6208 (Open / ZZ / 2RS). ID=40 × OD=80 × B=18 mm.' },
  { code: '6209', family: 'Deep Groove Ball Bearing (6200 Medium)', idMm: 45, odMm: 85, wMm: 19, notes: 'Ball bearing 6209 (Open / ZZ / 2RS). ID=45 × OD=85 × B=19 mm.' },
  { code: '6210', family: 'Deep Groove Ball Bearing (6200 Medium)', idMm: 50, odMm: 90, wMm: 20, notes: 'Ball bearing 6210 (Open / ZZ / 2RS). ID=50 × OD=90 × B=20 mm.' },

  // 6300 Series (Heavy Duty)
  { code: '6300', family: 'Deep Groove Ball Bearing (6300 Heavy)', idMm: 10, odMm: 35, wMm: 11, notes: 'Ball bearing beban berat 6300 (Open / ZZ / 2RS). ID=10 × OD=35 × B=11 mm.' },
  { code: '6301', family: 'Deep Groove Ball Bearing (6300 Heavy)', idMm: 12, odMm: 37, wMm: 12, notes: 'Ball bearing beban berat 6301 (Open / ZZ / 2RS). ID=12 × OD=37 × B=12 mm.' },
  { code: '6302', family: 'Deep Groove Ball Bearing (6300 Heavy)', idMm: 15, odMm: 42, wMm: 13, notes: 'Ball bearing beban berat 6302 (Open / ZZ / 2RS). ID=15 × OD=42 × B=13 mm.' },
  { code: '6303', family: 'Deep Groove Ball Bearing (6300 Heavy)', idMm: 17, odMm: 47, wMm: 14, notes: 'Ball bearing beban berat 6303 (Open / ZZ / 2RS). ID=17 × OD=47 × B=14 mm.' },
  { code: '6304', family: 'Deep Groove Ball Bearing (6300 Heavy)', idMm: 20, odMm: 52, wMm: 15, notes: 'Ball bearing beban berat 6304 (Open / ZZ / 2RS). ID=20 × OD=52 × B=15 mm.' },
  { code: '6305', family: 'Deep Groove Ball Bearing (6300 Heavy)', idMm: 25, odMm: 62, wMm: 17, notes: 'Ball bearing beban berat 6305 (Open / ZZ / 2RS). ID=25 × OD=62 × B=17 mm.' },
  { code: '6306', family: 'Deep Groove Ball Bearing (6300 Heavy)', idMm: 30, odMm: 72, wMm: 19, notes: 'Ball bearing beban berat 6306 (Open / ZZ / 2RS). ID=30 × OD=72 × B=19 mm.' },
  { code: '6307', family: 'Deep Groove Ball Bearing (6300 Heavy)', idMm: 35, odMm: 80, wMm: 21, notes: 'Ball bearing beban berat 6307 (Open / ZZ / 2RS). ID=35 × OD=80 × B=21 mm.' },
  { code: '6308', family: 'Deep Groove Ball Bearing (6300 Heavy)', idMm: 40, odMm: 90, wMm: 23, notes: 'Ball bearing beban berat 6308 (Open / ZZ / 2RS). ID=40 × OD=90 × B=23 mm.' },
  { code: '6309', family: 'Deep Groove Ball Bearing (6300 Heavy)', idMm: 45, odMm: 100, wMm: 25, notes: 'Ball bearing beban berat 6309 (Open / ZZ / 2RS). ID=45 × OD=100 × B=25 mm.' },
  { code: '6310', family: 'Deep Groove Ball Bearing (6300 Heavy)', idMm: 50, odMm: 110, wMm: 27, notes: 'Ball bearing beban berat 6310 (Open / ZZ / 2RS). ID=50 × OD=110 × B=27 mm.' },

  // 6800 & 6900 Thin-Section Ball Bearings
  { code: '6800', family: 'Deep Groove Ball Bearing (6800 Thin)', idMm: 10, odMm: 19, wMm: 5, notes: 'Thin-section ball bearing 6800 (Open / ZZ / 2RS). ID=10 × OD=19 × B=5 mm.' },
  { code: '6801', family: 'Deep Groove Ball Bearing (6800 Thin)', idMm: 12, odMm: 21, wMm: 5, notes: 'Thin-section ball bearing 6801 (Open / ZZ / 2RS). ID=12 × OD=21 × B=5 mm.' },
  { code: '6802', family: 'Deep Groove Ball Bearing (6800 Thin)', idMm: 15, odMm: 24, wMm: 5, notes: 'Thin-section ball bearing 6802 (Open / ZZ / 2RS). ID=15 × OD=24 × B=5 mm.' },
  { code: '6803', family: 'Deep Groove Ball Bearing (6800 Thin)', idMm: 17, odMm: 26, wMm: 5, notes: 'Thin-section ball bearing 6803 (Open / ZZ / 2RS). ID=17 × OD=26 × B=5 mm.' },
  { code: '6804', family: 'Deep Groove Ball Bearing (6800 Thin)', idMm: 20, odMm: 32, wMm: 7, notes: 'Thin-section ball bearing 6804 (Open / ZZ / 2RS). ID=20 × OD=32 × B=7 mm.' },
  { code: '6805', family: 'Deep Groove Ball Bearing (6800 Thin)', idMm: 25, odMm: 37, wMm: 7, notes: 'Thin-section ball bearing 6805 (Open / ZZ / 2RS). ID=25 × OD=37 × B=7 mm.' },

  { code: '6900', family: 'Deep Groove Ball Bearing (6900 Thin)', idMm: 10, odMm: 22, wMm: 6, notes: 'Thin-section ball bearing 6900 (Open / ZZ / 2RS). ID=10 × OD=22 × B=6 mm.' },
  { code: '6901', family: 'Deep Groove Ball Bearing (6900 Thin)', idMm: 12, odMm: 24, wMm: 6, notes: 'Thin-section ball bearing 6901 (Open / ZZ / 2RS). ID=12 × OD=24 × B=6 mm.' },
  { code: '6902', family: 'Deep Groove Ball Bearing (6900 Thin)', idMm: 15, odMm: 28, wMm: 7, notes: 'Thin-section ball bearing 6902 (Open / ZZ / 2RS). ID=15 × OD=28 × B=7 mm.' },
  { code: '6903', family: 'Deep Groove Ball Bearing (6900 Thin)', idMm: 17, odMm: 30, wMm: 7, notes: 'Thin-section ball bearing 6903 (Open / ZZ / 2RS). ID=17 × OD=30 × B=7 mm.' },
  { code: '6904', family: 'Deep Groove Ball Bearing (6900 Thin)', idMm: 20, odMm: 37, wMm: 9, notes: 'Thin-section ball bearing 6904 (Open / ZZ / 2RS). ID=20 × OD=37 × B=9 mm.' },
  { code: '6905', family: 'Deep Groove Ball Bearing (6900 Thin)', idMm: 25, odMm: 42, wMm: 9, notes: 'Thin-section ball bearing 6905 (Open / ZZ / 2RS). ID=25 × OD=42 × B=9 mm.' },

  // Needle Roller Bearings (HK Drawn Cup, NK Machined, AXK Thrust)
  { code: 'HK0810', family: 'Needle Roller Bearing (HK Drawn Cup)', idMm: 8, odMm: 12, wMm: 10, notes: 'Needle bearing drawn cup (shell) tanpa inner ring. Fw(ID)=8 × D(OD)=12 × C(Lebar)=10 mm.' },
  { code: 'HK1010', family: 'Needle Roller Bearing (HK Drawn Cup)', idMm: 10, odMm: 14, wMm: 10, notes: 'Needle bearing drawn cup (shell) tanpa inner ring. Fw(ID)=10 × D(OD)=14 × C(Lebar)=10 mm.' },
  { code: 'HK1212', family: 'Needle Roller Bearing (HK Drawn Cup)', idMm: 12, odMm: 18, wMm: 12, notes: 'Needle bearing drawn cup (shell) tanpa inner ring. Fw(ID)=12 × D(OD)=18 × C(Lebar)=12 mm.' },
  { code: 'HK1516', family: 'Needle Roller Bearing (HK Drawn Cup)', idMm: 15, odMm: 21, wMm: 16, notes: 'Needle bearing drawn cup (shell) tanpa inner ring. Fw(ID)=15 × D(OD)=21 × C(Lebar)=16 mm.' },
  { code: 'HK2020', family: 'Needle Roller Bearing (HK Drawn Cup)', idMm: 20, odMm: 26, wMm: 20, notes: 'Needle bearing drawn cup (shell) tanpa inner ring. Fw(ID)=20 × D(OD)=26 × C(Lebar)=20 mm.' },
  { code: 'HK2520', family: 'Needle Roller Bearing (HK Drawn Cup)', idMm: 25, odMm: 32, wMm: 20, notes: 'Needle bearing drawn cup (shell) tanpa inner ring. Fw(ID)=25 × D(OD)=32 × C(Lebar)=20 mm.' },
  { code: 'HK3020', family: 'Needle Roller Bearing (HK Drawn Cup)', idMm: 30, odMm: 37, wMm: 20, notes: 'Needle bearing drawn cup (shell) tanpa inner ring. Fw(ID)=30 × D(OD)=37 × C(Lebar)=20 mm.' },

  { code: 'NK10/12', family: 'Needle Roller Bearing (NK Machined)', idMm: 10, odMm: 17, wMm: 12, notes: 'Needle bearing machined outer ring tanpa inner ring. Fw(ID)=10 × D(OD)=17 × C(Lebar)=12 mm.' },
  { code: 'NK12/12', family: 'Needle Roller Bearing (NK Machined)', idMm: 12, odMm: 19, wMm: 12, notes: 'Needle bearing machined outer ring tanpa inner ring. Fw(ID)=12 × D(OD)=19 × C(Lebar)=12 mm.' },
  { code: 'NK15/16', family: 'Needle Roller Bearing (NK Machined)', idMm: 15, odMm: 23, wMm: 16, notes: 'Needle bearing machined outer ring tanpa inner ring. Fw(ID)=15 × D(OD)=23 × C(Lebar)=16 mm.' },
  { code: 'NK20/16', family: 'Needle Roller Bearing (NK Machined)', idMm: 20, odMm: 28, wMm: 16, notes: 'Needle bearing machined outer ring tanpa inner ring. Fw(ID)=20 × D(OD)=28 × C(Lebar)=16 mm.' },

  { code: 'AXK1024', family: 'Thrust Needle Roller Bearing (AXK)', idMm: 10, odMm: 24, wMm: 2, notes: 'Thrust needle roller & cage assembly AXK1024 (tebal sangkar 2 mm, belum termasuk washer AS/LS).' },
  { code: 'AXK1528', family: 'Thrust Needle Roller Bearing (AXK)', idMm: 15, odMm: 28, wMm: 2, notes: 'Thrust needle roller & cage assembly AXK1528 (tebal sangkar 2 mm, belum termasuk washer AS/LS).' },
  { code: 'AXK2035', family: 'Thrust Needle Roller Bearing (AXK)', idMm: 20, odMm: 35, wMm: 2, notes: 'Thrust needle roller & cage assembly AXK2035 (tebal sangkar 2 mm, belum termasuk washer AS/LS).' },
  { code: 'AXK2542', family: 'Thrust Needle Roller Bearing (AXK)', idMm: 25, odMm: 42, wMm: 2, notes: 'Thrust needle roller & cage assembly AXK2542 (tebal sangkar 2 mm, belum termasuk washer AS/LS).' },

  // Thrust Ball Bearings (51100 & 51200)
  { code: '51100', family: 'Thrust Ball Bearing (51100 Slim)', idMm: 10, odMm: 24, wMm: 9, notes: 'Thrust ball bearing 1 arah seri 51100. Bore(d)=10 × D=24 × Tinggi(T)=9 mm.' },
  { code: '51102', family: 'Thrust Ball Bearing (51100 Slim)', idMm: 15, odMm: 28, wMm: 9, notes: 'Thrust ball bearing 1 arah seri 51102. Bore(d)=15 × D=28 × Tinggi(T)=9 mm.' },
  { code: '51104', family: 'Thrust Ball Bearing (51100 Slim)', idMm: 20, odMm: 35, wMm: 10, notes: 'Thrust ball bearing 1 arah seri 51104. Bore(d)=20 × D=35 × Tinggi(T)=10 mm.' },
  { code: '51105', family: 'Thrust Ball Bearing (51100 Slim)', idMm: 25, odMm: 42, wMm: 11, notes: 'Thrust ball bearing 1 arah seri 51105. Bore(d)=25 × D=42 × Tinggi(T)=11 mm.' },
  { code: '51106', family: 'Thrust Ball Bearing (51100 Slim)', idMm: 30, odMm: 47, wMm: 11, notes: 'Thrust ball bearing 1 arah seri 51106. Bore(d)=30 × D=47 × Tinggi(T)=11 mm.' },
  { code: '51108', family: 'Thrust Ball Bearing (51100 Slim)', idMm: 40, odMm: 60, wMm: 13, notes: 'Thrust ball bearing 1 arah seri 51108. Bore(d)=40 × D=60 × Tinggi(T)=13 mm.' },
  { code: '51110', family: 'Thrust Ball Bearing (51100 Slim)', idMm: 50, odMm: 70, wMm: 14, notes: 'Thrust ball bearing 1 arah seri 51110. Bore(d)=50 × D=70 × Tinggi(T)=14 mm.' },

  { code: '51200', family: 'Thrust Ball Bearing (51200 Medium)', idMm: 10, odMm: 26, wMm: 11, notes: 'Thrust ball bearing beban sedang 51200. Bore(d)=10 × D=26 × Tinggi(T)=11 mm.' },
  { code: '51204', family: 'Thrust Ball Bearing (51200 Medium)', idMm: 20, odMm: 40, wMm: 14, notes: 'Thrust ball bearing beban sedang 51204. Bore(d)=20 × D=40 × Tinggi(T)=14 mm.' },
  { code: '51206', family: 'Thrust Ball Bearing (51200 Medium)', idMm: 30, odMm: 52, wMm: 16, notes: 'Thrust ball bearing beban sedang 51206. Bore(d)=30 × D=52 × Tinggi(T)=16 mm.' },
  { code: '51208', family: 'Thrust Ball Bearing (51200 Medium)', idMm: 40, odMm: 68, wMm: 19, notes: 'Thrust ball bearing beban sedang 51208. Bore(d)=40 × D=68 × Tinggi(T)=19 mm.' },
  { code: '51210', family: 'Thrust Ball Bearing (51200 Medium)', idMm: 50, odMm: 78, wMm: 22, notes: 'Thrust ball bearing beban sedang 51210. Bore(d)=50 × D=78 × Tinggi(T)=22 mm.' },

  // Tapered Roller Bearings (30200 & 32000)
  { code: '30204', family: 'Tapered Roller Bearing (30200)', idMm: 20, odMm: 47, wMm: 15.25, notes: 'Tapered roller bearing (conical) 30204. d=20 × D=47 × T(total)=15.25 mm (B=14 mm).' },
  { code: '30205', family: 'Tapered Roller Bearing (30200)', idMm: 25, odMm: 52, wMm: 16.25, notes: 'Tapered roller bearing (conical) 30205. d=25 × D=52 × T(total)=16.25 mm (B=15 mm).' },
  { code: '30206', family: 'Tapered Roller Bearing (30200)', idMm: 30, odMm: 62, wMm: 17.25, notes: 'Tapered roller bearing (conical) 30206. d=30 × D=62 × T(total)=17.25 mm (B=16 mm).' },

  { code: '32004', family: 'Tapered Roller Bearing (32000)', idMm: 20, odMm: 42, wMm: 15, notes: 'Tapered roller bearing kompak 32004. d=20 × D=42 × T(total)=15 mm.' },
  { code: '32005', family: 'Tapered Roller Bearing (32000)', idMm: 25, odMm: 47, wMm: 15, notes: 'Tapered roller bearing kompak 32005. d=25 × D=47 × T(total)=15 mm.' },
  { code: '32006', family: 'Tapered Roller Bearing (32000)', idMm: 30, odMm: 55, wMm: 17, notes: 'Tapered roller bearing kompak 32006. d=30 × D=55 × T(total)=17 mm.' },

  // Cylindrical & Spherical Roller Bearings
  { code: 'NU204', family: 'Cylindrical Roller Bearing (NU)', idMm: 20, odMm: 47, wMm: 14, notes: 'Cylindrical roller bearing NU204. d=20 × D=47 × B=14 mm.' },
  { code: 'NU205', family: 'Cylindrical Roller Bearing (NU)', idMm: 25, odMm: 52, wMm: 15, notes: 'Cylindrical roller bearing NU205. d=25 × D=52 × B=15 mm.' },
  { code: 'NU206', family: 'Cylindrical Roller Bearing (NU)', idMm: 30, odMm: 62, wMm: 16, notes: 'Cylindrical roller bearing NU206. d=30 × D=62 × B=16 mm.' },

  { code: '22205', family: 'Spherical Roller Bearing (22200)', idMm: 25, odMm: 52, wMm: 18, notes: 'Spherical roller bearing double-row 22205. d=25 × D=52 × B=18 mm.' },
  { code: '22208', family: 'Spherical Roller Bearing (22200)', idMm: 40, odMm: 80, wMm: 23, notes: 'Spherical roller bearing double-row 22208. d=40 × D=80 × B=23 mm.' },
];

const SEEDED_TIMESTAMP = '2026-12-25T00:00:00.000Z';

export const STANDARD_BEARING_REFS: SavedDimensionRef[] = CATALOG_SPECS.map((spec) => {
  const variant = detectBearingVariantFromText(`${spec.code} ${spec.family}`) || 'deep_groove';
  const variantMeta = getBearingVariantMeta(variant);
  return {
    id: `ref_std_bearing_${spec.code.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    partTypeId: 'bearing',
    partTypeName: variantMeta.label,
    queryKey: `${spec.idMm}x${spec.odMm}x${spec.wMm}`,
    orderSnapshot: ['ID', 'OD', 'W'],
    values: { ID: spec.idMm, OD: spec.odMm, W: spec.wMm },
    searchCodes: [spec.code],
    source: 'manual',
    referenceTitle: `${spec.code} — ${spec.family}`,
    notes: spec.notes,
    savedAt: SEEDED_TIMESTAMP,
  };
});
