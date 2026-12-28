import { Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class InvoicePdfService {
  async export(element: HTMLElement, invoiceNumber: string): Promise<void> {
    const [html2canvasModule, jspdfModule] = await Promise.all([
      import('html2canvas'),
      import('jspdf')
    ]);
    const html2canvas = html2canvasModule.default;
    const { jsPDF } = jspdfModule;
    const canvas = await html2canvas(element, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      scrollX: 0,
      scrollY: -window.scrollY
    });
    const imageData = canvas.toDataURL('image/png');
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true
    });
    const pageWidth = 210;
    const pageHeight = 297;
    const margin = 10;
    const contentWidth = pageWidth - margin * 2;
    const contentHeight = pageHeight - margin * 2;
    const imageHeight = canvas.height * contentWidth / canvas.width;
    const pageCount = Math.max(1, Math.ceil(imageHeight / contentHeight));

    for (let page = 0; page < pageCount; page++) {
      if (page > 0) pdf.addPage();
      pdf.addImage(
        imageData,
        'PNG',
        margin,
        margin - page * contentHeight,
        contentWidth,
        imageHeight,
        undefined,
        'FAST');
    }

    pdf.save(`invoice-${this.safeInvoiceNumber(invoiceNumber)}.pdf`);
  }

  safeInvoiceNumber(invoiceNumber: string): string {
    return invoiceNumber.trim().replace(/[^a-z0-9_-]+/gi, '-') || 'invoice';
  }
}
