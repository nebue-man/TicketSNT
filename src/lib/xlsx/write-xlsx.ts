// A small .xlsx writer: just enough for the Buyers sheet (ADR-0010). An .xlsx is
// a zip of XML parts. Cells are text, whole numbers or blank, optionally bold.
// Text is always stored as text, so phone numbers and NICs keep their leading
// zeros and never turn into scientific notation.
import { zipSync, strToU8 } from 'fflate'

export type Cell = string | number | null | { value: string | number | null; bold: true }

export interface Sheet {
  /** Already a valid, unique Excel tab name (see tabNames). */
  name: string
  rows: Cell[][]
  /** Column widths in characters. */
  widths?: number[]
  /** Keep this row (1-based) and those above it in view when scrolling. */
  freezeRows?: number
  /** Filter buttons on this header row, covering the rows down to lastRow (1-based). */
  filter?: { headerRow: number; lastRow: number }
}

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PKG_REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships'

/** Builds the .xlsx file. Sheets appear as tabs in the order given. */
export function writeXlsx(sheets: Sheet[]): Uint8Array {
  if (sheets.length === 0) throw new Error('An .xlsx needs at least one sheet')
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(contentTypes(sheets.length)),
    '_rels/.rels': strToU8(XML_HEAD +
      `<Relationships xmlns="${PKG_REL_NS}">` +
      `<Relationship Id="rId1" Type="${REL_NS}/officeDocument" Target="xl/workbook.xml"/>` +
      '</Relationships>'),
    'xl/workbook.xml': strToU8(workbook(sheets)),
    'xl/_rels/workbook.xml.rels': strToU8(workbookRels(sheets.length)),
    'xl/styles.xml': strToU8(STYLES),
  }
  sheets.forEach((sheet, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(worksheet(sheet)) })
  return zipSync(files, { level: 6 })
}

function contentTypes(count: number) {
  const sheetTypes = Array.from({ length: count }, (_, i) =>
    `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
  return XML_HEAD +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    sheetTypes + '</Types>'
}

function workbook(sheets: Sheet[]) {
  const tabs = sheets.map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')
  // Excel wants a hidden defined name for each sheet's filter range.
  const filters = sheets.map((s, i) => {
    const ref = filterRef(s)
    if (!ref) return ''
    const [from, to] = ref.split(':').map(absolute)
    return `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${escapeXml(s.name.replace(/'/g, "''"))}'!${from}:${to}</definedName>`
  }).join('')
  return XML_HEAD +
    `<workbook xmlns="${MAIN_NS}" xmlns:r="${REL_NS}"><sheets>${tabs}</sheets>` +
    (filters ? `<definedNames>${filters}</definedNames>` : '') + '</workbook>'
}

function workbookRels(count: number) {
  const sheetRels = Array.from({ length: count }, (_, i) =>
    `<Relationship Id="rId${i + 1}" Type="${REL_NS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
  return XML_HEAD + `<Relationships xmlns="${PKG_REL_NS}">${sheetRels}` +
    `<Relationship Id="rId${count + 1}" Type="${REL_NS}/styles" Target="styles.xml"/></Relationships>`
}

// Style 0: normal. Style 1: bold.
const STYLES = XML_HEAD +
  `<styleSheet xmlns="${MAIN_NS}">` +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
  '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  '</styleSheet>'

function worksheet(sheet: Sheet) {
  const views = sheet.freezeRows
    ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${sheet.freezeRows}" topLeftCell="A${sheet.freezeRows + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    : ''
  const cols = sheet.widths?.length
    ? `<cols>${sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
    : ''
  const rows = sheet.rows.map((row, r) => {
    const cells = row.map((cell, c) => cellXml(cell, `${columnName(c)}${r + 1}`)).join('')
    return `<row r="${r + 1}">${cells}</row>`
  }).join('')
  const ref = filterRef(sheet)
  return XML_HEAD + `<worksheet xmlns="${MAIN_NS}">${views}${cols}<sheetData>${rows}</sheetData>` +
    (ref ? `<autoFilter ref="${ref}"/>` : '') + '</worksheet>'
}

function cellXml(cell: Cell, ref: string) {
  const bold = cell !== null && typeof cell === 'object'
  const value = bold ? cell.value : cell
  const style = bold ? ' s="1"' : ''
  if (value === null || value === '') return bold ? `<c r="${ref}"${style}/>` : ''
  if (typeof value === 'number') return `<c r="${ref}"${style}><v>${value}</v></c>`
  return `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`
}

/** The filter range: from the header row down to lastRow, across the header's width. */
function filterRef(sheet: Sheet): string | null {
  if (!sheet.filter) return null
  const { headerRow, lastRow } = sheet.filter
  const width = sheet.rows[headerRow - 1]?.length
  if (!width) return null
  return `A${headerRow}:${columnName(width - 1)}${Math.max(headerRow, lastRow)}`
}

function absolute(ref: string) {
  const [, col, row] = /^([A-Z]+)(\d+)$/.exec(ref)!
  return `$${col}$${row}`
}

/** 0 → A, 25 → Z, 26 → AA. */
export function columnName(index: number): string {
  let name = ''
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name
  return name
}

function escapeXml(text: string) {
  return text
    // Characters XML 1.0 can't hold at all.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/**
 * Excel tab names from any names: at most 31 characters, none of [ ] : * ? / \
 * (each becomes -), no apostrophe at either end, never blank, and unique
 * ignoring case (a repeat gets " (2)", " (3)"…). "History" is reserved.
 */
export function tabNames(wanted: string[]): string[] {
  const taken = new Set<string>()
  return wanted.map(raw => {
    let base = raw.replace(/[[\]:*?/\\]/g, '-').replace(/\s+/g, ' ').trim().replace(/^'+|'+$/g, '').trim()
    if (!base) base = 'Sheet'
    if (base.toLowerCase() === 'history') base = 'History-'
    let name = base.slice(0, 31).trim()
    for (let n = 2; taken.has(name.toLowerCase()); n++) {
      const suffix = ` (${n})`
      name = base.slice(0, 31 - suffix.length).trim() + suffix
    }
    taken.add(name.toLowerCase())
    return name
  })
}
