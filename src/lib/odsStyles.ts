import { inflateRaw } from 'pako';

export interface OdsCellColors {
  fontHex?: string;
  bgHex?: string;
  /** True if an inline text node (<text:p>, <text:span>, <text:a>) specifies a color */
  inlineFontHex?: string;
}

interface RawOdsStyle {
  parent?: string;
  fontHex?: string;
  bgHex?: string;
}

const MAX_REPEATED_ROWS = 50000;
const MAX_REPEATED_COLS = 120;

function readUint16LE(view: DataView, offset: number): number {
  return view.getUint16(offset, true);
}

function readUint32LE(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}

/**
 * Minimal offline ZIP reader using the Central Directory so entries using
 * bit-3 data descriptors (sizes = 0 in local header) still inflate cleanly.
 * Shared by both .ods and .xlsx/.xlsm style/theme readers.
 */
export function extractZipTextEntries(
  buffer: ArrayBuffer,
  wantedNames: string[],
): Map<string, string> {
  const result = new Map<string, string>();
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const wantedLower = new Set(wantedNames.map((n) => n.toLowerCase()));

  // Locate End of Central Directory (0x06054b50)
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (readUint32LE(view, i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return result;

  const totalEntries = readUint16LE(view, eocdOffset + 10);
  const cdOffset = readUint32LE(view, eocdOffset + 16);
  const decoder = new TextDecoder('utf-8');

  let pos = cdOffset;
  for (let i = 0; i < totalEntries && pos + 46 <= bytes.length; i++) {
    if (readUint32LE(view, pos) !== 0x02014b50) break;

    const method = readUint16LE(view, pos + 10);
    const compressedSize = readUint32LE(view, pos + 20);
    const fileNameLen = readUint16LE(view, pos + 28);
    const extraLen = readUint16LE(view, pos + 30);
    const commentLen = readUint16LE(view, pos + 32);
    const localHeaderOffset = readUint32LE(view, pos + 42);

    const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + fileNameLen));
    pos += 46 + fileNameLen + extraLen + commentLen;

    const normName = name.replace(/^\/+/, '').toLowerCase();
    if (!wantedLower.has(normName)) continue;
    if (localHeaderOffset + 30 > bytes.length) continue;
    if (readUint32LE(view, localHeaderOffset) !== 0x04034b50) continue;

    const localNameLen = readUint16LE(view, localHeaderOffset + 26);
    const localExtraLen = readUint16LE(view, localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.length) continue;

    const rawSlice = bytes.subarray(dataStart, dataEnd);
    try {
      if (method === 0) {
        result.set(normName, decoder.decode(rawSlice));
      } else if (method === 8) {
        const inflated = inflateRaw(rawSlice);
        result.set(normName, decoder.decode(inflated));
      }
    } catch {
      // Ignore corrupt entry and continue safely
    }

    if (result.size === wantedLower.size) break;
  }

  return result;
}

function normalizeHex(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().toUpperCase();
  if (!trimmed || trimmed === 'TRANSPARENT' || trimmed === 'AUTO' || trimmed === 'NONE') {
    return undefined;
  }
  const m = trimmed.match(/^#?([0-9A-F]{6})$/);
  if (m) return m[1];
  const m3 = trimmed.match(/^#?([0-9A-F]{3})$/);
  if (m3) {
    const [r, g, b] = m3[1].split('');
    return `${r}${r}${g}${g}${b}${b}`;
  }
  const rgb = trimmed.match(/^RGB\s*\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/);
  if (rgb) {
    const toH = (v: string) =>
      Math.max(0, Math.min(255, Number.parseInt(v, 10) || 0))
        .toString(16)
        .padStart(2, '0')
        .toUpperCase();
    return `${toH(rgb[1])}${toH(rgb[2])}${toH(rgb[3])}`;
  }
  return undefined;
}

/** Quick check whether a 6-char hex color is visibly chromatic (not pure black/gray/white) */
function isChromaticHex(hex: string | undefined): boolean {
  if (!hex || hex.length !== 6) return false;
  const r = (Number.parseInt(hex.slice(0, 2), 16) || 0) / 255;
  const g = (Number.parseInt(hex.slice(2, 4), 16) || 0) / 255;
  const b = (Number.parseInt(hex.slice(4, 6), 16) || 0) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d < 0.04 || l <= 0.04 || l >= 0.96) return false;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  return s >= 0.14;
}

function localTag(el: Element): string {
  if (el.localName) return el.localName;
  const idx = el.tagName.indexOf(':');
  return idx >= 0 ? el.tagName.slice(idx + 1) : el.tagName;
}

function getAttr(el: Element, localName: string): string | null {
  for (let i = 0; i < el.attributes.length; i++) {
    const attr = el.attributes[i];
    if (attr.localName === localName || attr.name === localName || attr.name.endsWith(`:${localName}`)) {
      return attr.value;
    }
  }
  return null;
}

function findChildByLocalName(parent: Element, name: string): Element | null {
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (localTag(child) === name) return child;
  }
  return null;
}

function parseStyleEntry(el: Element): RawOdsStyle {
  const parent = getAttr(el, 'parent-style-name') || undefined;
  const textProps = findChildByLocalName(el, 'text-properties');
  const cellProps = findChildByLocalName(el, 'table-cell-properties');

  let fontHex: string | undefined;
  if (textProps) {
    const useWindow = (getAttr(textProps, 'use-window-font-color') || '').toLowerCase() === 'true';
    if (!useWindow) {
      fontHex = normalizeHex(getAttr(textProps, 'color'));
    }
  }
  const bgHex = cellProps ? normalizeHex(getAttr(cellProps, 'background-color')) : undefined;
  return { parent, fontHex, bgHex };
}

function parseStylesFromDoc(
  doc: Document,
  targetMap: Map<string, RawOdsStyle>,
  fallbackMap?: Map<string, RawOdsStyle>,
): void {
  const nodes = doc.getElementsByTagName('*');
  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i];
    const tag = localTag(el);
    if (tag !== 'style' && tag !== 'default-style') continue;
    const family = (getAttr(el, 'family') || '').toLowerCase();
    const name = tag === 'default-style' ? `__default__:${family}` : getAttr(el, 'name');
    if (!name) continue;
    const parsed = parseStyleEntry(el);
    if (parsed.parent || parsed.fontHex || parsed.bgHex) {
      // Key by family + name to prevent collisions between text/paragraph/cell styles,
      // plus bare name as fallback.
      if (family && tag === 'style') {
        targetMap.set(`${family}::${name}`, parsed);
      }
      if (!targetMap.has(name) || parsed.fontHex || parsed.bgHex) {
        targetMap.set(name, parsed);
      }
      if (fallbackMap && !fallbackMap.has(name)) {
        fallbackMap.set(name, parsed);
      }
    }
  }
}

function resolveStyle(
  styleName: string | null | undefined,
  preferredFamily: string,
  autoStyles: Map<string, RawOdsStyle>,
  commonStyles: Map<string, RawOdsStyle>,
  cache: Map<string, OdsCellColors>,
): OdsCellColors | undefined {
  if (!styleName) return undefined;
  const cacheKey = `${preferredFamily}::${styleName}`;
  if (cache.has(cacheKey)) return cache.get(cacheKey);

  const visited = new Set<string>();
  let cur: string | undefined = styleName;
  let isFirst = true;
  let fontHex: string | undefined;
  let bgHex: string | undefined;

  while (cur && !visited.has(cur)) {
    visited.add(cur);
    const curKey: string = cur;
    const s: RawOdsStyle | undefined =
      (isFirst && preferredFamily ? autoStyles.get(`${preferredFamily}::${curKey}`) : undefined) ||
      (isFirst ? autoStyles.get(curKey) : undefined) ||
      (preferredFamily ? commonStyles.get(`${preferredFamily}::${curKey}`) : undefined) ||
      commonStyles.get(curKey) ||
      autoStyles.get(curKey);
    isFirst = false;
    if (!s) break;
    if (!fontHex && s.fontHex) fontHex = s.fontHex;
    if (!bgHex && s.bgHex) bgHex = s.bgHex;
    if (fontHex && bgHex) break;
    cur = s.parent;
  }

  if (!fontHex && !bgHex) return undefined;
  const resolved: OdsCellColors = { fontHex, bgHex };
  cache.set(cacheKey, resolved);
  return resolved;
}

/**
 * Inspect inline text nodes (<text:p>, <text:span>, <text:a>) inside a cell.
 * Prefers a chromatic (non-black/non-white) color over black/neutral text.
 */
function findInlineFontHex(
  cell: Element,
  autoStyles: Map<string, RawOdsStyle>,
  commonStyles: Map<string, RawOdsStyle>,
  cache: Map<string, OdsCellColors>,
): string | undefined {
  let firstAny: string | undefined;
  const descendants = cell.getElementsByTagName('*');
  for (let i = 0; i < descendants.length; i++) {
    const node = descendants[i];
    const tag = localTag(node);
    if (tag !== 'span' && tag !== 'p' && tag !== 'a') continue;
    const styleName = getAttr(node, 'style-name');
    if (!styleName) continue;
    const family = tag === 'p' ? 'paragraph' : 'text';
    const colors = resolveStyle(styleName, family, autoStyles, commonStyles, cache);
    if (!colors?.fontHex) continue;
    if (isChromaticHex(colors.fontHex)) return colors.fontHex;
    if (!firstAny) firstAny = colors.fontHex;
  }
  return firstAny;
}

interface ParsedOdsRowContext {
  colDefaultStyles: (string | null)[];
  rowIdx: number;
}

function collectOdsColumns(parent: Element, colDefaultStyles: (string | null)[]): void {
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    const tag = localTag(child);
    if (tag === 'table-column-group' || tag === 'table-header-columns') {
      collectOdsColumns(child, colDefaultStyles);
      continue;
    }
    if (tag !== 'table-column') continue;
    const repeat = Math.min(
      MAX_REPEATED_COLS,
      Math.max(1, Number.parseInt(getAttr(child, 'number-columns-repeated') || '1', 10) || 1),
    );
    const defStyle = getAttr(child, 'default-cell-style-name');
    for (let r = 0; r < repeat; r++) {
      if (colDefaultStyles.length < MAX_REPEATED_COLS) colDefaultStyles.push(defStyle);
    }
  }
}

function collectOdsRows(
  parent: Element,
  sheetName: string,
  ctx: ParsedOdsRowContext,
  autoStyles: Map<string, RawOdsStyle>,
  commonStyles: Map<string, RawOdsStyle>,
  styleCache: Map<string, OdsCellColors>,
  cellColors: Map<string, OdsCellColors>,
): void {
  for (let i = 0; i < parent.children.length; i++) {
    if (ctx.rowIdx >= MAX_REPEATED_ROWS) break;
    const child = parent.children[i];
    const tag = localTag(child);

    // Traverse wrapper elements so rowIdx stays 100% aligned with SheetJS!
    if (tag === 'table-header-rows' || tag === 'table-row-group' || tag === 'table-rows') {
      collectOdsRows(child, sheetName, ctx, autoStyles, commonStyles, styleCache, cellColors);
      continue;
    }

    if (tag !== 'table-row') continue;

    const rowRepeatRaw = Number.parseInt(getAttr(child, 'number-rows-repeated') || '1', 10) || 1;
    const rowDefaultStyle = getAttr(child, 'default-cell-style-name');
    const rowResolved = resolveStyle(rowDefaultStyle, 'table-cell', autoStyles, commonStyles, styleCache);

    const hasStyledOrContentChild = child.children.length > 0 && rowRepeatRaw < 1000;
    const rowRepeat = hasStyledOrContentChild
      ? Math.min(rowRepeatRaw, MAX_REPEATED_ROWS - ctx.rowIdx)
      : rowRepeatRaw;

    if (!hasStyledOrContentChild && rowRepeatRaw >= 1000) {
      ctx.rowIdx += rowRepeatRaw;
      continue;
    }

    const rowCells: { colStart: number; colRepeat: number; colors: OdsCellColors }[] = [];
    let colIdx = 0;

    for (let c = 0; c < child.children.length; c++) {
      const cell = child.children[c];
      const cTag = localTag(cell);
      const isNormalCell = cTag === 'table-cell';
      const isCoveredCell = cTag === 'covered-table-cell';
      if (!isNormalCell && !isCoveredCell) continue;

      const colRepeatRaw = Number.parseInt(getAttr(cell, 'number-columns-repeated') || '1', 10) || 1;
      const hasText = (cell.textContent || '').trim().length > 0;

      if (isNormalCell && (hasText || colRepeatRaw <= MAX_REPEATED_COLS)) {
        const explicitStyle = getAttr(cell, 'style-name');
        const expRes = resolveStyle(explicitStyle, 'table-cell', autoStyles, commonStyles, styleCache);
        const inlineFontHex =
          hasText && !isChromaticHex(expRes?.fontHex || rowResolved?.fontHex)
            ? findInlineFontHex(cell, autoStyles, commonStyles, styleCache)
            : undefined;
        const repeatLimit = hasText
          ? Math.min(colRepeatRaw, MAX_REPEATED_COLS)
          : Math.min(colRepeatRaw, 50);

        for (let cc = 0; cc < repeatLimit; cc++) {
          const colStyle = ctx.colDefaultStyles[colIdx + cc] || null;
          const colRes = resolveStyle(colStyle, 'table-cell', autoStyles, commonStyles, styleCache);

          // Inherit each property individually: explicit cell -> row default -> column default
          const cellFontHex = expRes?.fontHex || rowResolved?.fontHex || colRes?.fontHex;
          const bgHex = expRes?.bgHex || rowResolved?.bgHex || colRes?.bgHex;

          const finalFontHex = isChromaticHex(inlineFontHex)
            ? inlineFontHex
            : cellFontHex || inlineFontHex;

          if (finalFontHex || bgHex) {
            rowCells.push({
              colStart: colIdx + cc,
              colRepeat: 1,
              colors: { fontHex: finalFontHex, bgHex, inlineFontHex },
            });
          }
        }
      }

      colIdx += colRepeatRaw;
      if (colIdx > MAX_REPEATED_COLS && !hasText) break;
    }

    if (rowCells.length > 0) {
      for (let rr = 0; rr < rowRepeat; rr++) {
        const targetRow = ctx.rowIdx + rr;
        if (targetRow >= MAX_REPEATED_ROWS) break;
        for (const entry of rowCells) {
          for (let cc = 0; cc < entry.colRepeat; cc++) {
            cellColors.set(`${sheetName}::${targetRow}:${entry.colStart + cc}`, entry.colors);
          }
        }
      }
    }

    ctx.rowIdx += rowRepeat;
  }
}

/**
 * Extract font and background colors directly from an .ods archive's
 * styles.xml and content.xml, keyed by `${sheetName}::${row0}:${col0}`.
 */
export function parseOdsColorMap(buffer: ArrayBuffer): Map<string, OdsCellColors> {
  const cellColors = new Map<string, OdsCellColors>();
  try {
    const entries = extractZipTextEntries(buffer, ['styles.xml', 'content.xml']);
    const contentXml = entries.get('content.xml');
    if (!contentXml) return cellColors;

    const parser = new DOMParser();
    const commonStyles = new Map<string, RawOdsStyle>();
    const autoStyles = new Map<string, RawOdsStyle>();

    const stylesXml = entries.get('styles.xml');
    if (stylesXml) {
      const stylesDoc = parser.parseFromString(stylesXml, 'application/xml');
      parseStylesFromDoc(stylesDoc, commonStyles);
    }

    const contentDoc = parser.parseFromString(contentXml, 'application/xml');
    parseStylesFromDoc(contentDoc, autoStyles);

    const styleCache = new Map<string, OdsCellColors>();
    const allNodes = contentDoc.getElementsByTagName('*');

    for (let t = 0; t < allNodes.length; t++) {
      const tableEl = allNodes[t];
      if (localTag(tableEl) !== 'table') continue;
      const rawName = getAttr(tableEl, 'name') || '';
      if (!rawName) continue;

      const ctx: ParsedOdsRowContext = { colDefaultStyles: [], rowIdx: 0 };
      collectOdsColumns(tableEl, ctx.colDefaultStyles);
      collectOdsRows(tableEl, rawName, ctx, autoStyles, commonStyles, styleCache, cellColors);
      // Store trimmed lowercase alias key only if name has surrounding whitespace/mixed case
      const normName = rawName.trim().toLowerCase();
      if (normName && normName !== rawName) {
        // Sheet lookups can check fallback in getOdsCellColors
        cellColors.set(`__alias__::${normName}`, { fontHex: rawName });
      }
    }
  } catch {
    // Graceful fallback if ODS XML parsing fails
  }
  return cellColors;
}

export function getOdsCellColors(
  map: Map<string, OdsCellColors> | null,
  sheetName: string,
  row0: number,
  col0: number,
): OdsCellColors | undefined {
  if (!map) return undefined;
  const direct = map.get(`${sheetName}::${row0}:${col0}`);
  if (direct) return direct;
  const alias = map.get(`__alias__::${sheetName.trim().toLowerCase()}`)?.fontHex;
  if (alias) return map.get(`${alias}::${row0}:${col0}`);
  return undefined;
}
