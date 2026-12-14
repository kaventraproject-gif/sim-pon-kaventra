export async function workbookBytes(headers: string[], rows: unknown[][]) {
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Laporan', { views: [{ state: 'frozen', ySplit: 1 }] });
  const cellValue = (value: unknown) => {
    if (value == null) return '';
    if (typeof value === 'number') return Number.isFinite(value) ? value : '';
    if (typeof value === 'boolean') return value;
    const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
    if (text.length > 32767) throw Error('Ada isian melebihi batas sel Excel.');
    return text;
  };
  sheet.addRow(headers);
  for (const row of rows) sheet.addRow(row.map(cellValue));
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF26624B' } };
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: rows.length + 1, column: headers.length } };
  for (const column of sheet.columns) {
    let width = 12;
    column.eachCell?.(cell => {
      width = Math.max(width, Math.min(42, String(cell.value ?? '').length + 2));
      cell.alignment = { vertical: 'top', wrapText: true };
      if (typeof cell.value === 'string') cell.numFmt = '@';
    });
    column.width = width;
  }
  return workbook.xlsx.writeBuffer();
}

export async function downloadWorkbook(filename: string, headers: string[], rows: unknown[][]) {
  const bytes = await workbookBytes(headers, rows);
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  }));
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

