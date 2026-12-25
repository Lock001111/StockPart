import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { formatSaldoId, formatTimestampId } from '../constants/defaults';
import type { ColorRule, Machine, SparePart } from '../types';
import {
  decodeBytesSmart,
  extractMachineCode,
  extractRelocationNote,
  normalizeKode,
  parseCsvLine,
  parseSaldo,
} from './codeParser';
import { extractZipTextEntries, getOdsCellColors, parseOdsColorMap } from './odsStyles';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 500);
}

function argb(hexNoHash: string): string {
  const clean = (hexNoHash || 'FFFFFF').replace('#', '').toUpperCase();
  return clean.length === 6 ? `FF${clean}` : clean;
}

function hexToRgbTuple(hexNoHash: string): [number, number, number] {
  const clean = (hexNoHash || 'FFFFFF').replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16) || 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) || 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) || 255;
  return [r, g, b];
}

function colorDist(a: string, b: string): number {
  const [ar, ag, ab] = hexToRgbTuple(a);
  const [br, bg, bb] = hexToRgbTuple(b);
  return Math.sqrt((ar - br) ** 2 + (ag - bg) ** 2 + (ab - bb) ** 2);
}

function cleanHex6(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  let c = String(raw).trim().replace('#', '').toUpperCase();
  if (!c) return undefined;
  if (c.length === 8) {
    if (c === '00000000') return undefined;
    c = c.slice(2);
  }
  return /^[0-9A-F]{6}$/.test(c) ? c : undefined;
}

function hexToHsl(hexNoHash: string): { h: number; s: number; l: number } {
  const [r255, g255, b255] = hexToRgbTuple(hexNoHash);
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return { h, s, l };
}

function isChromaticHex(hexNoHash: string | undefined): boolean {
  const c = cleanHex6(hexNoHash);
  if (!c) return false;
  const { s, l } = hexToHsl(c);
  return s >= 0.14 && l > 0.04 && l < 0.96;
}

function hueDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

/** Standard Excel OOXML theme base colors (indices 0-11) fallback when theme1.xml is absent */
const EXCEL_THEME_COLORS: Record<number, string> = {
  0: 'FFFFFF',
  1: '000000',
  2: 'E7E6E6',
  3: '44546A',
  4: '4472C4',
  5: 'ED7D31', // Orange
  6: 'A5A5A5',
  7: 'FFC000', // Yellow/Amber
  8: '5B9BD5', // Blue
  9: '70AD47', // Green
  10: '0563C1', // Hyperlink
  11: '954F72', // Followed hyperlink
};

/** Standard OOXML ECMA-376 §18.8.27 indexed color palette (used by Excel .xlsx/.xls) */
const EXCEL_INDEXED_COLORS: Record<number, string> = {
  0: '000000',
  1: 'FFFFFF',
  2: 'FF0000',
  3: '00FF00',
  4: '0000FF',
  5: 'FFFF00',
  6: 'FF00FF',
  7: '00FFFF',
  8: '000000',
  9: 'FFFFFF',
  10: 'FF0000',
  11: '00FF00',
  12: '0000FF',
  13: 'FFFF00',
  14: 'FF00FF',
  15: '00FFFF',
  16: '800000',
  17: '008000',
  18: '000080',
  19: '808000',
  20: '800080',
  21: '008080',
  22: 'C0C0C0',
  23: '808080',
  24: '9999FF',
  25: '993366',
  26: 'FFFFCC',
  27: 'CCFFFF',
  28: '660066',
  29: 'FF8080',
  30: '0066CC',
  31: 'CCCCFF',
  32: '000080',
  33: 'FF00FF',
  34: 'FFFF00',
  35: '00FFFF',
  36: '800080',
  37: '800000',
  38: '008080',
  39: '0000FF',
  40: '00CCFF',
  41: 'CCFFFF',
  42: 'CCFFCC',
  43: 'FFFF99',
  44: '99CCFF',
  45: 'FF99CC',
  46: 'CC99FF',
  47: 'FFCC99',
  48: '3366FF',
  49: '33CCCC',
  50: '99CC00',
  51: 'FFCC00',
  52: 'FF9900',
  53: 'FF6600',
  54: '666699',
  55: '969696',
  56: '003366',
  57: '339966',
  58: '003300',
  59: '333300',
  60: '993300',
  61: '993366',
  62: '333399',
  63: '333333',
  64: '000000',
};

interface XlsxPalettes {
  themeColors: Record<number, string>;
  indexedColors: Record<number, string>;
}

/**
 * Extract the exact workbook theme palette (xl/theme/theme1.xml) and custom
 * indexedColors (xl/styles.xml) so Office 2007/2010/2013/2024, LibreOffice,
 * WPS, and Google Sheets theme colors all resolve accurately.
 */
function parseXlsxPalettes(buffer: ArrayBuffer): XlsxPalettes {
  const themeColors: Record<number, string> = { ...EXCEL_THEME_COLORS };
  const indexedColors: Record<number, string> = { ...EXCEL_INDEXED_COLORS };
  try {
    const entries = extractZipTextEntries(buffer, ['xl/theme/theme1.xml', 'xl/styles.xml']);
    const parser = new DOMParser();

    const themeXml = entries.get('xl/theme/theme1.xml');
    if (themeXml) {
      const doc = parser.parseFromString(themeXml, 'application/xml');
      const order = [
        'lt1',
        'dk1',
        'lt2',
        'dk2',
        'accent1',
        'accent2',
        'accent3',
        'accent4',
        'accent5',
        'accent6',
        'hlink',
        'folHlink',
      ];
      const all = doc.getElementsByTagName('*');
      for (let i = 0; i < all.length; i++) {
        const el = all[i];
        const tag = el.localName || el.tagName.split(':').pop() || '';
        const idx = order.indexOf(tag);
        if (idx < 0) continue;
        // Find child srgbClr or sysClr
        for (let c = 0; c < el.children.length; c++) {
          const ch = el.children[c];
          const chTag = ch.localName || ch.tagName.split(':').pop() || '';
          if (chTag === 'srgbClr') {
            const hex = cleanHex6(ch.getAttribute('val'));
            if (hex) themeColors[idx] = hex;
          } else if (chTag === 'sysClr') {
            const hex = cleanHex6(ch.getAttribute('lastClr') || ch.getAttribute('val'));
            if (hex) themeColors[idx] = hex;
          }
        }
      }
    }

    const stylesXml = entries.get('xl/styles.xml');
    if (stylesXml) {
      const doc = parser.parseFromString(stylesXml, 'application/xml');
      const all = doc.getElementsByTagName('*');
      for (let i = 0; i < all.length; i++) {
        const el = all[i];
        const tag = el.localName || el.tagName.split(':').pop() || '';
        if (tag !== 'indexedColors') continue;
        let idx = 0;
        for (let c = 0; c < el.children.length; c++) {
          const ch = el.children[c];
          const chTag = ch.localName || ch.tagName.split(':').pop() || '';
          if (chTag !== 'rgbColor') continue;
          const hex = cleanHex6(ch.getAttribute('rgb'));
          if (hex) indexedColors[idx] = hex;
          idx++;
        }
        break;
      }
    }
  } catch {
    // Graceful fallback to standard OOXML tables
  }
  return { themeColors, indexedColors };
}

function applyExcelTint(hex6: string, tint: number | undefined): string {
  if (!tint || Math.abs(tint) < 0.01) return hex6;
  const [r, g, b] = hexToRgbTuple(hex6);
  const adj = (ch: number) =>
    tint > 0 ? Math.round(ch + (255 - ch) * tint) : Math.round(ch * (1 + tint));
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0').toUpperCase();
  return `${toHex(adj(r))}${toHex(adj(g))}${toHex(adj(b))}`;
}

function resolveExcelColorObject(
  color: Partial<ExcelJS.Color> | { argb?: string; rgb?: string; theme?: number; tint?: number; indexed?: number; auto?: boolean } | undefined,
  palettes?: XlsxPalettes,
): string | undefined {
  if (!color) return undefined;
  const anyColor = color as {
    argb?: string;
    rgb?: string;
    theme?: number;
    tint?: number;
    indexed?: number;
    auto?: boolean;
  };
  if (anyColor.auto) return undefined;
  const direct = cleanHex6(anyColor.argb || anyColor.rgb);
  if (direct) return direct;
  const themeTable = palettes?.themeColors || EXCEL_THEME_COLORS;
  const indexedTable = palettes?.indexedColors || EXCEL_INDEXED_COLORS;
  if (typeof anyColor.theme === 'number' && themeTable[anyColor.theme]) {
    return applyExcelTint(themeTable[anyColor.theme], anyColor.tint);
  }
  if (typeof anyColor.indexed === 'number' && indexedTable[anyColor.indexed]) {
    return indexedTable[anyColor.indexed];
  }
  return undefined;
}

function collectCellFontHex(
  cell: ExcelJS.Cell | undefined,
  row: ExcelJS.Row | undefined,
  col: ExcelJS.Column | undefined,
  palettes?: XlsxPalettes,
): { chromatic?: string; black?: string } {
  let black: string | undefined;
  const consider = (hex: string | undefined): string | undefined => {
    const clean = cleanHex6(hex);
    if (!clean || clean === 'FFFFFF') return undefined;
    if (isChromaticHex(clean)) return clean;
    if (!black && hexToHsl(clean).l < 0.85) black = clean;
    return undefined;
  };

  if (cell) {
    const direct = consider(resolveExcelColorObject(cell.font?.color, palettes));
    if (direct) return { chromatic: direct };

    // Also inspect ALL richText runs inside the cell (preferring a chromatic run over black)
    const val = cell.value as { richText?: { font?: { color?: Partial<ExcelJS.Color> } }[] } | null;
    if (val && typeof val === 'object' && Array.isArray(val.richText)) {
      for (const run of val.richText) {
        const rh = consider(resolveExcelColorObject(run.font?.color, palettes));
        if (rh) return { chromatic: rh };
      }
    }
  }

  const rowHit = consider(resolveExcelColorObject(row?.font?.color, palettes));
  if (rowHit) return { chromatic: rowHit };

  const colHit = consider(resolveExcelColorObject(col?.font?.color, palettes));
  if (colHit) return { chromatic: colHit };

  return { black };
}

/**
 * Perceptual HSL-aware color matcher so bright greens (#00FF00, #92D050),
 * dark greens (#274E13, #1E4620, #003300), yellows (#FFFF00), oranges (#FF9900),
 * blues (#0070C0, #00B0F0), purples (#800080, #FF00FF), and reds (#800000)
 * all match accurately instead of dropping out or turning black!
 */
function matchColorKeyFromFontHex(
  fontHex: string | undefined,
  rules: ColorRule[],
  allowNeutralBlack = true,
): string | null {
  const clean = cleanHex6(fontHex);
  if (!clean) return null;

  const { h, s, l } = hexToHsl(clean);
  if (l >= 0.96) return null; // Ignore white / near-white

  const findRule = (key: string) => rules.find((r) => r.key === key);

  // Neutral black / dark gray text
  if (l <= 0.04 || (s < 0.14 && l < 0.85)) {
    if (!allowNeutralBlack) return null;
    return findRule('empty')?.key || findRule('black')?.key || findRule('hitam')?.key || null;
  }

  // Chromatic color: never match against Hitam/Putih/neutral rules
  // 1. Check custom (non-default) user rules first if closely matched in RGB
  for (const r of rules) {
    if (r.isDefault) continue;
    const targetHex = cleanHex6(r.excelTextHex) || cleanHex6(r.swatchHex);
    if (!targetHex || !isChromaticHex(targetHex)) continue;
    if (colorDist(clean, targetHex) < 55) return r.key;
  }

  // 2. Perceptual hue bands aligned to spreadsheet palettes (Excel / Calc / Google Sheets)
  let bandKey: string;
  if (h < 15 || h >= 330) bandKey = 'red';
  else if (h < 37) bandKey = 'orange';
  else if (h < 72) bandKey = 'amber';
  else if (h <= 172) bandKey = 'new'; // Green (yellow-green #9BBB59/#92D050 to emerald #00B050/#339966)
  else if (h <= 252) bandKey = 'available'; // Blue (cyan-blue #00B0F0 to navy #000080)
  else bandKey = 'purple';

  const bandRule = findRule(bandKey);
  // Allow a custom chromatic rule to win if it is clearly closer in hue than the band rule
  let bestCustomKey: string | null = null;
  let bestCustomDist = 18;
  for (const r of rules) {
    if (r.isDefault) continue;
    const targetHex = cleanHex6(r.excelTextHex) || cleanHex6(r.swatchHex);
    if (!targetHex || !isChromaticHex(targetHex)) continue;
    const hd = hueDistance(h, hexToHsl(targetHex).h);
    if (hd < bestCustomDist) {
      bestCustomDist = hd;
      bestCustomKey = r.key;
    }
  }
  if (bestCustomKey) return bestCustomKey;
  if (bandRule) return bandRule.key;

  // 3. Fallback: nearest chromatic rule by hue distance
  let bestKey: string | null = null;
  let bestHueD = Infinity;
  for (const r of rules) {
    if (r.key === 'empty' || r.key === 'black' || r.key === 'white') continue;
    const targetHex = cleanHex6(r.excelTextHex) || cleanHex6(r.swatchHex);
    if (!targetHex || !isChromaticHex(targetHex)) continue;
    const hd = hueDistance(h, hexToHsl(targetHex).h);
    if (hd < bestHueD) {
      bestHueD = hd;
      bestKey = r.key;
    }
  }
  return bestKey;
}

function matchColorKeyFromHex(fillHex: string | undefined, rules: ColorRule[]): string | null {
  const clean = cleanHex6(fillHex);
  if (!clean) return null;
  const { s, l } = hexToHsl(clean);
  // Ignore white, near-white, and light-gray zebra stripes
  if (l >= 0.92 || s < 0.14) return null;
  return matchColorKeyFromFontHex(clean, rules, false);
}

export interface ExportOptions {
  parts: SparePart[];
  machines: Machine[];
  colorRules: ColorRule[];
  lastUpdatedAt: string;
  title: string;
  includeParts: boolean;
  includeMachines: boolean;
  maxPreviewNote?: string;
}

/** Generate styled 2-sheet Excel (.xlsx) preserving borders, fills, and text colors */
export async function exportToExcel(opts: ExportOptions): Promise<void> {
  const { parts, machines, colorRules, lastUpdatedAt, title, includeParts, includeMachines } = opts;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'GudangPart Offline';
  wb.created = new Date();

  const colorMap = new Map(colorRules.map((c) => [c.key, c]));
  const machineMap = new Map(machines.map((m) => [m.code, m]));

  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  };

  if (includeParts) {
    const ws = wb.addWorksheet('Stock Barang', {
      views: [{ state: 'frozen', ySplit: 3 }],
    });
    ws.columns = [
      { key: 'mesin', width: 10 },
      { key: 'kode', width: 18 },
      { key: 'gedung', width: 18 },
      { key: 'nama', width: 42 },
      { key: 'sat', width: 8 },
      { key: 'saldo', width: 12 },
      { key: 'lokasi', width: 22 },
      { key: 'status', width: 18 },
      { key: 'hashtag', width: 24 },
      { key: 'catatan', width: 38 },
    ];

    ws.mergeCells('A1:J1');
    const titleCell = ws.getCell('A1');
    titleCell.value = `${title} — Update Terakhir: ${formatTimestampId(lastUpdatedAt)}`;
    titleCell.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
    ws.getRow(1).height = 28;

    ws.mergeCells('A2:J2');
    const legendCell = ws.getCell('A2');
    legendCell.value =
      'Keterangan Warna: ' +
      colorRules
        .filter((c) => c.label.trim().length > 0)
        .map((c) => `${c.name}=${c.label}`)
        .join('  |  ');
    legendCell.font = { italic: true, size: 9, color: { argb: 'FF334155' } };
    legendCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    legendCell.alignment = { vertical: 'middle', horizontal: 'left' };
    ws.getRow(2).height = 18;

    const headers = [
      'MESIN',
      'KODE',
      'LOKASI GEDUNG',
      'NAMA BARANG',
      'SAT',
      'SALDO',
      'LOKASI RAK',
      'STATUS WARNA',
      'HASHTAG',
      'CATATAN',
    ];
    const headerRow = ws.addRow(headers);
    headerRow.height = 24;
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = thinBorder;
    });

    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      const m = machineMap.get(p.machineCode);
      const cr = colorMap.get(p.colorKey);
      const locText = p.relocationNote ? `${p.lokasi} (${p.relocationNote})` : p.lokasi;
      const row = ws.addRow([
        p.machineCode,
        p.kode,
        m?.location || '',
        p.namaBarang,
        p.satuan,
        p.saldo ?? p.saldoRaw,
        locText,
        cr ? cr.label || cr.name : p.colorKey,
        p.hashtags.map((h) => `#${h}`).join(' '),
        p.notes.map((n) => n.text).join(' | '),
      ]);

      const bgHexClean = cr ? cr.excelBgHex.replace('#', '').toUpperCase() : 'FFFFFF';
      const fg = cr ? argb(cr.excelTextHex) : 'FF0F172A';

      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        if (bgHexClean && bgHexClean !== 'FFFFFF') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(bgHexClean) } };
        } else if (i % 2 === 1) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
        }
        cell.font = {
          size: 9.5,
          color: { argb: fg },
          bold: colNumber === 1 || colNumber === 2 || colNumber === 6,
        };
        cell.border = thinBorder;
        cell.alignment = {
          vertical: 'middle',
          horizontal: colNumber === 6 ? 'right' : colNumber === 5 ? 'center' : 'left',
          wrapText: colNumber === 4 || colNumber === 10,
        };
      });
    }
  }

  if (includeMachines) {
    const ws = wb.addWorksheet('Daftar Mesin', {
      views: [{ state: 'frozen', ySplit: 2 }],
    });
    ws.columns = [
      { key: 'code', width: 14 },
      { key: 'name', width: 34 },
      { key: 'location', width: 22 },
      { key: 'category', width: 16 },
      { key: 'partCount', width: 14 },
      { key: 'hashtags', width: 24 },
      { key: 'notes', width: 36 },
    ];

    ws.mergeCells('A1:G1');
    const titleCell = ws.getCell('A1');
    titleCell.value = `Daftar Mesin — Terkait Stock Barang (${formatTimestampId(lastUpdatedAt)})`;
    titleCell.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
    ws.getRow(1).height = 26;

    const hRow = ws.addRow([
      'KODE MESIN',
      'NAMA MESIN',
      'LOKASI GEDUNG',
      'KATEGORI',
      'JUMLAH PART',
      'HASHTAG',
      'CATATAN',
    ]);
    hRow.height = 22;
    hRow.eachCell((cell) => {
      cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = thinBorder;
    });

    const countByMachine = new Map<string, number>();
    for (const p of parts) {
      countByMachine.set(p.machineCode, (countByMachine.get(p.machineCode) || 0) + 1);
    }

    machines.forEach((m, idx) => {
      const row = ws.addRow([
        m.code,
        m.name,
        m.location,
        m.category,
        countByMachine.get(m.code) || 0,
        m.hashtags.map((h) => `#${h}`).join(' '),
        m.notes,
      ]);
      const bg = idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC';
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
        cell.font = { size: 9.5, color: { argb: 'FF0F172A' }, bold: colNumber === 1 };
        cell.border = thinBorder;
        cell.alignment = {
          vertical: 'middle',
          horizontal: colNumber === 5 ? 'right' : 'left',
        };
      });
    });
  }

  const buffer = await wb.xlsx.writeBuffer();
  const stamp = new Date().toISOString().slice(0, 10);
  triggerDownload(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `GudangPart_${stamp}.xlsx`,
  );
}

/** Generate styled PDF with header, footer, page numbers, and row colors */
export function exportToPdf(opts: ExportOptions): void {
  const { parts, machines, colorRules, lastUpdatedAt, title, includeParts, includeMachines } = opts;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const colorMap = new Map(colorRules.map((c) => [c.key, c]));
  const machineMap = new Map(machines.map((m) => [m.code, m]));

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const printedStr = formatTimestampId(new Date().toISOString());
  const updatedStr = formatTimestampId(lastUpdatedAt);

  const drawChrome = (subtitle: string) => {
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, pageWidth, 16, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text(`${title} — ${subtitle}`, 12, 7.5);
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.text(`Update Data Terakhir: ${updatedStr}  ·  Dicetak: ${printedStr}`, 12, 12.5);

    doc.setDrawColor(203, 213, 225);
    doc.line(10, pageHeight - 10, pageWidth - 10, pageHeight - 10);
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(7.5);
    doc.text('GudangPart Offline · Laporan Inventaris Sparepart Gudang', 12, pageHeight - 5.5);
    const pageInfo = `Halaman ${doc.getNumberOfPages()}`;
    doc.text(pageInfo, pageWidth - 12, pageHeight - 5.5, { align: 'right' });
  };

  let started = false;

  if (includeParts) {
    started = true;
    const rows = parts.map((p) => {
      const m = machineMap.get(p.machineCode);
      const cr = colorMap.get(p.colorKey);
      return [
        p.kode,
        p.machineCode,
        m?.location || '-',
        p.namaBarang || '-',
        p.satuan || '-',
        formatSaldoId(p.saldo, p.saldoRaw),
        p.relocationNote ? `${p.lokasi} (${p.relocationNote})` : p.lokasi || '-',
        cr ? cr.label || cr.name : p.colorKey,
        p.hashtags.map((h) => `#${h}`).join(' '),
      ];
    });

    autoTable(doc, {
      startY: 21,
      margin: { top: 21, bottom: 14, left: 10, right: 10 },
      head: [['KODE', 'MESIN', 'GEDUNG', 'NAMA BARANG', 'SAT', 'SALDO', 'LOKASI RAK', 'STATUS', 'HASHTAG']],
      body: rows,
      theme: 'grid',
      styles: {
        fontSize: 7,
        cellPadding: 1.6,
        lineColor: [203, 213, 225],
        lineWidth: 0.15,
        textColor: [15, 23, 42],
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [29, 78, 216],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.2,
      },
      columnStyles: {
        0: { cellWidth: 26, fontStyle: 'bold' },
        1: { cellWidth: 16 },
        2: { cellWidth: 24 },
        3: { cellWidth: 78 },
        4: { cellWidth: 12, halign: 'center' },
        5: { cellWidth: 16, halign: 'right', fontStyle: 'bold' },
        6: { cellWidth: 42 },
        7: { cellWidth: 28 },
        8: { cellWidth: 35 },
      },
      didParseCell: (data) => {
        if (data.section === 'body') {
          const part = parts[data.row.index];
          const cr = part ? colorMap.get(part.colorKey) : undefined;
          if (cr) {
            const bgClean = cr.excelBgHex.replace('#', '').toUpperCase();
            if (bgClean && bgClean !== 'FFFFFF') {
              data.cell.styles.fillColor = hexToRgbTuple(bgClean);
            }
            data.cell.styles.textColor = hexToRgbTuple(cr.excelTextHex);
          }
        }
      },
      didDrawPage: () => {
        drawChrome('Stock Barang');
      },
    });
  }

  if (includeMachines) {
    if (started) doc.addPage();
    const countMap = new Map<string, number>();
    for (const p of parts) {
      countMap.set(p.machineCode, (countMap.get(p.machineCode) || 0) + 1);
    }

    autoTable(doc, {
      startY: 21,
      margin: { top: 21, bottom: 14, left: 10, right: 10 },
      head: [['KODE MESIN', 'NAMA MESIN', 'LOKASI GEDUNG', 'KATEGORI', 'JML PART', 'HASHTAG', 'CATATAN']],
      body: machines.map((m) => [
        m.code,
        m.name,
        m.location || '-',
        m.category || '-',
        String(countMap.get(m.code) || 0),
        m.hashtags.map((h) => `#${h}`).join(' '),
        m.notes || '-',
      ]),
      theme: 'grid',
      styles: {
        fontSize: 7.5,
        cellPadding: 2,
        lineColor: [203, 213, 225],
        lineWidth: 0.15,
      },
      headStyles: {
        fillColor: [29, 78, 216],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        4: { halign: 'right' },
      },
      didDrawPage: () => {
        drawChrome('Daftar Mesin');
      },
    });
  }

  const stamp = new Date().toISOString().slice(0, 10);
  doc.save(`GudangPart_${stamp}.pdf`);
}

export interface ParsedImportFile {
  sourceLabel: string;
  parts: SparePart[];
  machines: Machine[];
}

/** Import either a 2-sheet .xlsx (reading cell fill colors too!) or a .csv (UTF-8 / Windows-1252) */
export async function parseImportFile(
  file: File,
  colorRules: ColorRule[],
): Promise<ParsedImportFile> {
  const lower = file.name.toLowerCase();
  const nowIso = new Date().toISOString();

  if (lower.endsWith('.xlsx') || lower.endsWith('.xlsm')) {
    const buf = await file.arrayBuffer();
    const palettes = parseXlsxPalettes(buf);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);

    const stockWs =
      wb.worksheets.find((w) => w.name.toLowerCase().includes('stock')) || wb.worksheets[0];
    const machWs = wb.worksheets.find((w) => w.name.toLowerCase().includes('mesin'));

    const machinesMap = new Map<string, Machine>();

    if (machWs) {
      let headerRowIdx = 1;
      for (let r = 1; r <= Math.min(5, machWs.rowCount); r++) {
        const joined = machWs.getRow(r).values;
        const txt = Array.isArray(joined) ? joined.join(' ').toLowerCase() : '';
        if (txt.includes('kode')) {
          headerRowIdx = r;
          break;
        }
      }
      const hdr = machWs.getRow(headerRowIdx);
      const colIndex = (names: string[]): number => {
        for (let c = 1; c <= hdr.cellCount; c++) {
          const val = String(hdr.getCell(c).text || '').toLowerCase();
          if (names.some((n) => val.includes(n))) return c;
        }
        return -1;
      };
      const cCode = colIndex(['kode']);
      const cName = colIndex(['nama']);
      const cLoc = colIndex(['gedung', 'lokasi']);
      const cCat = colIndex(['kategori']);
      const cTag = colIndex(['hashtag', 'tag']);
      const cNote = colIndex(['catatan', 'note']);

      for (let r = headerRowIdx + 1; r <= machWs.rowCount; r++) {
        const row = machWs.getRow(r);
        const code = normalizeKode(String(cCode > 0 ? row.getCell(cCode).text : row.getCell(1).text || '')).toUpperCase();
        if (!code) continue;
        const isLetter = /^[A-Z]/.test(code);
        machinesMap.set(code, {
          code,
          isLetterPrefixed: isLetter,
          prefixLetter: isLetter ? code.match(/^[A-Z]+/)?.[0] : undefined,
          name: cName > 0 ? String(row.getCell(cName).text || '').trim() : `Mesin ${code}`,
          location: cLoc > 0 ? String(row.getCell(cLoc).text || '').trim() : '',
          category: cCat > 0 ? String(row.getCell(cCat).text || '').trim() : 'Umum',
          hashtags:
            cTag > 0
              ? String(row.getCell(cTag).text || '')
                  .split(/[\s,;]+/)
                  .map((t) => t.replace(/^#/, '').trim())
                  .filter(Boolean)
              : [],
          notes: cNote > 0 ? String(row.getCell(cNote).text || '').trim() : '',
          updatedAt: nowIso,
        });
      }
    }

    const parts: SparePart[] = [];
    if (stockWs) {
      let headerRowIdx = 1;
      let fallbackHeaderIdx = -1;
      for (let r = 1; r <= Math.min(12, stockWs.rowCount); r++) {
        const vals = stockWs.getRow(r).values;
        const txt = Array.isArray(vals) ? vals.join(' ').toLowerCase() : '';
        const hasKode = /\bkode\b/.test(txt);
        const hasOther =
          txt.includes('nama') ||
          txt.includes('saldo') ||
          txt.includes('stok') ||
          txt.includes('sat') ||
          txt.includes('lokasi');
        if (hasKode && hasOther) {
          headerRowIdx = r;
          fallbackHeaderIdx = -1;
          break;
        }
        if (hasKode && fallbackHeaderIdx < 0 && !/^\s*subkode\s*$/.test(txt)) {
          fallbackHeaderIdx = r;
        }
      }
      if (fallbackHeaderIdx > 0) headerRowIdx = fallbackHeaderIdx;
      const hdr = stockWs.getRow(headerRowIdx);
      const findCol = (keys: string[], excludeKeys: string[] = []): number => {
        for (let c = 1; c <= hdr.cellCount; c++) {
          const t = String(hdr.getCell(c).text || '').toLowerCase().trim();
          if (!t) continue;
          if (excludeKeys.some((ek) => t.includes(ek))) continue;
          if (keys.some((k) => t.includes(k))) return c;
        }
        return -1;
      };
      const cKode =
        findCol(['kode barang', 'kode part', 'kode sparepart']) > 0
          ? findCol(['kode barang', 'kode part', 'kode sparepart'])
          : findCol(['kode'], ['kode mesin']);
      const cNama = findCol(['nama']);
      const cSat = findCol(['sat']);
      const cSaldo = findCol(['saldo', 'stok']);
      const cLok = findCol(['lokasi rak', 'lokasi'], ['gedung']);
      const cKat = findCol(['kategori']);
      const cStatus = findCol(['status', 'warna']);
      const cTag = findCol(['hashtag', 'tag']);
      const cNote = findCol(['catatan', 'note']);

      let section: 'SPAREPART' | 'SUBKODE' = 'SPAREPART';

      for (let r = headerRowIdx + 1; r <= stockWs.rowCount; r++) {
        const row = stockWs.getRow(r);
        const kodeRaw = String((cKode > 0 ? row.getCell(cKode) : row.getCell(1)).text || '').trim();
        if (!kodeRaw) continue;
        const kodeUpper = kodeRaw.toUpperCase();
        if (kodeUpper === 'SUBKODE') {
          section = 'SUBKODE';
          continue;
        }
        if (kodeUpper === 'SPAREPART') {
          section = 'SPAREPART';
          continue;
        }
        if (kodeUpper === 'KODE') continue;

        const kode = normalizeKode(kodeRaw);
        const link = extractMachineCode(kode, section);
        const namaBarang = cNama > 0 ? String(row.getCell(cNama).text || '').trim() : '';
        const satuan = cSat > 0 ? String(row.getCell(cSat).text || '').trim() : '';
        const saldoRaw = cSaldo > 0 ? String(row.getCell(cSaldo).text || '').trim() : '';
        const saldo = parseSaldo(saldoRaw);
        const lokRaw = cLok > 0 ? String(row.getCell(cLok).text || '').trim() : '';
        const { lokasi, relocationNote } = extractRelocationNote(lokRaw);

        // Scan priority columns (Kode -> Nama -> Saldo -> Satuan -> Lokasi) without short-circuiting on black!
        const candidateCols = Array.from(
          new Set([cKode > 0 ? cKode : 1, cNama, cSaldo, cSat, cLok].filter((c) => c > 0)),
        );
        let chromaticFontHex: string | undefined;
        let explicitBlackHex: string | undefined;
        let chromaticFillHex: string | undefined;

        for (const colIdx of candidateCols) {
          const cell = row.getCell(colIdx);
          const colObj = stockWs.getColumn(colIdx);
          const hit = collectCellFontHex(cell, row, colObj, palettes);
          if (hit.chromatic && !chromaticFontHex) {
            chromaticFontHex = hit.chromatic;
            break;
          }
          if (hit.black && !explicitBlackHex && (colIdx === (cKode > 0 ? cKode : 1) || colIdx === cNama)) {
            explicitBlackHex = hit.black;
          }
        }

        if (!chromaticFontHex) {
          const fillCols = Array.from(new Set([cKode > 0 ? cKode : 1, cNama].filter((c) => c > 0)));
          for (const colIdx of fillCols) {
            const fill = row.getCell(colIdx).fill as ExcelJS.FillPattern | undefined;
            const fgHex =
              fill?.pattern === 'solid' ? resolveExcelColorObject(fill.fgColor, palettes) : undefined;
            if (fgHex && isChromaticHex(fgHex)) {
              chromaticFillHex = fgHex;
              break;
            }
          }
        }

        let colorKey =
          matchColorKeyFromFontHex(chromaticFontHex, colorRules, false) ||
          matchColorKeyFromHex(chromaticFillHex, colorRules);

        if (!colorKey && cStatus > 0) {
          const stText = String(row.getCell(cStatus).text || '').toLowerCase();
          if (stText.trim()) {
            const matchedRule = colorRules.find(
              (cr) =>
                (cr.label && stText.includes(cr.label.toLowerCase())) ||
                stText.includes(cr.name.toLowerCase()) ||
                stText === cr.key,
            );
            if (matchedRule) colorKey = matchedRule.key;
          }
        }
        if (!colorKey && explicitBlackHex) {
          colorKey = matchColorKeyFromFontHex(explicitBlackHex, colorRules, true);
        }
        if (!colorKey) {
          colorKey = saldo !== null && saldo > 0 ? 'available' : 'empty';
        }

        if (!machinesMap.has(link.machineCode)) {
          machinesMap.set(link.machineCode, {
            code: link.machineCode,
            isLetterPrefixed: link.isLetterPrefixed,
            prefixLetter: link.prefixLetter,
            name: link.isLetterPrefixed
              ? `Unit Subkode ${link.machineCode}`
              : `Mesin ${link.machineCode}`,
            location: '',
            category: section,
            hashtags: [],
            notes: '',
            updatedAt: nowIso,
          });
        }

        const noteText = cNote > 0 ? String(row.getCell(cNote).text || '').trim() : '';
        parts.push({
          id: `${kode}_${r}`,
          kode,
          section,
          machineCode: link.machineCode,
          isLetterPrefixed: link.isLetterPrefixed,
          namaBarang,
          satuan,
          saldo,
          saldoRaw,
          lokasi,
          relocationNote: relocationNote || undefined,
          kategori: cKat > 0 ? String(row.getCell(cKat).text || '').trim() || section : section,
          colorKey,
          hashtags:
            cTag > 0
              ? String(row.getCell(cTag).text || '')
                  .split(/[\s,;]+/)
                  .map((t) => t.replace(/^#/, '').trim())
                  .filter(Boolean)
              : [],
          notes: noteText
            ? noteText.split('|').map((txt, idx) => ({
                id: `imp_${r}_${idx}`,
                text: txt.trim(),
                createdAt: nowIso,
              }))
            : [],
          updatedAt: nowIso,
        });
      }
    }

    return {
      sourceLabel: file.name,
      parts,
      machines: Array.from(machinesMap.values()).sort((a, b) =>
        a.code.localeCompare(b.code, 'id', { numeric: true }),
      ),
    };
  }

  // .xls, .ods, .tsv import via SheetJS (offline) + direct XML style reader for .ods
  if (lower.endsWith('.xls') || lower.endsWith('.ods') || lower.endsWith('.tsv')) {
    const buf = await file.arrayBuffer();
    const isOds = lower.endsWith('.ods');
    const odsColorMap = isOds ? parseOdsColorMap(buf) : null;
    const wb = XLSX.read(buf, { type: 'array', cellStyles: true });
    const stockName =
      wb.SheetNames.find((n) => n.toLowerCase().includes('stock')) || wb.SheetNames[0];
    const machName = wb.SheetNames.find((n) => n.toLowerCase().includes('mesin'));
    const machinesMap = new Map<string, Machine>();

    if (machName && wb.Sheets[machName]) {
      const mRows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[machName], { header: 1, defval: '' });
      let headerIdx = 0;
      for (let r = 0; r < Math.min(5, mRows.length); r++) {
        if ((mRows[r] || []).join(' ').toLowerCase().includes('kode')) {
          headerIdx = r;
          break;
        }
      }
      const hdr = (mRows[headerIdx] || []).map((v) => String(v).toLowerCase());
      const fIdx = (keys: string[]) => hdr.findIndex((t) => keys.some((k) => t.includes(k)));
      const cCode = fIdx(['kode']);
      const cName = fIdx(['nama']);
      const cLoc = fIdx(['gedung', 'lokasi']);
      const cCat = fIdx(['kategori']);
      const cTag = fIdx(['hashtag', 'tag']);
      const cNote = fIdx(['catatan', 'note']);

      for (let r = headerIdx + 1; r < mRows.length; r++) {
        const row = mRows[r] || [];
        const code = normalizeKode(String(cCode >= 0 ? row[cCode] : row[0] || '')).toUpperCase();
        if (!code) continue;
        const isLetter = /^[A-Z]/.test(code);
        machinesMap.set(code, {
          code,
          isLetterPrefixed: isLetter,
          prefixLetter: isLetter ? code.match(/^[A-Z]+/)?.[0] : undefined,
          name: cName >= 0 ? String(row[cName] || '').trim() : `Mesin ${code}`,
          location: cLoc >= 0 ? String(row[cLoc] || '').trim() : '',
          category: cCat >= 0 ? String(row[cCat] || '').trim() || 'SPAREPART' : 'SPAREPART',
          hashtags:
            cTag >= 0
              ? String(row[cTag] || '')
                  .split(/[\s,;]+/)
                  .map((t) => t.replace(/^#/, '').trim())
                  .filter(Boolean)
              : [],
          notes: cNote >= 0 ? String(row[cNote] || '').trim() : '',
          updatedAt: nowIso,
        });
      }
    }

    const parts: SparePart[] = [];
    if (stockName && wb.Sheets[stockName]) {
      const ws = wb.Sheets[stockName];
      const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
      let headerIdx = 0;
      let fallbackHeaderIdx = -1;
      for (let r = 0; r < Math.min(12, rows.length); r++) {
        const txt = (rows[r] || []).join(' ').toLowerCase();
        const hasKode = /\bkode\b/.test(txt);
        const hasOther =
          txt.includes('nama') ||
          txt.includes('saldo') ||
          txt.includes('stok') ||
          txt.includes('sat') ||
          txt.includes('lokasi');
        if (hasKode && hasOther) {
          headerIdx = r;
          fallbackHeaderIdx = -1;
          break;
        }
        if (hasKode && fallbackHeaderIdx < 0 && !/^\s*subkode\s*$/.test(txt)) {
          fallbackHeaderIdx = r;
        }
      }
      if (fallbackHeaderIdx >= 0) headerIdx = fallbackHeaderIdx;
      const hdr = (rows[headerIdx] || []).map((v) => String(v).toLowerCase().trim());
      const fIdx = (keys: string[], excludeKeys: string[] = []) =>
        hdr.findIndex(
          (t) =>
            t &&
            !excludeKeys.some((ek) => t.includes(ek)) &&
            keys.some((k) => t.includes(k)),
        );
      const cKodeSpecific = fIdx(['kode barang', 'kode part', 'kode sparepart']);
      const cKode = cKodeSpecific >= 0 ? cKodeSpecific : fIdx(['kode'], ['kode mesin']);
      const cNama = fIdx(['nama']);
      const cSat = fIdx(['sat']);
      const cSaldo = fIdx(['saldo', 'stok']);
      const cLok = fIdx(['lokasi rak', 'lokasi'], ['gedung']);
      const cKat = fIdx(['kategori']);
      const cStatus = fIdx(['status', 'warna']);
      const cTag = fIdx(['hashtag', 'tag']);
      const cNote = fIdx(['catatan', 'note']);

      // Account for SheetJS !ref offset so rows[r][c] maps to exact absolute (row0, col0) in ODS/XLS
      const refRange = ws['!ref']
        ? XLSX.utils.decode_range(ws['!ref'])
        : { s: { r: 0, c: 0 }, e: { r: 0, c: 0 } };

      let section: 'SPAREPART' | 'SUBKODE' = 'SPAREPART';
      for (let r = headerIdx + 1; r < rows.length; r++) {
        const row = rows[r] || [];
        const offset = cKode >= 0 ? cKode : String(row[0] || '').trim() === '' && row.length > 1 ? 1 : 0;
        const kodeRaw = String(row[offset] || '').trim();
        if (!kodeRaw) continue;
        const kodeUpper = kodeRaw.toUpperCase();
        if (kodeUpper === 'SUBKODE') {
          section = 'SUBKODE';
          continue;
        }
        if (kodeUpper === 'SPAREPART') {
          section = 'SPAREPART';
          continue;
        }
        if (kodeUpper === 'KODE') continue;

        const kode = normalizeKode(kodeRaw);
        const link = extractMachineCode(kode, section);
        const namaBarang = String((cNama >= 0 ? row[cNama] : row[offset + 1]) || '').trim();
        const satuan = String((cSat >= 0 ? row[cSat] : row[offset + 2]) || '').trim();
        const saldoRaw = String((cSaldo >= 0 ? row[cSaldo] : row[offset + 3]) || '').trim();
        const lokRaw = String((cLok >= 0 ? row[cLok] : row[offset + 4]) || '').trim();
        const saldo = parseSaldo(saldoRaw);
        const { lokasi, relocationNote } = extractRelocationNote(lokRaw);

        // Read font & background colors using exact absolute sheet coordinates (refRange.s.r + r, refRange.s.c + c)
        // Scan priority columns without short-circuiting on black text!
        const namaCol = cNama >= 0 ? cNama : offset + 1;
        const satCol = cSat >= 0 ? cSat : offset + 2;
        const saldoCol = cSaldo >= 0 ? cSaldo : offset + 3;
        const lokCol = cLok >= 0 ? cLok : offset + 4;
        const absR = refRange.s.r + r;
        const candidateCols = Array.from(
          new Set([offset, namaCol, saldoCol, satCol, lokCol].filter((c) => c >= 0)),
        );

        let chromaticFontHex: string | undefined;
        let explicitBlackHex: string | undefined;
        let chromaticFillHex: string | undefined;

        for (const cIdx of candidateCols) {
          const absC = refRange.s.c + cIdx;
          let cellFontHex: string | undefined;
          let cellBgHex: string | undefined;

          if (isOds) {
            const odsC = getOdsCellColors(odsColorMap, stockName, absR, absC);
            cellFontHex = odsC?.fontHex;
            cellBgHex = odsC?.bgHex;
          }

          if (!cellFontHex || !cellBgHex) {
            const cellAddr = XLSX.utils.encode_cell({ r: absR, c: absC });
            const sheetCell = ws[cellAddr] as
              | {
                  s?: {
                    font?: { color?: { rgb?: string; theme?: number; tint?: number; indexed?: number; auto?: boolean } };
                    fgColor?: { rgb?: string; theme?: number; tint?: number; indexed?: number; auto?: boolean };
                    bgColor?: { rgb?: string; theme?: number; tint?: number; indexed?: number; auto?: boolean };
                  };
                }
              | undefined;
            if (!cellFontHex) cellFontHex = resolveExcelColorObject(sheetCell?.s?.font?.color);
            if (!cellBgHex) {
              cellBgHex =
                resolveExcelColorObject(sheetCell?.s?.fgColor) ||
                resolveExcelColorObject(sheetCell?.s?.bgColor);
            }
          }

          if (cellFontHex && isChromaticHex(cellFontHex)) {
            chromaticFontHex = cleanHex6(cellFontHex);
            break;
          }
          if (cellFontHex && !explicitBlackHex && (cIdx === offset || cIdx === namaCol)) {
            const clean = cleanHex6(cellFontHex);
            if (clean && hexToHsl(clean).l < 0.85) explicitBlackHex = clean;
          }
          if (cellBgHex && !chromaticFillHex && isChromaticHex(cellBgHex) && (cIdx === offset || cIdx === namaCol)) {
            chromaticFillHex = cleanHex6(cellBgHex);
          }
        }

        let colorKey =
          matchColorKeyFromFontHex(chromaticFontHex, colorRules, false) ||
          matchColorKeyFromHex(chromaticFillHex, colorRules);

        if (!colorKey && cStatus >= 0) {
          const stText = String(row[cStatus] || '').toLowerCase();
          if (stText.trim()) {
            const matchedRule = colorRules.find(
              (cr) =>
                (cr.label && stText.includes(cr.label.toLowerCase())) ||
                stText.includes(cr.name.toLowerCase()) ||
                stText === cr.key,
            );
            if (matchedRule) colorKey = matchedRule.key;
          }
        }
        if (!colorKey && explicitBlackHex) {
          colorKey = matchColorKeyFromFontHex(explicitBlackHex, colorRules, true);
        }
        if (!colorKey) {
          colorKey = saldo !== null && saldo > 0 ? 'available' : 'empty';
        }

        if (!machinesMap.has(link.machineCode)) {
          machinesMap.set(link.machineCode, {
            code: link.machineCode,
            isLetterPrefixed: link.isLetterPrefixed,
            prefixLetter: link.prefixLetter,
            name: link.isLetterPrefixed
              ? `Unit Subkode ${link.machineCode}`
              : `Mesin ${link.machineCode}`,
            location: '',
            category: section,
            hashtags: [],
            notes: '',
            updatedAt: nowIso,
          });
        }

        const noteText = cNote >= 0 ? String(row[cNote] || '').trim() : '';
        parts.push({
          id: `${kode}_${r}`,
          kode,
          section,
          machineCode: link.machineCode,
          isLetterPrefixed: link.isLetterPrefixed,
          namaBarang,
          satuan,
          saldo,
          saldoRaw,
          lokasi,
          relocationNote: relocationNote || undefined,
          kategori: cKat >= 0 ? String(row[cKat] || '').trim() || section : section,
          colorKey,
          hashtags:
            cTag >= 0
              ? String(row[cTag] || '')
                  .split(/[\s,;]+/)
                  .map((t) => t.replace(/^#/, '').trim())
                  .filter(Boolean)
              : [],
          notes: noteText
            ? noteText.split('|').map((txt, idx) => ({
                id: `imp_${r}_${idx}`,
                text: txt.trim(),
                createdAt: nowIso,
              }))
            : [],
          updatedAt: nowIso,
        });
      }
    }

    return {
      sourceLabel: file.name,
      parts,
      machines: Array.from(machinesMap.values()).sort((a, b) =>
        a.code.localeCompare(b.code, 'id', { numeric: true }),
      ),
    };
  }

  // CSV Import (UTF-8 / Windows-1252 fallback + handles leading empty Excel column)
  const buf = await file.arrayBuffer();
  const text = decodeBytesSmart(buf);
  const lines = text.split(/\r?\n/);
  const parts: SparePart[] = [];
  const machinesMap = new Map<string, Machine>();
  let section: 'SPAREPART' | 'SUBKODE' = 'SPAREPART';

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    if (!rawLine || !rawLine.trim()) continue;
    const cols = parseCsvLine(rawLine, 10).map((c) => (c || '').trim());
    // Handle leading blank column A (like the original attached CSV)
    const offset = cols[0] === '' && cols.length > 1 ? 1 : 0;
    const c0 = cols[offset] || '';
    if (!c0) continue;
    if (c0.toUpperCase() === 'SPAREPART' || c0.toUpperCase() === 'SUBKODE') {
      section = c0.toUpperCase() === 'SUBKODE' ? 'SUBKODE' : 'SPAREPART';
      continue;
    }
    if (c0.toUpperCase() === 'KODE') continue;

    const kode = normalizeKode(c0);
    const namaBarang = cols[offset + 1] || '';
    const satuan = cols[offset + 2] || '';
    const saldoRaw = cols[offset + 3] || '';
    const lokRaw = cols[offset + 4] || '';
    const saldo = parseSaldo(saldoRaw);
    const { lokasi, relocationNote } = extractRelocationNote(lokRaw);
    const link = extractMachineCode(kode, section);

    if (!machinesMap.has(link.machineCode)) {
      machinesMap.set(link.machineCode, {
        code: link.machineCode,
        isLetterPrefixed: link.isLetterPrefixed,
        prefixLetter: link.prefixLetter,
        name: link.isLetterPrefixed
          ? `Unit Subkode ${link.machineCode}`
          : `Mesin ${link.machineCode}`,
        location: '',
        category: section === 'SUBKODE' ? 'Subkode' : 'Umum',
        hashtags: [],
        notes: '',
        updatedAt: nowIso,
      });
    }

    parts.push({
      id: `${kode}_${i}`,
      kode,
      section,
      machineCode: link.machineCode,
      isLetterPrefixed: link.isLetterPrefixed,
      namaBarang,
      satuan,
      saldo,
      saldoRaw,
      lokasi,
      relocationNote: relocationNote || undefined,
      kategori: section === 'SUBKODE' ? 'Subkode' : 'Sparepart',
      colorKey: saldo !== null && saldo > 0 ? 'available' : 'empty',
      hashtags: [],
      notes: [],
      updatedAt: nowIso,
    });
  }

  return {
    sourceLabel: file.name,
    parts,
    machines: Array.from(machinesMap.values()).sort((a, b) =>
      a.code.localeCompare(b.code, 'id', { numeric: true }),
    ),
  };
}
