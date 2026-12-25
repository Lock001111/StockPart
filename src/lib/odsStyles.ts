import { inflateRaw } from 'pako';

export interface OdsCellColors {
  /** Normalized 6-char uppercase RGB hex without '#', e.g. '00FF00', '000000', 'FFFFFF' */
  fontHex?: string;
  /** True when style explicitly set style:use-window-font-color="true" (automatic black) */
  isWindowFontColor?: boolean;
  /** True when resolved from inline text (<text:p>, <text:span>, <text:a>) rather than cell style */
  isInline?: boolean;
}

interface RawOdsStyle {
  parent?: string;
  fontHex?: string;
  isWindowFontColor?: boolean;
  dataStyleName?: string;
}

interface RawDataStyle {
  fontHex?: string;
}

const MAX_REPEATED_ROWS = 50000;
const MAX_REPEATED_COLS = 120;

const sheetAliasWeakMap = new WeakMap<Map<string, OdsCellColors>, Map<string, string>>();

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

function localTag(el: Element): string {
  if (el.localName) return el.localName;
  const idx = el.tagName.indexOf(':');
  return idx >= 0 ? el.tagName.slice(idx + 1) : el.tagName;
}

function getAttr(el: Element, localName: string): string | null {
  for (let i = 0; i < el.attributes.length; i++) {
    const attr = el.attributes[i];
    if (
      attr.localName === localName ||
      attr.name === localName ||
      attr.name.endsWith(`:${localName}`)
    ) {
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

const DATA_STYLE_TAGS = new Set([
  'number-style',
  'text-style',
  'currency-style',
  'percentage-style',
  'date-style',
]);

function isAnnotationTag(tag: string): boolean {
  return tag === 'annotation' || tag === 'annotation-end';
}

/**
 * Parse a `<style:style>` or `<style:default-style>` entry.
 * STRICT FONT COLOR ONLY:
 * - Reads `<style:text-properties>` (`style:use-window-font-color`, `fo:color`).
 * - Ignores ALL `<style:table-cell-properties>` backgrounds and `<style:graphic-properties>`.
 * - Records `style:data-style-name` so number/text data-style `fo:color` can apply as fallback.
 */
function parseStyleEntry(el: Element): RawOdsStyle {
  const parent = getAttr(el, 'parent-style-name') || undefined;
  const dataStyleName = getAttr(el, 'data-style-name') || undefined;
  const textProps = findChildByLocalName(el, 'text-properties');

  let fontHex: string | undefined;
  let isWindowFontColor: boolean | undefined;

  if (textProps) {
    const useWindow = (getAttr(textProps, 'use-window-font-color') || '').toLowerCase() === 'true';
    if (useWindow) {
      fontHex = '000000';
      isWindowFontColor = true;
    } else {
      const explicit = normalizeHex(getAttr(textProps, 'color'));
      if (explicit) {
        fontHex = explicit;
        isWindowFontColor = false;
      }
    }
  }

  return { parent, fontHex, isWindowFontColor, dataStyleName };
}

function parseStylesFromDoc(
  doc: Document,
  targetMap: Map<string, RawOdsStyle>,
  dataStyleMap: Map<string, RawDataStyle>,
): void {
  const nodes = doc.getElementsByTagName('*');
  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i];
    const tag = localTag(el);

    if (DATA_STYLE_TAGS.has(tag)) {
      const name = getAttr(el, 'name');
      if (!name) continue;
      // Direct <style:text-properties> only (ignore conditional <style:map> branches)
      const textProps = findChildByLocalName(el, 'text-properties');
      if (textProps) {
        const useWindow =
          (getAttr(textProps, 'use-window-font-color') || '').toLowerCase() === 'true';
        if (useWindow) {
          dataStyleMap.set(name, { fontHex: '000000' });
        } else {
          const hex = normalizeHex(getAttr(textProps, 'color'));
          if (hex) dataStyleMap.set(name, { fontHex: hex });
        }
      }
      continue;
    }

    if (tag !== 'style' && tag !== 'default-style') continue;
    const family = (getAttr(el, 'family') || '').toLowerCase();
    const name = tag === 'default-style' ? `__default__:${family}` : getAttr(el, 'name');
    if (!name) continue;

    const parsed = parseStyleEntry(el);
    const hasUsefulInfo =
      Boolean(parsed.parent) ||
      Boolean(parsed.fontHex) ||
      parsed.isWindowFontColor !== undefined ||
      Boolean(parsed.dataStyleName);

    if (!hasUsefulInfo) continue;

    if (family && tag === 'style') {
      targetMap.set(`${family}::${name}`, parsed);
    }
    if (tag === 'default-style') {
      targetMap.set(name, parsed);
    } else if (
      !targetMap.has(name) ||
      parsed.fontHex ||
      parsed.isWindowFontColor !== undefined ||
      parsed.dataStyleName
    ) {
      targetMap.set(name, parsed);
    }
  }
}

function resolveStyle(
  styleName: string | null | undefined,
  preferredFamily: string,
  autoStyles: Map<string, RawOdsStyle>,
  commonStyles: Map<string, RawOdsStyle>,
  autoDataStyles: Map<string, RawDataStyle>,
  commonDataStyles: Map<string, RawDataStyle>,
  cache: Map<string, OdsCellColors | null>,
): OdsCellColors | undefined {
  if (!styleName) return undefined;
  const cacheKey = `${preferredFamily}::${styleName}`;
  if (cache.has(cacheKey)) {
    const cached = cache.get(cacheKey);
    return cached || undefined;
  }

  const visited = new Set<string>();
  let cur: string | undefined = styleName;
  let isFirst = true;
  let resolvedFontHex: string | undefined;
  let resolvedIsWindow: boolean | undefined;
  let resolvedDataStyleName: string | undefined;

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

    if (resolvedFontHex === undefined) {
      if (s.isWindowFontColor === true) {
        // Explicit use-window-font-color="true" on child overrides parent chromatic font color!
        resolvedFontHex = '000000';
        resolvedIsWindow = true;
        break;
      }
      if (s.fontHex) {
        resolvedFontHex = s.fontHex;
        resolvedIsWindow = false;
        break;
      }
    }
    if (!resolvedDataStyleName && s.dataStyleName) {
      resolvedDataStyleName = s.dataStyleName;
    }
    cur = s.parent;
  }

  // Fallback to linked data-style color (if cell style itself didn't define a font color)
  if (resolvedFontHex === undefined && resolvedDataStyleName) {
    const ds =
      autoDataStyles.get(resolvedDataStyleName) || commonDataStyles.get(resolvedDataStyleName);
    if (ds?.fontHex) {
      resolvedFontHex = ds.fontHex;
      resolvedIsWindow = false;
    }
  }

  // Fallback to family default style (e.g. __default__:table-cell / paragraph / text)
  if (resolvedFontHex === undefined && preferredFamily) {
    const defKey = `__default__:${preferredFamily}`;
    const defStyle = autoStyles.get(defKey) || commonStyles.get(defKey);
    if (defStyle) {
      if (defStyle.isWindowFontColor === true) {
        resolvedFontHex = '000000';
        resolvedIsWindow = true;
      } else if (defStyle.fontHex) {
        resolvedFontHex = defStyle.fontHex;
        resolvedIsWindow = false;
      }
    }
  }

  if (resolvedFontHex === undefined) {
    cache.set(cacheKey, null);
    return undefined;
  }

  const resolved: OdsCellColors = {
    fontHex: resolvedFontHex,
    isWindowFontColor: Boolean(resolvedIsWindow),
  };
  cache.set(cacheKey, resolved);
  return resolved;
}

/**
 * Recursively check whether a cell contains visible text, skipping
 * `<office:annotation>` and `<office:annotation-end>` subtrees completely.
 */
function hasVisibleTextNode(node: Node): boolean {
  if (node.nodeType === 3 /* TEXT_NODE */ || node.nodeType === 4 /* CDATA_SECTION_NODE */) {
    return (node.nodeValue || '').trim().length > 0;
  }
  if (node.nodeType !== 1 /* ELEMENT_NODE */) return false;
  const el = node as Element;
  const tag = localTag(el);
  if (isAnnotationTag(tag)) return false;
  for (let i = 0; i < el.childNodes.length; i++) {
    if (hasVisibleTextNode(el.childNodes[i])) return true;
  }
  return false;
}

/**
 * Walk `<text:p>`, `<text:span>`, `<text:a>` inside a cell (skipping `<office:annotation>`
 * subtrees) and accumulate non-whitespace character counts per effective font color.
 * Returns the dominant inline font color (tie-break: first seen).
 */
function findDominantInlineFont(
  cell: Element,
  cellBaseColor: OdsCellColors | undefined,
  autoStyles: Map<string, RawOdsStyle>,
  commonStyles: Map<string, RawOdsStyle>,
  autoDataStyles: Map<string, RawDataStyle>,
  commonDataStyles: Map<string, RawDataStyle>,
  cache: Map<string, OdsCellColors | null>,
): OdsCellColors | undefined {
  const weights = new Map<string, { count: number; order: number; color: OdsCellColors }>();
  let orderSeq = 0;
  let sawAnyInlineStyle = false;

  const addWeight = (color: OdsCellColors | undefined, text: string, isFromInline: boolean) => {
    const trimmedLen = text.replace(/\s+/g, '').length;
    if (trimmedLen === 0 || !color?.fontHex) return;
    const key = `${color.fontHex}|${color.isWindowFontColor ? 'w' : 'e'}`;
    const existing = weights.get(key);
    if (existing) {
      existing.count += trimmedLen;
      if (isFromInline) existing.color.isInline = true;
    } else {
      weights.set(key, {
        count: trimmedLen,
        order: orderSeq++,
        color: {
          fontHex: color.fontHex,
          isWindowFontColor: Boolean(color.isWindowFontColor),
          isInline: isFromInline,
        },
      });
    }
  };

  const walk = (node: Node, inheritedColor: OdsCellColors | undefined, inheritedFromInline: boolean) => {
    if (node.nodeType === 3 || node.nodeType === 4) {
      if (inheritedFromInline && inheritedColor) {
        addWeight(inheritedColor, node.nodeValue || '', true);
      }
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as Element;
    const tag = localTag(el);
    if (isAnnotationTag(tag)) return;

    let nextColor = inheritedColor;
    let nextFromInline = inheritedFromInline;

    if (tag === 'p' || tag === 'span' || tag === 'a') {
      const styleName = getAttr(el, 'style-name');
      if (styleName) {
        const family = tag === 'p' ? 'paragraph' : 'text';
        const resolved = resolveStyle(
          styleName,
          family,
          autoStyles,
          commonStyles,
          autoDataStyles,
          commonDataStyles,
          cache,
        );
        if (resolved?.fontHex) {
          nextColor = resolved;
          nextFromInline = true;
          sawAnyInlineStyle = true;
        }
      }
    }

    for (let i = 0; i < el.childNodes.length; i++) {
      walk(el.childNodes[i], nextColor, nextFromInline);
    }
  };

  for (let i = 0; i < cell.childNodes.length; i++) {
    walk(cell.childNodes[i], cellBaseColor, false);
  }

  if (!sawAnyInlineStyle || weights.size === 0) return undefined;

  let best: { count: number; order: number; color: OdsCellColors } | undefined;
  for (const entry of weights.values()) {
    if (!best || entry.count > best.count || (entry.count === best.count && entry.order < best.order)) {
      best = entry;
    }
  }
  return best?.color;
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

function pickInheritedFont(
  explicitRes: OdsCellColors | undefined,
  rowRes: OdsCellColors | undefined,
  colRes: OdsCellColors | undefined,
): OdsCellColors | undefined {
  if (explicitRes?.fontHex) return explicitRes;
  if (rowRes?.fontHex) return rowRes;
  if (colRes?.fontHex) return colRes;
  return undefined;
}

function collectOdsRows(
  parent: Element,
  sheetName: string,
  ctx: ParsedOdsRowContext,
  autoStyles: Map<string, RawOdsStyle>,
  commonStyles: Map<string, RawOdsStyle>,
  autoDataStyles: Map<string, RawDataStyle>,
  commonDataStyles: Map<string, RawDataStyle>,
  styleCache: Map<string, OdsCellColors | null>,
  cellColors: Map<string, OdsCellColors>,
): void {
  for (let i = 0; i < parent.children.length; i++) {
    if (ctx.rowIdx >= MAX_REPEATED_ROWS) break;
    const child = parent.children[i];
    const tag = localTag(child);

    // Traverse wrapper elements so rowIdx stays 100% aligned with SheetJS!
    if (tag === 'table-header-rows' || tag === 'table-row-group' || tag === 'table-rows') {
      collectOdsRows(
        child,
        sheetName,
        ctx,
        autoStyles,
        commonStyles,
        autoDataStyles,
        commonDataStyles,
        styleCache,
        cellColors,
      );
      continue;
    }

    if (tag !== 'table-row') continue;

    const rowRepeatRaw = Number.parseInt(getAttr(child, 'number-rows-repeated') || '1', 10) || 1;
    const rowDefaultStyle = getAttr(child, 'default-cell-style-name');
    const rowResolved = resolveStyle(
      rowDefaultStyle,
      'table-cell',
      autoStyles,
      commonStyles,
      autoDataStyles,
      commonDataStyles,
      styleCache,
    );

    const hasStyledOrContentChild = child.children.length > 0 && rowRepeatRaw < 1000;
    const rowRepeat = hasStyledOrContentChild
      ? Math.min(rowRepeatRaw, MAX_REPEATED_ROWS - ctx.rowIdx)
      : rowRepeatRaw;

    if (!hasStyledOrContentChild && rowRepeatRaw >= 1000) {
      ctx.rowIdx += rowRepeatRaw;
      continue;
    }

    const rowCells: { colStart: number; colors: OdsCellColors }[] = [];
    let colIdx = 0;

    for (let c = 0; c < child.children.length; c++) {
      const cell = child.children[c];
      const cTag = localTag(cell);
      const isNormalCell = cTag === 'table-cell';
      const isCoveredCell = cTag === 'covered-table-cell';
      if (!isNormalCell && !isCoveredCell) continue;

      const colRepeatRaw = Number.parseInt(getAttr(cell, 'number-columns-repeated') || '1', 10) || 1;
      const hasText = isNormalCell && hasVisibleTextNode(cell);

      if (isNormalCell && (hasText || colRepeatRaw <= MAX_REPEATED_COLS)) {
        const explicitStyle = getAttr(cell, 'style-name');
        const expRes = resolveStyle(
          explicitStyle,
          'table-cell',
          autoStyles,
          commonStyles,
          autoDataStyles,
          commonDataStyles,
          styleCache,
        );

        const repeatLimit = hasText
          ? Math.min(colRepeatRaw, MAX_REPEATED_COLS)
          : Math.min(colRepeatRaw, 50);

        for (let cc = 0; cc < repeatLimit; cc++) {
          const colStyle = ctx.colDefaultStyles[colIdx + cc] || null;
          const colRes = resolveStyle(
            colStyle,
            'table-cell',
            autoStyles,
            commonStyles,
            autoDataStyles,
            commonDataStyles,
            styleCache,
          );

          const baseColor = pickInheritedFont(expRes, rowResolved, colRes);
          const inlineDominant = hasText
            ? findDominantInlineFont(
                cell,
                baseColor,
                autoStyles,
                commonStyles,
                autoDataStyles,
                commonDataStyles,
                styleCache,
              )
            : undefined;

          const finalColor = inlineDominant || baseColor;
          if (finalColor?.fontHex) {
            rowCells.push({
              colStart: colIdx + cc,
              colors: finalColor,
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
          cellColors.set(`${sheetName}::${targetRow}:${entry.colStart}`, entry.colors);
        }
      }
    }

    ctx.rowIdx += rowRepeat;
  }
}

/**
 * Extract font colors ONLY directly from an .ods archive's styles.xml and content.xml,
 * keyed by `${sheetName}::${row0}:${col0}`.
 * Background fills, graphic properties, and <office:annotation> comments are ignored.
 */
export function parseOdsColorMap(buffer: ArrayBuffer): Map<string, OdsCellColors> {
  const cellColors = new Map<string, OdsCellColors>();
  const aliases = new Map<string, string>();
  sheetAliasWeakMap.set(cellColors, aliases);

  try {
    const entries = extractZipTextEntries(buffer, ['styles.xml', 'content.xml']);
    const contentXml = entries.get('content.xml');
    if (!contentXml) return cellColors;

    const parser = new DOMParser();
    const commonStyles = new Map<string, RawOdsStyle>();
    const autoStyles = new Map<string, RawOdsStyle>();
    const commonDataStyles = new Map<string, RawDataStyle>();
    const autoDataStyles = new Map<string, RawDataStyle>();

    const stylesXml = entries.get('styles.xml');
    if (stylesXml) {
      const stylesDoc = parser.parseFromString(stylesXml, 'application/xml');
      parseStylesFromDoc(stylesDoc, commonStyles, commonDataStyles);
    }

    const contentDoc = parser.parseFromString(contentXml, 'application/xml');
    parseStylesFromDoc(contentDoc, autoStyles, autoDataStyles);

    const styleCache = new Map<string, OdsCellColors | null>();
    const allNodes = contentDoc.getElementsByTagName('*');

    for (let t = 0; t < allNodes.length; t++) {
      const tableEl = allNodes[t];
      if (localTag(tableEl) !== 'table') continue;
      const rawName = getAttr(tableEl, 'name') || '';
      if (!rawName) continue;

      const ctx: ParsedOdsRowContext = { colDefaultStyles: [], rowIdx: 0 };
      collectOdsColumns(tableEl, ctx.colDefaultStyles);
      collectOdsRows(
        tableEl,
        rawName,
        ctx,
        autoStyles,
        commonStyles,
        autoDataStyles,
        commonDataStyles,
        styleCache,
        cellColors,
      );

      const normName = rawName.trim().toLowerCase();
      if (normName && normName !== rawName) {
        aliases.set(normName, rawName);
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
  const alias = sheetAliasWeakMap.get(map)?.get(sheetName.trim().toLowerCase());
  if (alias) return map.get(`${alias}::${row0}:${col0}`);
  return undefined;
}
