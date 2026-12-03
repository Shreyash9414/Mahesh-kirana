function escapePdfText(str) {
  return String(str || '')
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/**
 * Generates a valid multi-page PDF 1.4 document with clean tabular rows using built-in Helvetica fonts.
 */
export function buildSimplePdfBuffer({ title, subtitle = '', columns = [], rows = [] }) {
  const lines = [];
  lines.push({ text: title || 'Mahesh Kirana Store Report', bold: true, size: 14 });
  if (subtitle) {
    lines.push({ text: subtitle, bold: false, size: 9 });
  }
  lines.push({ text: `Generated: ${new Date().toLocaleString('en-IN')}`, bold: false, size: 8 });
  lines.push({ text: '----------------------------------------------------------------------------------------------', bold: false, size: 8 });

  if (columns.length > 0) {
    const headerLine = columns.map((c) => String(c.label || c.key).slice(0, c.width || 18).padEnd(c.width || 18, ' ')).join(' | ');
    lines.push({ text: headerLine, bold: true, size: 8 });
    lines.push({ text: '----------------------------------------------------------------------------------------------', bold: false, size: 8 });
  }

  for (const row of rows) {
    if (columns.length > 0) {
      const rowText = columns
        .map((c) => {
          const val = row[c.key] === undefined || row[c.key] === null ? '' : String(row[c.key]);
          return val.slice(0, c.width || 18).padEnd(c.width || 18, ' ');
        })
        .join(' | ');
      lines.push({ text: rowText, bold: false, size: 8 });
    } else {
      lines.push({ text: String(row), bold: false, size: 9 });
    }
  }

  const linesPerPage = 46;
  const pages = [];
  for (let i = 0; i < lines.length; i += linesPerPage) {
    pages.push(lines.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) {
    pages.push([{ text: 'No records available for selected filters.', bold: false, size: 10 }]);
  }

  const objects = [];
  const addObj = (body) => {
    objects.push(body);
    return objects.length;
  };

  const catalogObjId = addObj(''); // placeholder 1
  const pagesObjId = addObj(''); // placeholder 2
  const fontRegularId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>');
  const fontBoldId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>');

  const pageIds = [];
  for (const pageLines of pages) {
    const ops = ['BT'];
    let y = 760;
    for (const ln of pageLines) {
      const fontName = ln.bold ? '/F2' : '/F1';
      ops.push(`${fontName} ${ln.size} Tf`);
      ops.push(`1 0 0 1 36 ${y} Tm`);
      ops.push(`(${escapePdfText(ln.text)}) Tj`);
      y -= ln.size + 6;
    }
    ops.push('ET');
    const stream = ops.join('\n');
    const contentId = addObj(`<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream`);
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesObjId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  objects[catalogObjId - 1] = `<< /Type /Catalog /Pages ${pagesObjId} 0 R >>`;
  objects[pagesObjId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefStart = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogObjId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}

