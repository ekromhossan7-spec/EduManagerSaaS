function escapeXml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export interface ExcelExportOptions {
  filename: string;
  sheetName: string;
  title?: string;
  subtitle?: string;
  columns: string[];
  rows: Array<Array<string | number | null | undefined>>;
  numericColumns?: number[];
}

export function exportToExcelXls(options: ExcelExportOptions): void {
  const safeSheet = options.sheetName.replace(/[\\/*?:[\]]/g, '').slice(0, 31) || 'Report';
  const numericSet = new Set(options.numericColumns || []);
  const xmlRows: string[] = [];

  if (options.title) {
    xmlRows.push(
      `<Row><Cell ss:StyleID="Title"><Data ss:Type="String">${escapeXml(options.title)}</Data></Cell></Row>`
    );
  }
  if (options.subtitle) {
    xmlRows.push(
      `<Row><Cell ss:StyleID="Subtitle"><Data ss:Type="String">${escapeXml(options.subtitle)}</Data></Cell></Row>`
    );
  }
  if (options.title || options.subtitle) {
    xmlRows.push('<Row></Row>');
  }

  xmlRows.push(
    `<Row>${options.columns
      .map((col) => `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXml(col)}</Data></Cell>`)
      .join('')}</Row>`
  );

  for (const row of options.rows) {
    const cells = options.columns.map((_, idx) => {
      const val = row[idx];
      if (numericSet.has(idx) && typeof val === 'number' && Number.isFinite(val)) {
        return `<Cell ss:StyleID="Number"><Data ss:Type="Number">${val}</Data></Cell>`;
      }
      return `<Cell ss:StyleID="Cell"><Data ss:Type="String">${escapeXml(val ?? '')}</Data></Cell>`;
    });
    xmlRows.push(`<Row>${cells.join('')}</Row>`);
  }

  const workbookXml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Title"><Font ss:Bold="1" ss:Size="13"/></Style>
  <Style ss:ID="Subtitle"><Font ss:Size="10" ss:Color="#475569"/></Style>
  <Style ss:ID="Header"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#1E293B" ss:Pattern="Solid"/></Style>
  <Style ss:ID="Cell"><Alignment ss:Vertical="Top" ss:WrapText="1"/></Style>
  <Style ss:ID="Number"><NumberFormat ss:Format="#,##0.00"/></Style>
 </Styles>
 <Worksheet ss:Name="${escapeXml(safeSheet)}">
  <Table>
   ${xmlRows.join('\n   ')}
  </Table>
 </Worksheet>
</Workbook>`;

  const blob = new Blob([workbookXml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = options.filename.endsWith('.xls') ? options.filename : `${options.filename}.xls`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
