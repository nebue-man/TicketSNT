import { describe, it, expect } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import { writeXlsx, tabNames, columnName, type Sheet } from './write-xlsx'

function parts(sheets: Sheet[]) {
  const files = unzipSync(writeXlsx(sheets))
  return (name: string) => strFromU8(files[name])
}

describe('writeXlsx', () => {
  it('writes every part Excel needs, one worksheet per sheet, tabs in order', () => {
    const files = unzipSync(writeXlsx([{ name: 'Summary', rows: [['a']] }, { name: 'VIP', rows: [['b']] }]))
    expect(Object.keys(files).sort()).toEqual([
      '[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml',
      'xl/workbook.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml',
    ])
    const workbook = strFromU8(files['xl/workbook.xml'])
    expect(workbook.indexOf('name="Summary"')).toBeLessThan(workbook.indexOf('name="VIP"'))
  })

  it('keeps phone numbers and NICs as text, so leading zeros stay', () => {
    const sheet = parts([{ name: 'S', rows: [['0771234567', '200012345678', 3]] }])('xl/worksheets/sheet1.xml')
    expect(sheet).toContain('<c r="A1" t="inlineStr"><is><t xml:space="preserve">0771234567</t></is></c>')
    expect(sheet).toContain('<c r="B1" t="inlineStr"><is><t xml:space="preserve">200012345678</t></is></c>')
    expect(sheet).toContain('<c r="C1"><v>3</v></c>')
  })

  it('escapes XML and drops characters XML cannot hold', () => {
    const sheet = parts([{ name: 'S', rows: [['<A & "B">\u0007']] }])('xl/worksheets/sheet1.xml')
    expect(sheet).toContain('&lt;A &amp; &quot;B&quot;&gt;</t>')
  })

  it('marks bold cells with the bold style and leaves blanks out', () => {
    const sheet = parts([{ name: 'S', rows: [[{ value: 'Total', bold: true }, null, '']] }])('xl/worksheets/sheet1.xml')
    expect(sheet).toContain('<row r="1"><c r="A1" s="1" t="inlineStr"><is><t xml:space="preserve">Total</t></is></c></row>')
  })

  it('freezes the header row and puts filter buttons on it, up to the last row given', () => {
    const get = parts([{
      name: "Bob's VIP", rows: [['H1', 'H2'], ['a', 'b'], ['c', 'd'], ['Total']],
      freezeRows: 1, filter: { headerRow: 1, lastRow: 3 },
    }])
    const sheet = get('xl/worksheets/sheet1.xml')
    expect(sheet).toContain('<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>')
    expect(sheet).toContain('<autoFilter ref="A1:B3"/>')
    expect(get('xl/workbook.xml')).toContain(`localSheetId="0" hidden="1">'Bob''s VIP'!$A$1:$B$3</definedName>`)
  })

  it('refuses a workbook with no sheets', () => {
    expect(() => writeXlsx([])).toThrow()
  })
})

describe('columnName', () => {
  it.each([[0, 'A'], [11, 'L'], [25, 'Z'], [26, 'AA'], [51, 'AZ'], [52, 'BA'], [701, 'ZZ'], [702, 'AAA']])(
    '%i is %s', (i, name) => { expect(columnName(i)).toBe(name) })
})

describe('tabNames', () => {
  it('replaces characters Excel does not allow in tab names', () => {
    expect(tabNames(['VIP [Front] / Left: *A?\\'])).toEqual(['VIP -Front- - Left- -A--'])
  })

  it('cuts names to 31 characters', () => {
    expect(tabNames(['A very long tier name that goes on and on'])[0]).toBe('A very long tier name that goes')
  })

  it('makes repeated names unique, ignoring case, still within 31 characters', () => {
    expect(tabNames(['Summary', 'summary', 'VIP', 'VIP'])).toEqual(['Summary', 'summary (2)', 'VIP', 'VIP (2)'])
    const long = 'x'.repeat(40)
    expect(tabNames([long, long])).toEqual(['x'.repeat(31), `${'x'.repeat(27)} (2)`])
  })

  it('never gives a blank name, an apostrophe at either end or the reserved History', () => {
    expect(tabNames(['   ', "'Quoted'", 'History'])).toEqual(['Sheet', 'Quoted', 'History-'])
  })
})
