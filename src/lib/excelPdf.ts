import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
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

function matchColorKeyFromFontHex(fontHex: string | undefined, rules: ColorRule[]): string | null {
  if (!fontHex) return null;
  const clean = fontHex.replace(/^FF/i, '').replace('#', '').toUpperCase();
  if (!clean || clean === 'FFFFFF') return null;
  let bestKey: string | null = null;
  let bestD = 85;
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
  let bestD = 75;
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
      { key: 'kode', width: 18 },
      { key: 'mesin', width: 12 },
      { key: 'gedung', width: 18 },
      { key: 'nama', width: 42 },
      { key: 'sat', width: 8 },
      { key: 'saldo', width: 12 },
      { key: 'lokasi', width: 22 },
      { key: 'kategori', width: 14 },
      { key: 'status', width: 18 },
      { key: 'hashtag', width: 24 },
      { key: 'catatan', width: 38 },
    ];

    // Title row
    ws.mergeCells('A1:K1');
    const titleCell = ws.getCell('A1');
    titleCell.value = `${title} — Update Terakhir: ${formatTimestampId(lastUpdatedAt)}`;
    titleCell.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
    ws.getRow(1).height = 28;

    // Color legend strip row
    ws.mergeCells('A2:K2');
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
      'KODE',
      'MESIN',
      'LOKASI GEDUNG',
      'NAMA BARANG',
      'SAT',
      'SALDO',
      'LOKASI RAK',
      'KATEGORI',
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
        p.kode,
        p.machineCode,
        m?.location || '',
        p.namaBarang,
        p.satuan,
        p.saldo ?? p.saldoRaw,
        locText,
        p.kategori,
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
          bold: colNumber === 1 || colNumber === 6,
        };
        cell.border = thinBorder;
        cell.alignment = {
          vertical: 'middle',
          horizontal: colNumber === 6 ? 'right' : colNumber === 5 ? 'center' : 'left',
          wrapText: colNumber === 4 || colNumber === 11,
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
      { key: 'prefix', width: 12 },
      { key: 'name', width: 32 },
      { key: 'location', width: 22 },
      { key: 'category', width: 16 },
      { key: 'partCount', width: 14 },
      { key: 'hashtags', width: 24 },
      { key: 'notes', width: 36 },
    ];

    ws.mergeCells('A1:H1');
    const titleCell = ws.getCell('A1');
    titleCell.value = `Daftar Mesin — Terkait Stock Barang (${formatTimestampId(lastUpdatedAt)})`;
    titleCell.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
    ws.getRow(1).height = 26;

    const hRow = ws.addRow([
      'KODE MESIN',
      'TIPE KODE',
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
        m.isLetterPrefixed ? 'Huruf' : 'Numerik',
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
          horizontal: colNumber === 6 ? 'right' : colNumber === 2 ? 'center' : 'left',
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
      head: [['KODE MESIN', 'TIPE', 'NAMA MESIN', 'LOKASI GEDUNG', 'KATEGORI', 'JML PART', 'HASHTAG', 'CATATAN']],
      body: machines.map((m) => [
        m.code,
        m.isLetterPrefixed ? 'Huruf' : 'Numerik',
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
        5: { halign: 'right' },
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

        // Prioritize Excel font color (matches original spreadsheet convention), fallback to fill color
        const primaryCell = row.getCell(cKode > 0 ? cKode : 1);
        const namaCell = cNama > 0 ? row.getCell(cNama) : undefined;
        const fontArgb = primaryCell.font?.color?.argb || namaCell?.font?.color?.argb;
        const fill = primaryCell.fill as ExcelJS.FillPattern | undefined;
        const fgHex = fill?.pattern === 'solid' ? fill.fgColor?.argb : undefined;
        let colorKey = matchColorKeyFromFontHex(fontArgb, colorRules) || matchColorKeyFromHex(fgHex, colorRules);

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
            category: section === 'SUBKODE' ? 'Subkode' : 'Umum',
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
          kategori:
            cKat > 0
              ? String(row.getCell(cKat).text || '').trim() || (section === 'SUBKODE' ? 'Subkode' : 'Sparepart')
              : section === 'SUBKODE'
                ? 'Subkode'
                : 'Sparepart',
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
