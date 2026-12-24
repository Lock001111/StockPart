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
import { getOdsCellColors, parseOdsColorMap } from './odsStyles';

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

/** Standard Excel OOXML theme base colors (indices 0-9) for fallback color resolution */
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
};

/** Subset of legacy BIFF indexed palette colors commonly used for Excel font status colors */
const EXCEL_INDEXED_COLORS: Record<number, string> = {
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
  22: 'C0C0C0',
  23: '808080',
  44: '00CCFF',
  48: '3366FF',
  50: '339966',
  51: 'FFCC00',
  52: 'FF9900',
  53: 'FF6600',
  56: '333333',
  57: '008000',
  60: '993300',
  62: '333399',
  64: '000000',
};

function applyExcelTint(hex6: string, tint: number | undefined): string {
  if (!tint || Math.abs(tint) < 0.01) return hex6;
  const [r, g, b] = hexToRgbTuple(hex6);
  const adj = (ch: number) =>
    tint > 0
      ? Math.round(ch + (255 - ch) * tint)
      : Math.round(ch * (1 + tint));
  const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0').toUpperCase();
  return `${toHex(adj(r))}${toHex(adj(g))}${toHex(adj(b))}`;
}

function resolveExcelColorObject(color: Partial<ExcelJS.Color> | undefined): string | undefined {
  if (!color) return undefined;
  if (color.argb) {
    const c = String(color.argb).replace('#', '').toUpperCase();
    return c.length === 8 ? c.slice(2) : c;
  }
  const anyColor = color as { theme?: number; tint?: number; indexed?: number };
  if (typeof anyColor.theme === 'number' && EXCEL_THEME_COLORS[anyColor.theme]) {
    return applyExcelTint(EXCEL_THEME_COLORS[anyColor.theme], anyColor.tint);
  }
  if (typeof anyColor.indexed === 'number' && EXCEL_INDEXED_COLORS[anyColor.indexed]) {
    return EXCEL_INDEXED_COLORS[anyColor.indexed];
  }
  return undefined;
}

function extractCellFontHex(cell: ExcelJS.Cell | undefined): string | undefined {
  if (!cell) return undefined;
  const direct = resolveExcelColorObject(cell.font?.color);
  if (direct) return direct;
  // Also check richText runs inside the cell
  const val = cell.value as { richText?: { font?: { color?: Partial<ExcelJS.Color> } }[] } | null;
  if (val && typeof val === 'object' && Array.isArray(val.richText)) {
    for (const run of val.richText) {
      const rh = resolveExcelColorObject(run.font?.color);
      if (rh && rh !== 'FFFFFF') return rh;
    }
  }
  return undefined;
}

function matchColorKeyFromFontHex(fontHex: string | undefined, rules: ColorRule[]): string | null {
  if (!fontHex) return null;
  const clean = fontHex.replace(/^FF/i, '').replace('#', '').toUpperCase();
  if (!clean || clean === 'FFFFFF') return null;
  let bestKey: string | null = null;
  let bestD = 110;
  for (const r of rules) {
    const d1 = colorDist(clean, r.excelTextHex);
    const d2 = colorDist(clean, r.swatchHex);
    const d = Math.min(d1, d2);
    if (d < bestD) {
      bestD = d;
      bestKey = r.key;
    }
  }
  return bestKey;
}

function matchColorKeyFromHex(fillHex: string | undefined, rules: ColorRule[]): string | null {
  if (!fillHex) return null;
  const clean = fillHex.replace(/^FF/i, '').replace('#', '').toUpperCase();
  if (!clean || clean === 'FFFFFF') return null;
  let bestKey: string | null = null;
  let bestD = 85;
  for (const r of rules) {
    if (r.excelBgHex.toUpperCase() === 'FFFFFF') continue;
    const d = colorDist(clean, r.excelBgHex);
    if (d < bestD) {
      bestD = d;
      bestKey = r.key;
    }
  }
  return bestKey;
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

  if (lower.endsWith('.xlsx')) {
    const buf = await file.arrayBuffer();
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
      for (let r = 1; r <= Math.min(6, stockWs.rowCount); r++) {
        const vals = stockWs.getRow(r).values;
        const txt = Array.isArray(vals) ? vals.join(' ').toLowerCase() : '';
        if (txt.includes('kode') || txt.includes('subkode')) {
          headerRowIdx = r;
          break;
        }
      }
      const hdr = stockWs.getRow(headerRowIdx);
      const findCol = (keys: string[]): number => {
        for (let c = 1; c <= hdr.cellCount; c++) {
          const t = String(hdr.getCell(c).text || '').toLowerCase();
          if (keys.some((k) => t.includes(k))) return c;
        }
        return -1;
      };
      const cKode = findCol(['kode', 'subkode']);
      const cNama = findCol(['nama']);
      const cSat = findCol(['sat']);
      const cSaldo = findCol(['saldo', 'stok']);
      const cLok = findCol(['lokasi rak', 'lokasi']);
      const cKat = findCol(['kategori']);
      const cStatus = findCol(['status', 'warna']);
      const cTag = findCol(['hashtag', 'tag']);
      const cNote = findCol(['catatan', 'note']);

      let section: 'SPAREPART' | 'SUBKODE' = 'SPAREPART';

      for (let r = headerRowIdx + 1; r <= stockWs.rowCount; r++) {
        const row = stockWs.getRow(r);
        const kodeRaw = String((cKode > 0 ? row.getCell(cKode) : row.getCell(1)).text || '').trim();
        if (!kodeRaw) continue;
        if (kodeRaw.toUpperCase() === 'SUBKODE') {
          section = 'SUBKODE';
          continue;
        }
        if (kodeRaw.toUpperCase() === 'KODE' || kodeRaw.toUpperCase() === 'SPAREPART') continue;

        const kode = normalizeKode(kodeRaw);
        const link = extractMachineCode(kode, section);
        const namaBarang = cNama > 0 ? String(row.getCell(cNama).text || '').trim() : '';
        const satuan = cSat > 0 ? String(row.getCell(cSat).text || '').trim() : '';
        const saldoRaw = cSaldo > 0 ? String(row.getCell(cSaldo).text || '').trim() : '';
        const saldo = parseSaldo(saldoRaw);
        const lokRaw = cLok > 0 ? String(row.getCell(cLok).text || '').trim() : '';
        const { lokasi, relocationNote } = extractRelocationNote(lokRaw);

        // Prioritize Excel font color (argb, theme+tint, indexed, or richText runs), fallback to fill color
        const primaryCell = row.getCell(cKode > 0 ? cKode : 1);
        const namaCell = cNama > 0 ? row.getCell(cNama) : undefined;
        const fontHex = extractCellFontHex(primaryCell) || extractCellFontHex(namaCell);
        const fill = primaryCell.fill as ExcelJS.FillPattern | undefined;
        const fgHex = fill?.pattern === 'solid' ? resolveExcelColorObject(fill.fgColor) : undefined;
        let colorKey = matchColorKeyFromFontHex(fontHex, colorRules) || matchColorKeyFromHex(fgHex, colorRules);

        if (!colorKey && cStatus > 0) {
          const stText = String(row.getCell(cStatus).text || '').toLowerCase();
          const matchedRule = colorRules.find(
            (cr) =>
              (cr.label && stText.includes(cr.label.toLowerCase())) ||
              stText.includes(cr.name.toLowerCase()) ||
              stText === cr.key,
          );
          if (matchedRule) colorKey = matchedRule.key;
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

  // .xls, .ods, .xlsm, .tsv import via SheetJS (offline) + direct XML style reader for .ods
  if (lower.endsWith('.xls') || lower.endsWith('.ods') || lower.endsWith('.xlsm') || lower.endsWith('.tsv')) {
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
      for (let r = 0; r < Math.min(6, rows.length); r++) {
        const txt = (rows[r] || []).join(' ').toLowerCase();
        if (txt.includes('kode') || txt.includes('subkode')) {
          headerIdx = r;
          break;
        }
      }
      const hdr = (rows[headerIdx] || []).map((v) => String(v).toLowerCase());
      const fIdx = (keys: string[]) => hdr.findIndex((t) => keys.some((k) => t.includes(k)));
      const cKode = fIdx(['kode', 'subkode']);
      const cNama = fIdx(['nama']);
      const cSat = fIdx(['sat']);
      const cSaldo = fIdx(['saldo', 'stok']);
      const cLok = fIdx(['lokasi rak', 'lokasi']);
      const cKat = fIdx(['kategori']);
      const cTag = fIdx(['hashtag', 'tag']);
      const cNote = fIdx(['catatan', 'note']);

      let section: 'SPAREPART' | 'SUBKODE' = 'SPAREPART';
      for (let r = headerIdx + 1; r < rows.length; r++) {
        const row = rows[r] || [];
        const offset = cKode >= 0 ? cKode : String(row[0] || '').trim() === '' && row.length > 1 ? 1 : 0;
        const kodeRaw = String(row[offset] || '').trim();
        if (!kodeRaw) continue;
        if (kodeRaw.toUpperCase() === 'SUBKODE') {
          section = 'SUBKODE';
          continue;
        }
        if (kodeRaw.toUpperCase() === 'KODE' || kodeRaw.toUpperCase() === 'SPAREPART') continue;

        const kode = normalizeKode(kodeRaw);
        const link = extractMachineCode(kode, section);
        const namaBarang = String((cNama >= 0 ? row[cNama] : row[offset + 1]) || '').trim();
        const satuan = String((cSat >= 0 ? row[cSat] : row[offset + 2]) || '').trim();
        const saldoRaw = String((cSaldo >= 0 ? row[cSaldo] : row[offset + 3]) || '').trim();
        const lokRaw = String((cLok >= 0 ? row[cLok] : row[offset + 4]) || '').trim();
        const saldo = parseSaldo(saldoRaw);
        const { lokasi, relocationNote } = extractRelocationNote(lokRaw);

        // Read font & background colors: direct XML map for .ods, SheetJS cellStyles fallback for .xls/.xlsm
        const namaCol = cNama >= 0 ? cNama : offset + 1;
        const odsKodeColor = isOds ? getOdsCellColors(odsColorMap, stockName, r, offset) : undefined;
        const odsNamaColor = isOds ? getOdsCellColors(odsColorMap, stockName, r, namaCol) : undefined;

        const cellAddr = XLSX.utils.encode_cell({ r, c: offset });
        const sheetCell = ws[cellAddr] as { s?: { font?: { color?: { rgb?: string } } } } | undefined;
        const rgb = sheetCell?.s?.font?.color?.rgb;

        const fontHex = odsKodeColor?.fontHex || odsNamaColor?.fontHex || rgb;
        const bgHex = odsKodeColor?.bgHex || odsNamaColor?.bgHex;

        const colorKey =
          matchColorKeyFromFontHex(fontHex, colorRules) ||
          matchColorKeyFromHex(bgHex, colorRules) ||
          (saldo !== null && saldo > 0 ? 'available' : 'empty');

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
