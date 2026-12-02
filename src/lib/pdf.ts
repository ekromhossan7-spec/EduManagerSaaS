import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface PdfReportColumn {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  mono?: boolean;
}

export interface PdfReportSummaryItem {
  label: string;
  value: string;
}

export interface TableReportPdfOptions {
  filename?: string;
  title: string;
  subtitle?: string;
  institutionName: string;
  institutionCode?: string;
  institutionLogoUrl?: string;
  institutionAddress?: string;
  institutionPhone?: string;
  dateRangeLabel?: string;
  dateRangePrefix?: string;
  totalRecordsLabel?: string;
  totalCount?: number;
  generatedBy?: string;
  summaryItems?: PdfReportSummaryItem[];
  columns: PdfReportColumn[];
  rows: Array<Record<string, string | number | null | undefined>>;
  footerNote?: string;
}

export interface InvoicePdfData {
  organization: {
    name: string;
    email: string;
    phone?: string;
    address?: string;
    logo_url?: string;
    currency?: string;
  };
  invoice: {
    invoice_number: string;
    internal_txn_id: string;
    gateway_txn_id?: string;
    payment_method: string;
    total_amount: number;
    status: string;
    notes?: string;
    created_at: string;
    student_name: string;
    student_code?: string;
    roll_number?: string;
    class_name?: string;
    section_name?: string;
    collected_by_name?: string;
    bank_name?: string;
    bank_account_number?: string;
  };
  items: Array<{
    purpose_name: string;
    purpose_code: string;
    billing_period: string;
    paid_item_amount: number;
  }>;
}

function sanitizePdfText(value: unknown): string {
  if (value === null || value === undefined) return '—';
  const raw = String(value)
    .replace(/\u09F3/g, 'BDT ')
    .replace(/\u2192/g, '->')
    .replace(/\u2022/g, '-')
    .replace(/[\r\n]+/g, ' ')
    .trim();
  return raw || '—';
}

function buildSafeFilename(rawName: string, fallback = 'report'): string {
  const base = rawName
    .toLowerCase()
    .replace(/\.pdf$/i, '')
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return `${base || fallback}.pdf`;
}

function triggerPdfDownload(doc: jsPDF, filename: string): void {
  const safeName = buildSafeFilename(filename);
  const blob = doc.output('blob');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName;
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
}

async function loadImageAsPngDataUrl(src?: string): Promise<string | null> {
  if (!src || !src.trim()) return null;
  const trimmed = src.trim();
  if (trimmed.startsWith('data:image/png;base64,') || trimmed.startsWith('data:image/jpeg;base64,')) {
    return trimmed;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 2000);

    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        const size = 96;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, size, size);
        const scale = Math.min(size / img.naturalWidth, size / img.naturalHeight);
        const drawW = img.naturalWidth * scale;
        const drawH = img.naturalHeight * scale;
        ctx.drawImage(img, (size - drawW) / 2, (size - drawH) / 2, drawW, drawH);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };

    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };

    img.src = trimmed;
  });
}

function drawMonogramBadge(doc: jsPDF, x: number, y: number, size: number, label: string): void {
  const initials = (label || 'ED')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] || '')
    .join('')
    .toUpperCase() || 'ED';
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(x, y, size, size, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(255, 255, 255);
  doc.text(initials, x + size / 2, y + size / 2 + 1.3, { align: 'center' });
}

export async function downloadTableReportPdf(options: TableReportPdfOptions): Promise<void> {
  const orientation = options.columns.length >= 6 ? 'landscape' : 'portrait';
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;
  let cursorY = 12;

  const logoDataUrl = await loadImageAsPngDataUrl(options.institutionLogoUrl);
  const logoSize = 12;

  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'PNG', marginX, cursorY, logoSize, logoSize);
    } catch {
      drawMonogramBadge(doc, marginX, cursorY, logoSize, options.institutionName);
    }
  } else {
    drawMonogramBadge(doc, marginX, cursorY, logoSize, options.institutionName);
  }

  const instTitle = sanitizePdfText(
    options.institutionCode
      ? `${options.institutionName} (${options.institutionCode})`
      : options.institutionName
  );
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(instTitle, marginX + logoSize + 4, cursorY + 4.5, {
    maxWidth: contentWidth * 0.56,
  });

  const contactLine = [options.institutionAddress, options.institutionPhone]
    .filter((v) => v && v.trim())
    .join(' · ');
  if (contactLine) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(sanitizePdfText(contactLine), marginX + logoSize + 4, cursorY + 9.5, {
      maxWidth: contentWidth * 0.56,
    });
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(sanitizePdfText(options.title).toUpperCase(), pageWidth - marginX, cursorY + 4.5, {
    align: 'right',
    maxWidth: contentWidth * 0.38,
  });

  if (options.subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(sanitizePdfText(options.subtitle), pageWidth - marginX, cursorY + 9.5, {
      align: 'right',
      maxWidth: contentWidth * 0.38,
    });
  }

  cursorY += logoSize + 4;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
  cursorY += 4;

  // Metadata strip
  const generatedTimestamp = new Date().toLocaleString();
  const totalCount = options.totalCount ?? options.rows.length;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, cursorY, contentWidth, 9, 1, 1, 'FD');

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  const filterLabel = `${options.dateRangePrefix || 'Period / Filter'}: ${sanitizePdfText(
    options.dateRangeLabel || 'All Available Records'
  )}`;
  doc.text(filterLabel, marginX + 3, cursorY + 5.7, { maxWidth: contentWidth * 0.45 });

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.text(
    `${options.totalRecordsLabel || 'Total Records'}: ${totalCount}`,
    marginX + contentWidth * 0.55,
    cursorY + 5.7
  );

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Generated: ${generatedTimestamp}`, pageWidth - marginX - 3, cursorY + 5.7, {
    align: 'right',
  });
  cursorY += 12;

  // Optional Summary KPI Cards
  if (options.summaryItems && options.summaryItems.length > 0) {
    const items = options.summaryItems;
    const colsPerRow = Math.min(4, items.length);
    const gap = 3;
    const boxWidth = (contentWidth - gap * (colsPerRow - 1)) / colsPerRow;
    const boxHeight = 13;

    items.forEach((item, idx) => {
      const colIdx = idx % colsPerRow;
      const rowIdx = Math.floor(idx / colsPerRow);
      const bx = marginX + colIdx * (boxWidth + gap);
      const by = cursorY + rowIdx * (boxHeight + gap);

      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(bx, by, boxWidth, boxHeight, 1, 1, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(100, 116, 139);
      doc.text(sanitizePdfText(item.label).toUpperCase(), bx + 3, by + 4.5, {
        maxWidth: boxWidth - 6,
      });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text(sanitizePdfText(item.value), bx + 3, by + 10, {
        maxWidth: boxWidth - 6,
      });
    });

    const totalKpiRows = Math.ceil(items.length / colsPerRow);
    cursorY += totalKpiRows * (boxHeight + gap) + 1;
  }

  const columnStyles: Record<number, { halign?: 'left' | 'right' | 'center' }> = {};
  options.columns.forEach((col, index) => {
    if (col.align) {
      columnStyles[index] = { halign: col.align };
    }
  });

  const headRow = options.columns.map((col) => sanitizePdfText(col.label));
  const bodyRows =
    options.rows.length > 0
      ? options.rows.map((row) => options.columns.map((col) => sanitizePdfText(row[col.key])))
      : [[
          {
            content: 'No matching records for the selected filters.',
            colSpan: options.columns.length,
            styles: { halign: 'center' as const, textColor: [100, 116, 139] as [number, number, number] },
          },
        ]];

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX, bottom: 16 },
    head: [headRow],
    body: bodyRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: orientation === 'landscape' ? 8 : 8.5,
      cellPadding: 2.3,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [51, 65, 85],
      fontStyle: 'bold',
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
    },
    alternateRowStyles: {
      fillColor: [252, 253, 255],
    },
    columnStyles,
    didDrawPage: (hookData) => {
      const pageCount = doc.getNumberOfPages();
      const pageHeight = doc.internal.pageSize.getHeight();
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(marginX, pageHeight - 12, pageWidth - marginX, pageHeight - 12);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      const footerLeft = sanitizePdfText(
        options.footerNote || `${options.institutionName} — Official System Generated Report`
      );
      doc.text(footerLeft, marginX, pageHeight - 7.5, { maxWidth: contentWidth * 0.65 });

      const footerRight = `${options.generatedBy ? `Prepared by ${sanitizePdfText(options.generatedBy)} · ` : ''}Page ${hookData.pageNumber} of ${pageCount}`;
      doc.text(footerRight, pageWidth - marginX, pageHeight - 7.5, { align: 'right' });
    },
  });

  // Update total page count cleanly across all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    const pageHeight = doc.internal.pageSize.getHeight();
    doc.setFillColor(255, 255, 255);
    doc.rect(pageWidth - marginX - 55, pageHeight - 11, 55, 6, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    const footerRight = `${options.generatedBy ? `Prepared by ${sanitizePdfText(options.generatedBy)} · ` : ''}Page ${p} of ${totalPages}`;
    doc.text(footerRight, pageWidth - marginX, pageHeight - 7.5, { align: 'right' });
  }

  const dateSuffix = new Date().toISOString().slice(0, 10);
  triggerPdfDownload(doc, options.filename || `${options.title}-${dateSuffix}`);
}

export async function downloadFeeInvoicePdf(data: InvoicePdfData): Promise<void> {
  const { organization, invoice, items } = data;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  let cursorY = 14;

  const logoDataUrl = await loadImageAsPngDataUrl(organization.logo_url);
  const logoSize = 12;

  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'PNG', marginX, cursorY, logoSize, logoSize);
    } catch {
      drawMonogramBadge(doc, marginX, cursorY, logoSize, organization.name);
    }
  } else {
    drawMonogramBadge(doc, marginX, cursorY, logoSize, organization.name);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(sanitizePdfText(organization.name), marginX + logoSize + 4, cursorY + 4.5, {
    maxWidth: contentWidth * 0.56,
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  const orgAddress = sanitizePdfText(organization.address || organization.email);
  const orgContact = sanitizePdfText(
    [organization.email, organization.phone].filter(Boolean).join(' · ')
  );
  doc.text(orgAddress, marginX + logoSize + 4, cursorY + 9, { maxWidth: contentWidth * 0.56 });
  doc.text(orgContact, marginX + logoSize + 4, cursorY + 13, { maxWidth: contentWidth * 0.56 });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('OFFICIAL FEE RECEIPT', pageWidth - marginX, cursorY + 3.5, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(sanitizePdfText(invoice.invoice_number), pageWidth - marginX, cursorY + 8.5, {
    align: 'right',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(sanitizePdfText(invoice.internal_txn_id), pageWidth - marginX, cursorY + 13, {
    align: 'right',
  });

  cursorY += 18;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.4);
  doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
  cursorY += 6;

  // Student & Payment Summary Grid
  const colW = contentWidth / 4;
  const infoBlocks: Array<{ label: string; value: string; sub?: string }> = [
    { label: 'Student Name', value: sanitizePdfText(invoice.student_name) },
    {
      label: 'Student ID & Roll',
      value: `${sanitizePdfText(invoice.student_code)} · Roll ${sanitizePdfText(invoice.roll_number)}`,
    },
    {
      label: 'Class / Section',
      value: `${sanitizePdfText(invoice.class_name)}${invoice.section_name ? ` (${sanitizePdfText(invoice.section_name)})` : ''}`,
    },
    {
      label: 'Payment Method',
      value: `${sanitizePdfText(invoice.payment_method).replace(/_/g, ' ').toUpperCase()} · ${sanitizePdfText(invoice.status).toUpperCase()}`,
      sub: invoice.bank_name
        ? `${sanitizePdfText(invoice.bank_name)} (${sanitizePdfText(invoice.bank_account_number)})`
        : undefined,
    },
  ];

  infoBlocks.forEach((blk, idx) => {
    const bx = marginX + idx * colW;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(blk.label, bx, cursorY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(blk.value, bx, cursorY + 4.5, { maxWidth: colW - 3 });

    if (blk.sub) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(blk.sub, bx, cursorY + 10.5, { maxWidth: colW - 3 });
    }
  });

  cursorY += 16;

  const currency = organization.currency || 'BDT';
  const formatAmount = (amt: number) =>
    `${currency} ${Number(amt || 0).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX, bottom: 20 },
    head: [['Fee Purpose', 'Code', 'Billing Period', 'Amount Paid']],
    body: items.map((item) => [
      sanitizePdfText(item.purpose_name),
      sanitizePdfText(item.purpose_code),
      sanitizePdfText(item.billing_period),
      formatAmount(item.paid_item_amount),
    ]),
    foot: [
      [
        {
          content: `Total Paid (${currency})`,
          colSpan: 3,
          styles: { halign: 'right' as const, fontStyle: 'bold' as const },
        },
        {
          content: formatAmount(invoice.total_amount),
          styles: { halign: 'right' as const, fontStyle: 'bold' as const },
        },
      ],
    ],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 9,
      cellPadding: 2.8,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [248, 250, 252],
      textColor: [71, 85, 105],
      fontStyle: 'bold',
    },
    footStyles: {
      fillColor: [248, 250, 252],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
    },
    columnStyles: {
      3: { halign: 'right' },
    },
  });

  const lastTable = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable;
  const afterTableY = (lastTable?.finalY ?? cursorY + 30) + 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  const dateText = `Date: ${sanitizePdfText(invoice.created_at.slice(0, 19).replace('T', ' '))}`;
  doc.text(dateText, marginX, afterTableY);

  if (invoice.gateway_txn_id) {
    doc.text(
      `Gateway / Ref: ${sanitizePdfText(invoice.gateway_txn_id)}`,
      marginX + contentWidth * 0.42,
      afterTableY
    );
  }
  if (invoice.collected_by_name) {
    doc.text(
      `Collected / Verified By: ${sanitizePdfText(invoice.collected_by_name)}`,
      pageWidth - marginX,
      afterTableY,
      { align: 'right' }
    );
  }

  doc.setDrawColor(226, 232, 240);
  doc.line(marginX, pageHeight - 14, pageWidth - marginX, pageHeight - 14);
  doc.setFontSize(7.5);
  doc.text(`${sanitizePdfText(organization.name)} — Official Fee Payment Receipt`, marginX, pageHeight - 9);
  doc.text('Page 1 of 1', pageWidth - marginX, pageHeight - 9, { align: 'right' });

  triggerPdfDownload(doc, `Invoice-${invoice.invoice_number}`);
}
