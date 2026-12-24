import { inflateRaw } from 'pako';

export interface OdsCellColors {
  fontHex?: string;
  bgHex?: string;
}

interface RawOdsStyle {
  parent?: string;
  fontHex?: string;
  bgHex?: string;
}

const MAX_REPEATED_ROWS = 50000;
const MAX_REPEATED_COLS = 100;

function readUint16LE(view: DataView, offset: number): number {
  return view.getUint16(offset, true);
}

function readUint32LE(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}

/**
 * Minimal offline ZIP reader using the Central Directory so entries using
 * bit-3 data descriptors (sizes = 0 in local header) still inflate cleanly.
 */
function extractZipTextEntries(buffer: ArrayBuffer, wantedNames: string[]): Map<string, string> {
  const result = new Map<string, string>();
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const wanted = new Set(wantedNames);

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

    if (!wanted.has(name)) continue;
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
        result.set(name, decoder.decode(rawSlice));
      } else if (method === 8) {
        const inflated = inflateRaw(rawSlice);
        result.set(name, decoder.decode(inflated));
      }
    } catch {
      // Ignore corrupt entry and continue safely
    }

    if (result.size === wanted.size) break;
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
  return undefined;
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

function findChildByLocalName(parent: Element, localName: string): Element | null {
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (child.localName === localName || child.tagName.endsWith(`:${localName}`)) {
      return child;
    }
  }
  return null;
}

function parseStylesFromDoc(doc: Document, outMap: Map<string, RawOdsStyle>): void {
  const styles = doc.getElementsByTagName('*');
  for (let i = 0; i < styles.length; i++) {
    const el = styles[i];
    if (el.localName !== 'style' && !el.tagName.endsWith(':style')) continue;
    const name = getAttr(el, 'name');
    if (!name) continue;

    const parent = getAttr(el, 'parent-style-name') || undefined;
    const textProps = findChildByLocalName(el, 'text-properties');
    const cellProps = findChildByLocalName(el, 'table-cell-properties');

    const fontHex = textProps ? normalizeHex(getAttr(textProps, 'color')) : undefined;
    const bgHex = cellProps ? normalizeHex(getAttr(cellProps, 'background-color')) : undefined;

    if (parent || fontHex || bgHex) {
      outMap.set(name, { parent, fontHex, bgHex });
    }
  }
}

function resolveStyle(
  styleName: string | null | undefined,
  rawStyles: Map<string, RawOdsStyle>,
  cache: Map<string, OdsCellColors>,
): OdsCellColors | undefined {
  if (!styleName) return undefined;
  const cached = cache.get(styleName);
  if (cached) return cached;

  const visited = new Set<string>();
  let cur: string | undefined = styleName;
  let fontHex: string | undefined;
  let bgHex: string | undefined;

  while (cur && !visited.has(cur)) {
    visited.add(cur);
    const s = rawStyles.get(cur);
    if (!s) break;
    if (!fontHex && s.fontHex) fontHex = s.fontHex;
    if (!bgHex && s.bgHex) bgHex = s.bgHex;
    if (fontHex && bgHex) break;
    cur = s.parent;
  }

  const resolved: OdsCellColors = { fontHex, bgHex };
  cache.set(styleName, resolved);
  return resolved;
}

function findInlineSpanFontHex(
  cell: Element,
  rawStyles: Map<string, RawOdsStyle>,
  cache: Map<string, OdsCellColors>,
): string | undefined {
  const descendants = cell.getElementsByTagName('*');
  for (let i = 0; i < descendants.length; i++) {
    const node = descendants[i];
    if (node.localName !== 'span' && !node.tagName.endsWith(':span')) continue;
    const spanStyle = getAttr(node, 'style-name');
    const colors = resolveStyle(spanStyle, rawStyles, cache);
    if (colors?.fontHex) return colors.fontHex;
  }
  return undefined;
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
    const rawStyles = new Map<string, RawOdsStyle>();

    const stylesXml = entries.get('styles.xml');
    if (stylesXml) {
      const stylesDoc = parser.parseFromString(stylesXml, 'application/xml');
      parseStylesFromDoc(stylesDoc, rawStyles);
    }

    const contentDoc = parser.parseFromString(contentXml, 'application/xml');
    parseStylesFromDoc(contentDoc, rawStyles);

    const styleCache = new Map<string, OdsCellColors>();
    const allNodes = contentDoc.getElementsByTagName('*');

    for (let t = 0; t < allNodes.length; t++) {
      const tableEl = allNodes[t];
      if (tableEl.localName !== 'table' && !tableEl.tagName.endsWith(':table')) continue;
      const sheetName = getAttr(tableEl, 'name') || '';
      if (!sheetName) continue;

      // Track column default cell styles
      const colDefaultStyles: (string | null)[] = [];
      let rowIdx = 0;

      for (let i = 0; i < tableEl.children.length; i++) {
        const child = tableEl.children[i];
        const tag = child.localName || child.tagName;

        if (tag === 'table-column' || tag.endsWith(':table-column')) {
          const repeat = Math.min(
            MAX_REPEATED_COLS,
            Math.max(1, Number.parseInt(getAttr(child, 'number-columns-repeated') || '1', 10) || 1),
          );
          const defStyle = getAttr(child, 'default-cell-style-name');
          for (let r = 0; r < repeat; r++) {
            if (colDefaultStyles.length < MAX_REPEATED_COLS) colDefaultStyles.push(defStyle);
          }
          continue;
        }

        if (tag !== 'table-row' && !tag.endsWith(':table-row')) continue;
        if (rowIdx >= MAX_REPEATED_ROWS) break;

        const rowRepeatRaw =
          Number.parseInt(getAttr(child, 'number-rows-repeated') || '1', 10) || 1;
        const rowDefaultStyle = getAttr(child, 'default-cell-style-name');

        // Skip huge empty trailing repeated rows
        const hasStyledOrContentChild = child.children.length > 0 && rowRepeatRaw < 1000;
        const rowRepeat = hasStyledOrContentChild
          ? Math.min(rowRepeatRaw, MAX_REPEATED_ROWS - rowIdx)
          : rowRepeatRaw;

        if (!hasStyledOrContentChild && rowRepeatRaw >= 1000) {
          rowIdx += rowRepeatRaw;
          continue;
        }

        // Parse row cells once, then assign across rowRepeat
        const rowCells: { colStart: number; colRepeat: number; colors: OdsCellColors }[] = [];
        let colIdx = 0;

        for (let c = 0; c < child.children.length; c++) {
          const cell = child.children[c];
          const cTag = cell.localName || cell.tagName;
          const isNormalCell = cTag === 'table-cell' || cTag.endsWith(':table-cell');
          const isCoveredCell = cTag === 'covered-table-cell' || cTag.endsWith(':covered-table-cell');
          if (!isNormalCell && !isCoveredCell) continue;

          const colRepeatRaw =
            Number.parseInt(getAttr(cell, 'number-columns-repeated') || '1', 10) || 1;
          const hasText = (cell.textContent || '').trim().length > 0;

          if (isNormalCell && (hasText || colRepeatRaw <= MAX_REPEATED_COLS)) {
            const explicitStyle = getAttr(cell, 'style-name');
            const fallbackStyle = rowDefaultStyle || colDefaultStyles[colIdx] || null;
            const resolved =
              resolveStyle(explicitStyle, rawStyles, styleCache) ||
              resolveStyle(fallbackStyle, rawStyles, styleCache);

            let fontHex = resolved?.fontHex;
            const bgHex = resolved?.bgHex;

            if (!fontHex && hasText) {
              fontHex = findInlineSpanFontHex(cell, rawStyles, styleCache);
            }

            if (fontHex || bgHex) {
              rowCells.push({
                colStart: colIdx,
                colRepeat: hasText ? Math.min(colRepeatRaw, MAX_REPEATED_COLS) : Math.min(colRepeatRaw, 50),
                colors: { fontHex, bgHex },
              });
            }
          }

          colIdx += colRepeatRaw;
          if (colIdx > MAX_REPEATED_COLS && !hasText) break;
        }

        if (rowCells.length > 0) {
          for (let rr = 0; rr < rowRepeat; rr++) {
            const targetRow = rowIdx + rr;
            if (targetRow >= MAX_REPEATED_ROWS) break;
            for (const entry of rowCells) {
              for (let cc = 0; cc < entry.colRepeat; cc++) {
                cellColors.set(`${sheetName}::${targetRow}:${entry.colStart + cc}`, entry.colors);
              }
            }
          }
        }

        rowIdx += rowRepeat;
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
  return map.get(`${sheetName}::${row0}:${col0}`);
}
