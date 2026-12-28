// Tek sayfalık .xlsx dosyası üretir — tarayıcıda ve Node testinde ortak kullanılır.
// Kitaplık gerekmez: xlsx, içinde XML dosyaları olan bir zip'tir; burada sıkıştırılmadan yazılır.
(function (root) {
  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org/', DOC = NS + 'officeDocument/2006/relationships', MAIN = `xmlns="${NS}spreadsheetml/2006/main"`;
  const esc = s => String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const TABLE = Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? c >>> 1 ^ 0xEDB88320 : c >>> 1; return c; });
  function crc32(bytes) { let c = -1; for (const x of bytes) c = TABLE[(c ^ x) & 255] ^ c >>> 8; return ~c >>> 0; }

  // files: { ad: metin } → zip dosyasının baytları
  function zip(files) {
    const le = (size, v) => Array.from({ length: size }, (_, i) => v >>> 8 * i & 255), enc = new TextEncoder();
    const parts = [], dir = []; let at = 0;
    for (const [name, text] of Object.entries(files)) {
      const n = enc.encode(name), body = enc.encode(text);
      // sürüm 2.0, bayrak yok, sıkıştırma yok, tarih 1 Ocak 1980, CRC, iki boyut, ad uzunluğu, ek alan yok
      const info = [...le(2, 20), ...le(2, 0), ...le(2, 0), ...le(2, 0), ...le(2, 33), ...le(4, crc32(body)), ...le(4, body.length), ...le(4, body.length), ...le(2, n.length), ...le(2, 0)];
      parts.push([...le(4, 0x04034b50), ...info, ...n], body);
      dir.push(...le(4, 0x02014b50), ...le(2, 20), ...info, ...le(2, 0), ...le(2, 0), ...le(2, 0), ...le(4, 0), ...le(4, at), ...n);
      at += 30 + n.length + body.length;
    }
    const count = Object.keys(files).length;
    parts.push(dir, [...le(4, 0x06054b50), ...le(4, 0), ...le(2, count), ...le(2, count), ...le(4, dir.length), ...le(4, at), ...le(2, 0)]);
    const out = new Uint8Array(parts.reduce((t, p) => t + p.length, 0));
    let pos = 0; for (const p of parts) { out.set(p, pos); pos += p.length; }
    return out;
  }

  // 0 → A, 26 → AA
  function col(i) { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; }

  // rows: hücre ya değer ya da { v, bg, fg, b } (renkler #rrggbb, b: kalın). İlk satır başlıktır; ilk satır ve ilk sütun kaydırınca sabit kalır.
  // widths: sütun genişlikleri; eksik kalan sütunlar 5.5
  function xlsx(sheet, rows, widths = []) {
    const styles = [''], fonts = [], fills = [], xfs = [];
    const style = (c, header, first) => {
      const b = header || c.b, key = [c.bg, c.fg, b, header, first].join();
      let i = styles.indexOf(key);
      if (i < 0) {
        i = styles.push(key) - 1;
        const argb = x => 'FF' + x.slice(1).toUpperCase();
        fonts.push(`<font>${b ? '<b/>' : ''}<sz val="10"/><color rgb="${argb(c.fg || '#1e293b')}"/><name val="Calibri"/></font>`);
        fills.push(c.bg ? `<fill><patternFill patternType="solid"><fgColor rgb="${argb(c.bg)}"/><bgColor indexed="64"/></patternFill></fill>` : '<fill><patternFill patternType="none"/></fill>');
        xfs.push(`<xf numFmtId="0" fontId="${i}" fillId="${i + 1}" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${first ? 'left' : 'center'}" vertical="center"${header ? ' wrapText="1"' : ''}/></xf>`);
      }
      return i;
    };
    const body = rows.map((row, r) => `<row r="${r + 1}" ht="${r ? 18 : 30}" customHeight="1">` + row.map((x, i) => {
      const c = x !== null && typeof x === 'object' ? x : { v: x }, at = `<c r="${col(i)}${r + 1}" s="${style(c, r === 0, i === 0)}"`;
      if (typeof c.v === 'number') return `${at}><v>${c.v}</v></c>`;
      return c.v ? `${at} t="inlineStr"><is><t xml:space="preserve">${esc(c.v)}</t></is></c>` : at + '/>';
    }).join('') + '</row>').join('');
    const side = ['left', 'right', 'top', 'bottom'].map(s => `<${s} style="thin"><color rgb="FFCBD5E1"/></${s}>`).join('');
    const rel = (type, target) => `${XML}<Relationships xmlns="${NS}package/2006/relationships"><Relationship Id="rId1" Type="${DOC}/${type}" Target="${target}"/>`;
    return zip({
      '[Content_Types].xml': `${XML}<Types xmlns="${NS}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
        [['workbook', 'sheet.main'], ['worksheets/sheet1', 'worksheet'], ['styles', 'styles']].map(([f, t]) => `<Override PartName="/xl/${f}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${t}+xml"/>`).join('') + '</Types>',
      '_rels/.rels': rel('officeDocument', 'xl/workbook.xml') + '</Relationships>',
      'xl/workbook.xml': `${XML}<workbook ${MAIN} xmlns:r="${DOC}"><sheets><sheet name="${esc(sheet)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      'xl/_rels/workbook.xml.rels': rel('worksheet', 'worksheets/sheet1.xml') + `<Relationship Id="rId2" Type="${DOC}/styles" Target="styles.xml"/></Relationships>`,
      'xl/worksheets/sheet1.xml': `${XML}<worksheet ${MAIN}><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>` +
        '<sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>' +
        `<cols>${rows[0].map((_, i) => `<col min="${i + 1}" max="${i + 1}" width="${widths[i] || 5.5}" customWidth="1"/>`).join('')}</cols><sheetData>${body}</sheetData>` +
        '<pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>',
      'xl/styles.xml': `${XML}<styleSheet ${MAIN}><fonts count="${fonts.length + 1}"><font><sz val="10"/><name val="Calibri"/></font>${fonts.join('')}</fonts>` +
        `<fills count="${fills.length + 2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fills.join('')}</fills>` +
        `<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${side}<diagonal/></border></borders>` +
        `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length + 1}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    });
  }

  if (typeof module !== 'undefined') module.exports = { xlsx }; else root.xlsx = xlsx;
})(this);
