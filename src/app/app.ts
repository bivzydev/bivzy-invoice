import { Component, OnInit, Inject, PLATFORM_ID, inject } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';

interface InvoiceItem {
  description: string;
  hsn: string;
  qty: number;
  rate: number;
  gstRate: number;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="container">
      <header class="no-print">
        <div class="brand">
          <span class="logo">Bivzy Invoice</span>
          <span class="badge">Free GST Billing • Indian SMBs</span>
        </div>
        <nav>
          <a href="https://bivzy.com">Bivzy Home</a>
          <a href="https://format.bivzy.com">Format</a>
          <a href="https://hooks.bivzy.com">Hooks</a>
        </nav>
      </header>

      <div class="toolbar no-print">
        <div class="info-text">
          Tax Mode: <strong>{{ isIntraState ? 'Intra-State (CGST + SGST)' : 'Inter-State (IGST)' }}</strong>
        </div>
        <div class="actions">
          <button class="btn-secondary" (click)="saveSellerProfile()">{{ saveText }}</button>
          <button class="btn-secondary" (click)="resetInvoice()">New Invoice</button>
          <button class="btn-secondary" (click)="saveInvoice()">Save Invoice</button>
          <button class="btn-primary" (click)="printPdf()">Download / Print PDF</button>
        </div>
      </div>

      <div class="invoice-sheet">
        <div class="invoice-top">
          <div>
            <h1 class="doc-title">TAX INVOICE</h1>
            <div class="meta-row">
              <label>Invoice #:</label>
              <input type="text" [(ngModel)]="invoiceNumber" class="inline-input" />
            </div>
            <div class="meta-row">
              <label>Date:</label>
              <input type="date" [(ngModel)]="invoiceDate" class="inline-input" />
            </div>
          </div>
          <div class="gst-badge">GSTIN Compliant</div>
        </div>

        <div class="parties-grid">
          <div class="party-box">
            <h3>Billed By (Your Business)</h3>
            <input type="text" [(ngModel)]="seller.name" placeholder="Your Business / Trade Name" class="bold-input" />
            <input type="text" [(ngModel)]="seller.gstin" placeholder="GSTIN (e.g. 07AABCU9603R1ZM)" maxlength="15" />
            <textarea [(ngModel)]="seller.address" placeholder="Full Business Address" rows="2"></textarea>
            <div class="state-row">
              <label>State:</label>
              <select [(ngModel)]="seller.state">
                <option *ngFor="let st of indianStates" [value]="st">{{ st }}</option>
              </select>
            </div>
          </div>

          <div class="party-box">
            <h3>Billed To (Client)</h3>
            <input type="text" [(ngModel)]="buyer.name" placeholder="Client / Company Name" class="bold-input" />
            <input type="text" [(ngModel)]="buyer.gstin" placeholder="Client GSTIN (Optional for B2C)" maxlength="15" />
            <textarea [(ngModel)]="buyer.address" placeholder="Client Billing Address" rows="2"></textarea>
            <div class="state-row">
              <label>Place of Supply:</label>
              <select [(ngModel)]="buyer.state">
                <option *ngFor="let st of indianStates" [value]="st">{{ st }}</option>
              </select>
            </div>
          </div>
        </div>

        <table class="items-table">
          <thead>
            <tr>
              <th style="width: 34%;">Item / Service Description</th>
              <th style="width: 12%;">HSN/SAC</th>
              <th style="width: 10%;">Qty</th>
              <th style="width: 14%;">Rate (₹)</th>
              <th style="width: 12%;">GST %</th>
              <th style="width: 14%; text-align: right;">Amount (₹)</th>
              <th class="no-print" style="width: 4%;"></th>
            </tr>
          </thead>
          <tbody>
            <tr *ngFor="let item of items; let i = index">
              <td><input type="text" [(ngModel)]="item.description" placeholder="Web Development / Product" /></td>
              <td><input type="text" [(ngModel)]="item.hsn" placeholder="998314" /></td>
              <td><input type="number" [(ngModel)]="item.qty" min="1" /></td>
              <td><input type="number" [(ngModel)]="item.rate" min="0" /></td>
              <td>
                <select [(ngModel)]="item.gstRate">
                  <option [ngValue]="0">0%</option>
                  <option [ngValue]="5">5%</option>
                  <option [ngValue]="12">12%</option>
                  <option [ngValue]="18">18%</option>
                  <option [ngValue]="28">28%</option>
                </select>
              </td>
              <td class="num-col">{{ (item.qty * item.rate) | number:'1.2-2' }}</td>
              <td class="no-print">
                <button class="del-btn" (click)="removeItem(i)" *ngIf="items.length > 1">&times;</button>
              </td>
            </tr>
          </tbody>
        </table>

        <button class="add-row-btn no-print" (click)="addItem()">+ Add Line Item</button>

        <div class="bottom-grid">
          <div class="notes-box">
            <label>Bank Details / Terms &amp; Notes</label>
            <textarea [(ngModel)]="notes" rows="4" placeholder="Bank Name, A/C No, IFSC, UPI ID, or payment terms..."></textarea>
          </div>

          <div class="totals-box">
            <div class="total-line">
              <span>Taxable Subtotal:</span>
              <span>₹ {{ subTotal | number:'1.2-2' }}</span>
            </div>

            <ng-container *ngIf="isIntraState">
              <div class="total-line">
                <span>CGST:</span>
                <span>₹ {{ (totalGst / 2) | number:'1.2-2' }}</span>
              </div>
              <div class="total-line">
                <span>SGST:</span>
                <span>₹ {{ (totalGst / 2) | number:'1.2-2' }}</span>
              </div>
            </ng-container>

            <div class="total-line" *ngIf="!isIntraState">
              <span>IGST:</span>
              <span>₹ {{ totalGst | number:'1.2-2' }}</span>
            </div>

            <div class="total-line grand-total">
              <span>Grand Total:</span>
              <span>₹ {{ grandTotal | number:'1.2-2' }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host { display: block; min-height: 100vh; background: #0a0a0a; color: #f5f5f5; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    .container { max-width: 1050px; margin: 0 auto; padding: 0 20px 50px; }
    header { display: flex; justify-content: space-between; align-items: center; padding: 20px 0; border-bottom: 1px solid #222; flex-wrap: wrap; gap: 12px; }
    .brand { display: flex; align-items: center; gap: 12px; }
    .logo { font-size: 1.4rem; font-weight: 700; color: #ff9800; }
    .badge { font-size: 0.75rem; background: #1a1a1a; border: 1px solid #333; color: #aaa; padding: 4px 10px; border-radius: 20px; }
    nav a { color: #ccc; text-decoration: none; margin-left: 18px; font-size: 0.9rem; }
    nav a:hover { color: #ff9800; }
    .toolbar { display: flex; justify-content: space-between; align-items: center; margin: 20px 0; flex-wrap: wrap; gap: 12px; }
    .info-text { color: #bbb; font-size: 0.95rem; }
    .info-text strong { color: #ff9800; }
    .actions { display: flex; gap: 10px; flex-wrap: wrap; }
    .actions button { padding: 9px 16px; border-radius: 6px; border: none; font-weight: 600; cursor: pointer; }
    .btn-primary { background: #ff9800; color: #000; }
    .btn-primary:hover { background: #e68900; }
    .btn-secondary { background: #1e1e1e; color: #eee; border: 1px solid #333 !important; }
    .btn-secondary:hover { border-color: #ff9800 !important; }

    /* Invoice Paper Styling */
    .invoice-sheet { background: #ffffff; color: #111111; border-radius: 10px; padding: 36px; box-shadow: 0 10px 30px rgba(0,0,0,0.5); }
    .invoice-top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #111; padding-bottom: 18px; margin-bottom: 24px; }
    .doc-title { font-size: 1.8rem; font-weight: 800; letter-spacing: 1px; margin: 0 0 10px; }
    .meta-row { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; font-size: 0.9rem; }
    .meta-row label { font-weight: 600; width: 75px; }
    .inline-input { border: 1px solid #ddd; border-radius: 4px; padding: 4px 8px; font-size: 0.9rem; }
    .gst-badge { background: #111; color: #ff9800; font-weight: 700; padding: 6px 12px; border-radius: 4px; font-size: 0.8rem; }

    .parties-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-bottom: 28px; }
    @media (max-width: 768px) { .parties-grid { grid-template-columns: 1fr; } }
    .party-box { background: #f9f9f9; border: 1px solid #e5e5e5; border-radius: 8px; padding: 16px; display: flex; flex-direction: column; gap: 8px; }
    .party-box h3 { font-size: 0.85rem; text-transform: uppercase; color: #666; margin: 0 0 4px; }
    .party-box input, .party-box textarea, .party-box select { width: 100%; box-sizing: border-box; border: 1px solid #ddd; border-radius: 4px; padding: 7px 10px; font-size: 0.92rem; font-family: inherit; background: #fff; }
    .bold-input { font-weight: 700; font-size: 1rem !important; }
    .state-row { display: flex; align-items: center; gap: 10px; margin-top: 4px; }
    .state-row label { font-size: 0.85rem; font-weight: 600; white-space: nowrap; }

    .items-table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
    .items-table th { background: #111; color: #fff; text-align: left; padding: 10px; font-size: 0.85rem; }
    .items-table td { border-bottom: 1px solid #e5e5e5; padding: 8px 6px; }
    .items-table input, .items-table select { width: 100%; box-sizing: border-box; border: 1px solid #ddd; border-radius: 4px; padding: 6px 8px; font-size: 0.9rem; }
    .num-col { text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; }
    .del-btn { background: none; border: none; color: #d32f2f; font-size: 1.2rem; cursor: pointer; font-weight: bold; }
    .add-row-btn { background: #f0f0f0; border: 1px dashed #999; color: #222; padding: 8px 14px; border-radius: 6px; font-weight: 600; cursor: pointer; margin-bottom: 28px; }
    .add-row-btn:hover { background: #e4e4e4; }

    .bottom-grid { display: grid; grid-template-columns: 1.2fr 0.8fr; gap: 24px; border-top: 1px solid #ddd; padding-top: 20px; }
    @media (max-width: 768px) { .bottom-grid { grid-template-columns: 1fr; } }
    .notes-box label { display: block; font-size: 0.85rem; font-weight: 700; margin-bottom: 6px; color: #444; }
    .notes-box textarea { width: 100%; box-sizing: border-box; border: 1px solid #ddd; border-radius: 6px; padding: 10px; font-family: inherit; font-size: 0.9rem; }
    .totals-box { background: #f9f9f9; border: 1px solid #e5e5e5; border-radius: 8px; padding: 16px; }
    .total-line { display: flex; justify-content: space-between; margin-bottom: 10px; font-size: 0.95rem; }
    .grand-total { border-top: 2px solid #111; padding-top: 12px; margin-top: 12px; margin-bottom: 0; font-size: 1.2rem; font-weight: 800; }

    @media print {
      :host { background: #fff !important; }
      .no-print { display: none !important; }
      .container { padding: 0 !important; max-width: 100% !important; }
      .invoice-sheet { box-shadow: none !important; padding: 0 !important; }
      input, textarea, select { border: none !important; padding: 2px 0 !important; background: transparent !important; appearance: none; }
    }
  `]
})
export class App implements OnInit {
  indianStates = [
    'Delhi', 'Haryana', 'Uttar Pradesh', 'Maharashtra', 'Karnataka',
    'Tamil Nadu', 'Telangana', 'Gujarat', 'Rajasthan', 'West Bengal',
    'Punjab', 'Madhya Pradesh', 'Bihar', 'Kerala', 'Odisha'
  ];

  invoiceNumber = 'INV-2026-001';
  invoiceDate = new Date().toISOString().split('T')[0];
  saveText = 'Save My Business Info';

  seller = {
    name: '',
    gstin: '',
    address: '',
    state: 'Delhi'
  };

  buyer = {
    name: '',
    gstin: '',
    address: '',
    state: 'Delhi'
  };

  items: InvoiceItem[] = [
    { description: 'Software Development Services', hsn: '998314', qty: 1, rate: 10000, gstRate: 18 }
  ];

  notes = 'Thank you for your business!\nPayment due within 15 days.';

  private http = inject(HttpClient);
  private apiUrl = 'https://app-bizflow-api-dev-guggb7f8f2aeckem.centralindia-01.azurewebsites.net/api';

  constructor(@Inject(PLATFORM_ID) private platformId: Object) {}

  ngOnInit() {
    if (isPlatformBrowser(this.platformId)) {
      const saved = localStorage.getItem('bivzy_seller_profile');
      if (saved) {
        this.seller = JSON.parse(saved);
      }
    }
  }

  get isIntraState(): boolean {
    return this.seller.state === this.buyer.state;
  }

  get subTotal(): number {
    return this.items.reduce((sum, item) => sum + (item.qty * item.rate), 0);
  }

  get totalGst(): number {
    return this.items.reduce((sum, item) => {
      const taxable = item.qty * item.rate;
      return sum + (taxable * (item.gstRate / 100));
    }, 0);
  }

  get grandTotal(): number {
    return this.subTotal + this.totalGst;
  }

  addItem() {
    this.items.push({ description: '', hsn: '', qty: 1, rate: 0, gstRate: 18 });
  }

  removeItem(index: number) {
    this.items.splice(index, 1);
  }

  saveSellerProfile() {
    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem('bivzy_seller_profile', JSON.stringify(this.seller));
      this.saveText = 'Saved!';
      
      const token = localStorage.getItem('auth_token');
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      
      this.http.post(`${this.apiUrl}/seller-profile`, this.seller, { headers }).subscribe({
        next: () => console.log('Profile saved to DB'),
        error: (err) => console.error('Failed to save profile to DB', err)
      });

      setTimeout(() => (this.saveText = 'Save My Business Info'), 2000);
    }
  }

  saveInvoice() {
    const invoiceData = {
      invoiceNumber: this.invoiceNumber,
      invoiceDate: this.invoiceDate,
      seller: this.seller,
      buyer: this.buyer,
      items: this.items,
      notes: this.notes,
      totalAmount: this.grandTotal
    };

    const token = localStorage.getItem('auth_token');
    const headers = token ? { Authorization: `Bearer ${token}` } : {};

    this.http.post(`${this.apiUrl}/invoices`, invoiceData, { headers }).subscribe({
      next: () => alert('Invoice saved successfully!'),
      error: (err) => {
        console.error('Failed to save invoice', err);
        alert('Failed to save invoice. Please check console.');
      }
    });
  }

  resetInvoice() {
    this.buyer = { name: '', gstin: '', address: '', state: this.seller.state };
    this.items = [{ description: '', hsn: '', qty: 1, rate: 0, gstRate: 18 }];
  }

  printPdf() {
    if (isPlatformBrowser(this.platformId)) {
      window.print();
    }
  }
}
