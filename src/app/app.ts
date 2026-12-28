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
import {
  AuthSession,
  InvoiceItem,
  InvoiceSummary,
  SavedInvoice,
  SellerProfile
} from './models/invoice';
import { InvoiceApiService } from './services/invoice-api.service';
import { InvoiceStorageService } from './services/invoice-storage.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './app.html',
  styleUrl: './app.css',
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

  private changeDetector = inject(ChangeDetectorRef);
  private readonly invoiceApi = inject(InvoiceApiService);
  private readonly invoiceStorage = inject(InvoiceStorageService);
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
      const saved = this.invoiceStorage.readSellerProfile(this.indianStates);
      if (saved) {
        this.seller = { ...saved, gstin: saved.gstin ?? '' };
      }
      if (this.invoiceStorage.errorMessage) {
        this.statusMessage = this.invoiceStorage.errorMessage;
      }
      const lastInvoiceNumber = this.invoiceStorage.readLastInvoiceNumber();
      if (lastInvoiceNumber) {
        this.invoiceNumber = this.nextInvoiceNumber(lastInvoiceNumber);
      }
      this.invoiceApi.getAuthSession().subscribe({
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

    const endpoint: '/auth/register' | '/auth/login' =
      this.authMode === 'register' ? '/auth/register' : '/auth/login';
    const request = this.authMode === 'register'
      ? { ...this.loginData, ...this.registerData }
      : this.loginData;

    this.authBusy = true;
    this.invoiceApi.authenticate(endpoint, request).subscribe({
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
    this.invoiceApi.logout().subscribe({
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
    this.invoiceApi.getInvoices().subscribe({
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
    this.invoiceApi.getInvoice(id).subscribe({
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
      const savedLocally = this.invoiceStorage.writeSellerProfile(this.seller);
      if (!this.isLoggedIn) {
        this.saveText = savedLocally ? 'Saved on this device' : 'Device storage unavailable';
        setTimeout(() => {
          this.saveText = 'Save My Business Info';
          this.changeDetector.markForCheck();
        }, 2000);
        return;
      }

      this.saveText = 'Saving...';
      this.invoiceApi.saveSellerProfile(this.seller).subscribe({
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
    this.invoiceApi.getSellerProfile().subscribe({
      next: (profile) => {
        this.seller = { ...profile, gstin: profile.gstin ?? '' };
        if (isPlatformBrowser(this.platformId)) {
          this.invoiceStorage.writeSellerProfile(this.seller);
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
    this.invoiceApi.createInvoice(invoiceData).subscribe({
      next: () => {
        this.isSaving = false;
        this.statusMessage = 'Invoice saved successfully.';
        if (isPlatformBrowser(this.platformId)) {
          this.invoiceStorage.writeLastInvoiceNumber(this.invoiceNumber);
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

}
