import { TestBed } from '@angular/core/testing';
import { InvoicePdfService } from './invoice-pdf.service';

describe('InvoicePdfService', () => {
  it('creates safe PDF filenames from invoice numbers', () => {
    const service = TestBed.inject(InvoicePdfService);

    expect(service.safeInvoiceNumber('INV-2026-001')).toBe('INV-2026-001');
    expect(service.safeInvoiceNumber('INV / 2026')).toBe('INV-2026');
    expect(service.safeInvoiceNumber('   ')).toBe('invoice');
  });
});
