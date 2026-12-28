import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  OnInit,
  Inject,
  PLATFORM_ID,
  ViewChild,
  inject
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, switchMap } from 'rxjs';
import { environment } from '../environments/environment';

interface InvoiceItem {
  description: string;
  hsn: string;
  qty: number;
  rate: number;
  gstRate: number;
}

interface AuthSession {
  userId: string;
  displayName: string;
  email: string;
  activeTenantId: string | null;
  tenants: { id: string; name: string; role: string }[];
}

interface InvoiceSummary {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  totalAmount: number;
  createdAt: string;
}

interface SavedInvoice extends InvoiceSummary {
  seller: { name: string; gstin: string | null; address: string; state: string };
  buyer: { name: string; gstin: string | null; address: string; state: string };
  items: InvoiceItem[];
  notes: string | null;
}

interface SellerProfile {
  name: string;
  gstin: string | null;
  address: string;
  state: string;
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
          <span *ngIf="currentUser">Hi, {{ currentUser.displayName }}</span>
          <button class="nav-button" *ngIf="!isLoggedIn" (click)="openAuth('login')">Sign in</button>
          <button class="nav-button" *ngIf="!isLoggedIn" (click)="openAuth('register')">Sign up</button>
          <button class="nav-button" *ngIf="isLoggedIn" (click)="logout()">Sign out</button>
        </nav>
      </header>

      <div class="toolbar no-print">
        <div class="info-text">
          <ng-container *ngIf="!isLoggedIn">Guest invoice · print without an account</ng-container>
          <ng-container *ngIf="isLoggedIn">Tax Mode: <strong>{{ isIntraState ? 'Intra-State (CGST + SGST)' : 'Inter-State (IGST)' }}</strong></ng-container>
        </div>
        <div class="actions">
          <button class="btn-secondary" (click)="saveSellerProfile()">
            {{ isLoggedIn ? saveText : 'Save Business Info on Device' }}
          </button>
          <button class="btn-secondary" (click)="resetInvoice()">New Invoice</button>
          <button class="btn-secondary" (click)="openHistory()">Saved Invoices</button>
          <button class="btn-secondary" (click)="saveInvoice()" [disabled]="isSaving">
            {{ isSaving ? 'Saving...' : 'Save Invoice' }}
          </button>
          <button class="btn-primary" (click)="exportPdf()" [disabled]="pdfBusy">
            {{ pdfBusy ? 'Creating PDF...' : 'Download PDF' }}
          </button>
          <button class="btn-secondary" (click)="printPdf()">Print</button>
        </div>
      </div>
      <p class="feedback no-print" *ngIf="statusMessage" role="status">{{ statusMessage }}</p>

      <section class="seo-intro no-print" aria-labelledby="invoice-seo-heading">
        <p class="seo-eyebrow">FREE GST INVOICE GENERATOR</p>
        <h1 id="invoice-seo-heading">Create GST invoices for your Indian business</h1>
        <p>Build professional tax invoices with customer details, HSN/SAC codes, GST rates, CGST, SGST, or IGST. Print or download your invoice as a PDF without an account.</p>
      </section>

      <div class="auth-backdrop no-print" *ngIf="showAuth" (click)="closeAuth()">
        <section #authModal class="auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title"
          (click)="$event.stopPropagation()">
          <div class="auth-modal-heading">
            <h2 id="auth-title">{{ authMode === 'register' ? 'Create your free account' : 'Sign in to your account' }}</h2>
            <button class="panel-close" aria-label="Close" (click)="closeAuth()">&times;</button>
          </div>
          <p>Keep this invoice open. Your draft will still be here after you sign in.</p>
          <form (ngSubmit)="authenticate()">
            <ng-container *ngIf="authMode === 'register'">
              <input type="text" name="displayName" [(ngModel)]="registerData.displayName"
                placeholder="Your name" autocomplete="name" required maxlength="200" />
              <input type="text" name="businessName" [(ngModel)]="registerData.businessName"
                placeholder="Business name" autocomplete="organization" required maxlength="200" />
            </ng-container>
            <input type="email" name="email" [(ngModel)]="loginData.email"
              placeholder="Email" autocomplete="email" required maxlength="256" />
            <input type="password" name="password" [(ngModel)]="loginData.password"
              placeholder="Password" [attr.autocomplete]="authMode === 'register' ? 'new-password' : 'current-password'"
              [attr.minlength]="authMode === 'register' ? 12 : null" required maxlength="100" />
            <small *ngIf="authMode === 'register'">Password must be at least 12 characters.</small>
            <button class="btn-primary auth-submit" type="submit" [disabled]="authBusy">
              {{ authBusy ? 'Please wait...' : authMode === 'register' ? 'Create account' : 'Sign in' }}
            </button>
          </form>
          <p *ngIf="authError" role="alert">{{ authError }}</p>
          <p>
            {{ authMode === 'register' ? 'Already have an account?' : 'New to Bivzy Invoice?' }}
            <button class="text-button" (click)="switchAuthMode()">
              {{ authMode === 'register' ? 'Sign in' : 'Create an account' }}
            </button>
          </p>
        </section>
      </div>

      <section class="history-panel no-print" *ngIf="showHistory">
        <div class="panel-heading">
          <h2>Saved Invoices</h2>
          <button class="panel-close" aria-label="Close saved invoices" (click)="showHistory = false">&times;</button>
        </div>
        <p *ngIf="historyLoading">Loading invoices...</p>
        <p *ngIf="historyError" role="alert">{{ historyError }}</p>
        <p *ngIf="!historyLoading && !historyError && savedInvoices.length === 0">No saved invoices yet.</p>
        <div class="history-row" *ngFor="let invoice of savedInvoices">
          <div>
            <strong>{{ invoice.invoiceNumber }}</strong>
            <span>{{ invoice.invoiceDate | date:'mediumDate' }}</span>
            <span>₹ {{ invoice.totalAmount | number:'1.2-2' }}</span>
          </div>
          <button class="btn-secondary" (click)="loadInvoice(invoice.id)">Open</button>
        </div>
      </section>

      <div #invoiceSheet class="invoice-sheet">
        <div class="invoice-top">
          <div>
            <h2 class="doc-title">TAX INVOICE</h2>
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

        <div class="table-scroll">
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
              <td><input type="text" [(ngModel)]="item.hsn" placeholder="HSN/SAC required" maxlength="20" /></td>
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
        </div>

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

      <section class="seo-content no-print" aria-labelledby="invoice-guide-heading">
        <h2 id="invoice-guide-heading">How to create a GST invoice</h2>
        <p>Enter your business details, customer information, invoice date, and line items. Bivzy Invoice calculates taxable amounts and applies CGST and SGST for intra-state transactions or IGST for inter-state transactions.</p>
        <div class="seo-faq">
          <details>
            <summary>Can I create a GST invoice without signing up?</summary>
            <p>Yes. You can create and print a GST invoice as a guest. Sign in only if you want to save invoices and business details in the cloud.</p>
          </details>
          <details>
            <summary>Does Bivzy Invoice calculate GST automatically?</summary>
            <p>Yes. Choose the applicable GST rate for each item and the tool calculates CGST, SGST, or IGST based on the seller and customer states.</p>
          </details>
          <details>
            <summary>Can I download or print the invoice?</summary>
            <p>Yes. Use the Download / Print PDF button to open your browser's print dialog and save the invoice as a PDF.</p>
          </details>
        </div>
      </section>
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
    .nav-button, .text-button { background: none; border: 0; color: #ff9800; cursor: pointer; font: inherit; margin-left: 12px; }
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
    @media (max-width: 600px) {
      .container { padding-right: 12px; padding-left: 12px; }
      .invoice-sheet { padding: 20px; }
      .invoice-top { flex-wrap: wrap; gap: 12px; }
      .doc-title { font-size: 1.5rem; }
    }
    .party-box { background: #f9f9f9; border: 1px solid #e5e5e5; border-radius: 8px; padding: 16px; display: flex; flex-direction: column; gap: 8px; }
    .party-box h3 { font-size: 0.85rem; text-transform: uppercase; color: #666; margin: 0 0 4px; }
    .party-box input, .party-box textarea, .party-box select { width: 100%; box-sizing: border-box; border: 1px solid #ddd; border-radius: 4px; padding: 7px 10px; font-size: 0.92rem; font-family: inherit; background: #fff; }
    .bold-input { font-weight: 700; font-size: 1rem !important; }
    .state-row { display: flex; align-items: center; gap: 10px; margin-top: 4px; }
    .state-row label { font-size: 0.85rem; font-weight: 600; white-space: nowrap; }

    .table-scroll { width: 100%; overflow-x: auto; margin-bottom: 12px; }
    .items-table { width: 100%; min-width: 720px; border-collapse: collapse; }
    .items-table th { background: #111; color: #fff; text-align: left; padding: 10px; font-size: 0.85rem; }
    .items-table td { border-bottom: 1px solid #e5e5e5; padding: 8px 6px; }
    .items-table input, .items-table select { width: 100%; box-sizing: border-box; border: 1px solid #ddd; border-radius: 4px; padding: 6px 8px; font-size: 0.9rem; }
    .num-col { text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; }
    .del-btn { background: none; border: none; color: #d32f2f; font-size: 1.2rem; cursor: pointer; font-weight: bold; }
    .add-row-btn { background: #f0f0f0; border: 1px dashed #999; color: #222; padding: 8px 14px; border-radius: 6px; font-weight: 600; cursor: pointer; margin-bottom: 28px; }
    .add-row-btn:hover { background: #e4e4e4; }

    .auth-backdrop { position: fixed; inset: 0; z-index: 1000; display: grid; place-items: center; padding: 16px; background: rgba(0, 0, 0, 0.72); }
    .auth-modal, .history-panel { position: relative; border: 1px solid #333; border-radius: 8px; background: #171717; }
    .auth-modal { width: min(100%, 460px); max-height: calc(100vh - 32px); overflow-y: auto; box-sizing: border-box; padding: 28px; box-shadow: 0 18px 60px rgba(0, 0, 0, 0.55); }
    .auth-modal input { display: block; width: 100%; box-sizing: border-box; margin: 10px 0; padding: 10px; border-radius: 4px; border: 1px solid #444; }
    .auth-modal h2, .history-panel h2 { margin: 0 0 10px; }
    .auth-modal-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
    .auth-modal-heading h2 { flex: 1; }
    .auth-modal p, .auth-modal small { color: #bbb; }
    .auth-submit { width: 100%; padding: 10px; margin-top: 8px; border: 0; border-radius: 4px; font-weight: bold; cursor: pointer; }
    .history-panel { margin: 16px 0; padding: 20px; }
    .panel-close { border: 0; background: none; color: inherit; font-size: 1.5rem; cursor: pointer; }
    .auth-modal-heading > .panel-close { flex: 0 0 36px; width: 36px; height: 36px; display: grid; place-items: center; border-radius: 4px; }
    .panel-heading, .history-row, .history-row > div { display: flex; align-items: center; justify-content: space-between; gap: 14px; }
    .history-row { padding: 10px 0; border-top: 1px solid #333; }
    .history-row > div { flex-wrap: wrap; justify-content: flex-start; }
    .feedback { color: #ffb74d; }
    .seo-intro { margin: 26px 0 18px; padding: 24px; border: 1px solid #333; border-radius: 10px; background: #111; }
    .seo-eyebrow { margin: 0 0 8px; color: #ff9800; font-size: 0.75rem; font-weight: 800; letter-spacing: 0.12em; }
    .seo-intro h1 { margin: 0 0 10px; color: #fff; font-size: clamp(1.7rem, 4vw, 2.35rem); line-height: 1.15; }
    .seo-intro p:last-child { max-width: 780px; margin: 0; color: #bbb; line-height: 1.65; }
    .seo-content { margin-top: 28px; padding: 24px; border: 1px solid #333; border-radius: 10px; background: #111; }
    .seo-content h2 { margin: 0 0 10px; color: #fff; }
    .seo-content > p { margin: 0 0 18px; color: #bbb; line-height: 1.65; }
    .seo-faq { display: grid; gap: 10px; }
    .seo-faq details { padding: 12px 14px; border: 1px solid #333; border-radius: 6px; background: #171717; }
    .seo-faq summary { color: #eee; font-weight: 650; cursor: pointer; }
    .seo-faq details p { margin: 10px 0 0; color: #bbb; line-height: 1.55; }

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
      .table-scroll { overflow: visible !important; }
      .items-table { min-width: 0 !important; }
      input, textarea, select { border: none !important; padding: 2px 0 !important; background: transparent !important; appearance: none; }
    }
  `]
})
export class App implements OnInit {
  indianStates = [
    'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh',
    'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka',
    'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram',
    'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu',
    'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
    'Andaman and Nicobar Islands', 'Chandigarh',
    'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir',
    'Ladakh', 'Lakshadweep', 'Puducherry'
  ];

  invoiceNumber = `INV-${new Date().getFullYear()}-001`;
  invoiceDate = this.todayDate();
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

  isLoggedIn = false;
  loginData = { email: '', password: '' };
  registerData = { displayName: '', businessName: '' };
  currentUser: AuthSession | null = null;
  authMode: 'login' | 'register' = 'login';
  showAuth = false;
  authBusy = false;
  authError = '';
  pendingAfterAuth: 'save' | 'history' | null = null;
  showHistory = false;
  savedInvoices: InvoiceSummary[] = [];
  historyLoading = false;
  historyError = '';
  isSaving = false;
  pdfBusy = false;
  statusMessage = '';

  private http = inject(HttpClient);
  private changeDetector = inject(ChangeDetectorRef);
  private apiUrl = environment.apiUrl;
  private authTrigger: HTMLElement | null = null;
  @ViewChild('authModal') private authModal?: ElementRef<HTMLElement>;
  @ViewChild('invoiceSheet') private invoiceSheet?: ElementRef<HTMLElement>;

  constructor(@Inject(PLATFORM_ID) private platformId: Object) {}

  @HostListener('document:keydown', ['$event'])
  handleAuthKeyboard(event: KeyboardEvent) {
    if (!this.showAuth) {
      return;
    }
    if (event.key === 'Escape') {
      this.closeAuth();
      return;
    }
    if (event.key !== 'Tab') {
      return;
    }

    const focusable = this.authModal?.nativeElement
      .querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])');
    if (!focusable?.length) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  ngOnInit() {
    if (isPlatformBrowser(this.platformId)) {
      const saved = this.readStoredSellerProfile();
      if (saved) {
        this.seller = { ...saved, gstin: saved.gstin ?? '' };
      }
      const lastInvoiceNumber = this.readLocalStorage('bivzy_last_invoice_number');
      if (lastInvoiceNumber) {
        this.invoiceNumber = this.nextInvoiceNumber(lastInvoiceNumber);
      }
      this.http.get<AuthSession>(`${this.apiUrl}/auth/me`, { withCredentials: true }).subscribe({
        next: (session) => {
          this.isLoggedIn = true;
          this.currentUser = session;
          this.loadSellerProfile();
          this.changeDetector.markForCheck();
        },
        error: (err) => {
          this.isLoggedIn = false;
          if (err.status !== 401) {
            console.error('Failed to restore authentication session', err);
          }
          this.changeDetector.markForCheck();
        }
      });
    }
  }

  openAuth(mode: 'login' | 'register', pendingAction: 'save' | 'history' | null = null) {
    if (!this.showAuth && isPlatformBrowser(this.platformId)) {
      this.authTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    this.authMode = mode;
    this.showAuth = true;
    this.authError = '';
    this.statusMessage = '';
    setTimeout(() => this.authModal?.nativeElement.querySelector('input')?.focus());
    if (pendingAction) {
      this.pendingAfterAuth = pendingAction;
    }
  }

  closeAuth() {
    if (this.authBusy) {
      return;
    }
    this.showAuth = false;
    this.pendingAfterAuth = null;
    this.authError = '';
    this.loginData.password = '';
    this.authTrigger?.focus();
    this.authTrigger = null;
  }

  switchAuthMode() {
    this.authMode = this.authMode === 'login' ? 'register' : 'login';
    this.authError = '';
  }

  authenticate() {
    this.authError = '';
    if (!this.loginData.email || !this.loginData.password) {
      this.authError = 'Enter your email and password.';
      return;
    }

    if (this.authMode === 'register'
        && (!this.registerData.displayName || !this.registerData.businessName || this.loginData.password.length < 12)) {
      this.authError = 'Enter your name, business name, and a password with at least 12 characters.';
      return;
    }

    const endpoint = this.authMode === 'register' ? '/auth/register' : '/auth/login';
    const request = this.authMode === 'register'
      ? { ...this.loginData, ...this.registerData }
      : this.loginData;

    this.authBusy = true;
    this.postWithCsrf<AuthSession>(endpoint, request).subscribe({
      next: (session) => {
        this.authBusy = false;
        this.isLoggedIn = true;
        this.currentUser = session;
        this.showAuth = false;
        this.loginData.password = '';
        this.authError = '';
        this.authTrigger?.focus();
        this.authTrigger = null;
        const pendingAction = this.pendingAfterAuth;
        this.pendingAfterAuth = null;
        if (pendingAction === 'save') {
          this.persistInvoice();
        } else if (pendingAction === 'history') {
          this.openHistory();
          this.loadSellerProfile();
        } else {
          this.loadSellerProfile();
        }
        this.changeDetector.markForCheck();
      },
      error: (err) => {
        console.error('Authentication failed', err);
        this.authBusy = false;
        this.authError = this.apiErrorMessage(err, 'Unable to authenticate. Check your details and try again.');
        this.changeDetector.markForCheck();
      }
    });
  }

  logout() {
    this.postWithCsrf('/auth/logout', {}).subscribe({
      next: () => {
        this.isLoggedIn = false;
        this.currentUser = null;
        this.savedInvoices = [];
        this.showHistory = false;
        this.changeDetector.markForCheck();
      },
      error: (err) => {
        console.error('Logout failed', err);
        this.statusMessage = this.apiErrorMessage(err, 'Logout failed. Please try again.');
        this.changeDetector.markForCheck();
      }
    });
  }

  openHistory() {
    if (!this.isLoggedIn) {
      this.openAuth('login', 'history');
      return;
    }

    this.showHistory = true;
    this.historyError = '';
    this.historyLoading = true;
    this.http.get<InvoiceSummary[]>(`${this.apiUrl}/invoices/`).subscribe({
      next: (invoices) => {
        this.savedInvoices = invoices;
        this.historyLoading = false;
        this.changeDetector.markForCheck();
      },
      error: (err) => {
        console.error('Failed to load invoices', err);
        this.historyLoading = false;
        this.historyError = this.apiErrorMessage(err, 'Could not load saved invoices.');
        this.changeDetector.markForCheck();
      }
    });
  }

  loadInvoice(id: string) {
    this.http.get<SavedInvoice>(`${this.apiUrl}/invoices/${id}`).subscribe({
      next: (invoice) => {
        this.invoiceNumber = invoice.invoiceNumber;
        this.invoiceDate = invoice.invoiceDate.slice(0, 10);
        this.seller = { ...invoice.seller, gstin: invoice.seller.gstin ?? '' };
        this.buyer = { ...invoice.buyer, gstin: invoice.buyer.gstin ?? '' };
        this.items = invoice.items.map((item) => ({
          description: item.description,
          hsn: item.hsn,
          qty: item.qty,
          rate: item.rate,
          gstRate: item.gstRate
        }));
        this.notes = invoice.notes ?? '';
        this.showHistory = false;
        this.statusMessage = `Loaded invoice ${invoice.invoiceNumber}.`;
        this.changeDetector.markForCheck();
      },
      error: (err) => {
        console.error('Failed to load invoice', err);
        this.historyError = this.apiErrorMessage(err, 'Could not load this invoice.');
        this.changeDetector.markForCheck();
      }
    });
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
      const savedLocally = this.writeLocalStorage(
        'bivzy_seller_profile',
        JSON.stringify(this.seller));
      if (!this.isLoggedIn) {
        this.saveText = savedLocally ? 'Saved on this device' : 'Device storage unavailable';
        setTimeout(() => {
          this.saveText = 'Save My Business Info';
          this.changeDetector.markForCheck();
        }, 2000);
        return;
      }

      this.saveText = 'Saving...';
      this.postWithCsrf('/seller-profile/', this.seller).subscribe({
        next: () => {
          this.saveText = 'Saved!';
          this.changeDetector.markForCheck();
        },
        error: (err) => {
          console.error('Failed to save profile to DB', err);
          this.saveText = 'Save My Business Info';
          this.statusMessage = this.apiErrorMessage(err, 'Could not save business information.');
          this.changeDetector.markForCheck();
        }
      });

      setTimeout(() => {
        this.saveText = 'Save My Business Info';
        this.changeDetector.markForCheck();
      }, 2000);
    }
  }

  private loadSellerProfile() {
    this.http.get<SellerProfile>(`${this.apiUrl}/seller-profile/`, {
      withCredentials: true
    }).subscribe({
      next: (profile) => {
        this.seller = { ...profile, gstin: profile.gstin ?? '' };
        if (isPlatformBrowser(this.platformId)) {
          this.writeLocalStorage('bivzy_seller_profile', JSON.stringify(this.seller));
        }
        this.changeDetector.markForCheck();
      },
      error: (err) => {
        if (err.status !== 404) {
          console.error('Failed to restore business profile', err);
        }
        this.changeDetector.markForCheck();
      }
    });
  }

  saveInvoice() {
    if (!this.isLoggedIn) {
      this.openAuth('login', 'save');
      return;
    }
    this.persistInvoice();
  }

  private persistInvoice() {
    const validationError = this.invoiceValidationError();
    if (validationError) {
      this.statusMessage = validationError;
      return;
    }

    const invoiceData = {
      invoiceNumber: this.invoiceNumber,
      invoiceDate: this.invoiceDate,
      seller: this.seller,
      buyer: this.buyer,
      items: this.items,
      notes: this.notes,
      totalAmount: this.grandTotal
    };

    this.isSaving = true;
    this.statusMessage = '';
    this.postWithCsrf('/invoices/', invoiceData).subscribe({
      next: () => {
        this.isSaving = false;
        this.statusMessage = 'Invoice saved successfully.';
        if (isPlatformBrowser(this.platformId)) {
          this.writeLocalStorage('bivzy_last_invoice_number', this.invoiceNumber);
        }
        if (this.showHistory) {
          this.openHistory();
        }
        this.changeDetector.markForCheck();
      },
      error: (err) => {
        console.error('Failed to save invoice', err);
        this.isSaving = false;
        this.statusMessage = this.apiErrorMessage(err, 'Could not save invoice.');
        this.changeDetector.markForCheck();
      }
    });
  }

  private invoiceValidationError(): string | null {
    if (!this.invoiceNumber.trim()) {
      return 'Enter an invoice number before saving.';
    }
    if (!this.seller.name.trim() || !this.seller.address.trim()
        || !this.buyer.name.trim() || !this.buyer.address.trim()) {
      return 'Enter the seller and client names and addresses before saving.';
    }
    if (this.items.length === 0 || this.items.some((item) =>
      !item.description.trim() || !item.hsn.trim() || !Number.isFinite(item.qty) || item.qty <= 0
      || !Number.isFinite(item.rate) || item.rate < 0
      || !Number.isFinite(item.gstRate) || item.gstRate < 0 || item.gstRate > 100)) {
      return 'Each item needs a description, HSN/SAC code, valid quantity, rate, and GST rate.';
    }
    return null;
  }

  private apiErrorMessage(error: unknown, fallback: string): string {
    if (typeof error === 'object' && error !== null && 'error' in error) {
      const body = error.error;
      if (typeof body === 'object' && body !== null) {
        if ('detail' in body && typeof body.detail === 'string') {
          return body.detail;
        }
        if ('title' in body && typeof body.title === 'string') {
          return body.title;
        }
        if ('errors' in body && typeof body.errors === 'object' && body.errors !== null) {
          const messages = Object.values(body.errors).flatMap((value) =>
            Array.isArray(value) ? value.filter((message): message is string => typeof message === 'string') : []);
          if (messages.length > 0) {
            return messages.join(' ');
          }
        }
      }
    }
    return fallback;
  }

  resetInvoice() {
    this.invoiceNumber = this.nextInvoiceNumber(this.invoiceNumber);
    this.invoiceDate = this.todayDate();
    this.buyer = { name: '', gstin: '', address: '', state: this.seller.state };
    this.items = [{ description: '', hsn: '', qty: 1, rate: 0, gstRate: 18 }];
    this.statusMessage = '';
  }

  private nextInvoiceNumber(current: string): string {
    const currentYearPrefix = `INV-${new Date().getFullYear()}-`;
    const standardMatch = /^INV-(\d{4})-/.exec(current.trim());
    if (standardMatch && current.trim().startsWith('INV-') && standardMatch[1] !== String(new Date().getFullYear())) {
      return `${currentYearPrefix}001`;
    }

    const match = /^(.*?)(\d+)$/.exec(current.trim());
    if (!match) {
      return `${currentYearPrefix}001`;
    }

    const sequence = Number(match[2]);
    if (!Number.isSafeInteger(sequence) || sequence >= Number.MAX_SAFE_INTEGER) {
      return `INV-${new Date().getFullYear()}-001`;
    }
    return `${match[1]}${String(sequence + 1).padStart(match[2].length, '0')}`;
  }

  private todayDate(): string {
    const today = new Date();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${today.getFullYear()}-${month}-${day}`;
  }

  private readStoredSellerProfile(): SellerProfile | null {
    const saved = this.readLocalStorage('bivzy_seller_profile');
    if (!saved) return null;

    try {
      const parsed: unknown = JSON.parse(saved);
      if (!this.isSellerProfile(parsed)) {
        throw new Error('Saved business profile has an unsupported format.');
      }
      return parsed;
    } catch {
      this.removeLocalStorage('bivzy_seller_profile');
      this.statusMessage = 'Saved business information was unreadable and has been reset.';
      return null;
    }
  }

  private isSellerProfile(value: unknown): value is SellerProfile {
    if (typeof value !== 'object' || value === null) return false;
    const profile = value as Partial<SellerProfile>;
    return typeof profile.name === 'string'
      && (typeof profile.gstin === 'string' || profile.gstin === null)
      && typeof profile.address === 'string'
      && typeof profile.state === 'string'
      && this.indianStates.includes(profile.state);
  }

  private readLocalStorage(key: string): string | null {
    if (!isPlatformBrowser(this.platformId)) return null;
    try {
      return localStorage.getItem(key);
    } catch {
      this.statusMessage = 'Browser storage is unavailable. Your work remains in this tab.';
      return null;
    }
  }

  private writeLocalStorage(key: string, value: string): boolean {
    if (!isPlatformBrowser(this.platformId)) return false;
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      this.statusMessage = 'Browser storage is unavailable. Your work remains in this tab.';
      return false;
    }
  }

  private removeLocalStorage(key: string): void {
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      localStorage.removeItem(key);
    } catch {
      this.statusMessage = 'Browser storage is unavailable. Your work remains in this tab.';
    }
  }

  printPdf() {
    if (isPlatformBrowser(this.platformId)) {
      window.print();
    }
  }

  async exportPdf(): Promise<void> {
      if (!isPlatformBrowser(this.platformId) || !this.invoiceSheet) return;

      this.pdfBusy = true;
      this.statusMessage = 'Creating your PDF...';
      this.changeDetector.markForCheck();
      try {
        const [html2canvasModule, jspdfModule] = await Promise.all([
          import('html2canvas'),
          import('jspdf')
        ]);
        const html2canvas = html2canvasModule.default;
        const { jsPDF } = jspdfModule;
        const canvas = await html2canvas(this.invoiceSheet.nativeElement, {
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

        const safeNumber = this.invoiceNumber.trim().replace(/[^a-z0-9_-]+/gi, '-') || 'invoice';
        pdf.save(`invoice-${safeNumber}.pdf`);
        this.statusMessage = 'PDF downloaded successfully.';
      } catch {
        this.statusMessage = 'Could not create the PDF. Use Print to save it as a PDF instead.';
      } finally {
        this.pdfBusy = false;
        this.changeDetector.markForCheck();
    }
  }

  private postWithCsrf<T = unknown>(path: string, body: unknown): Observable<T> {
    return this.http.get<{ requestToken: string }>(`${this.apiUrl}/auth/csrf`, {
      withCredentials: true
    }).pipe(
      switchMap(({ requestToken }) => this.http.post<T>(`${this.apiUrl}${path}`, body, {
        headers: new HttpHeaders({ 'X-XSRF-TOKEN': requestToken }),
        withCredentials: true
      }))
    );
  }
}
