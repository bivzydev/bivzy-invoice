import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { authCookieInterceptor } from './auth-cookie.interceptor';
import { environment } from '../environments/environment';

describe('App', () => {
  let httpTesting: HttpTestingController;

  beforeEach(async () => {
    localStorage.removeItem('bivzy_seller_profile');
    localStorage.removeItem('bivzy_last_invoice_number');
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(withInterceptors([authCookieInterceptor])),
        provideHttpClientTesting()
      ]
    }).compileComponents();
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    localStorage.removeItem('bivzy_seller_profile');
    localStorage.removeItem('bivzy_last_invoice_number');
  });

  async function createGuestFixture() {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const authRequest = httpTesting.expectOne(`${environment.apiUrl}/auth/me`);
    expect(authRequest.request.withCredentials).toBeTrue();
    authRequest.flush({}, { status: 401, statusText: 'Unauthorized' });
    await fixture.whenStable();
    return fixture;
  }

  it('lets a guest work on an invoice and asks for sign-in only when saving', async () => {
    const fixture = await createGuestFixture();
    const app = fixture.componentInstance;

    expect(fixture.nativeElement.querySelector('.doc-title')?.textContent).toContain('TAX INVOICE');
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();

    const buttons = (fixture.nativeElement as HTMLElement).querySelectorAll('button');
    const saveButton = Array.from(buttons)
      .find((button) => button.textContent?.includes('Save Invoice'));
    saveButton?.click();
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('[role="dialog"] h2')?.textContent)
      .toContain('Sign in to your account');
    expect(fixture.nativeElement.querySelector('[role="dialog"]')?.getAttribute('aria-modal')).toBe('true');
    expect(fixture.nativeElement.querySelector('.table-scroll')).not.toBeNull();
    expect(app.invoiceNumber).toBe(`INV-${new Date().getFullYear()}-001`);
    const closeButton = (fixture.nativeElement as HTMLElement).querySelector('.panel-close') as HTMLButtonElement;
    closeButton.click();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
    expect(app.invoiceNumber).toBe(`INV-${new Date().getFullYear()}-001`);
    httpTesting.expectNone(`${environment.apiUrl}/invoices/`);
  });

  it('recovers from corrupt saved business information', async () => {
    localStorage.setItem('bivzy_seller_profile', '{not-json');
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    httpTesting.expectOne(`${environment.apiUrl}/auth/me`).flush({}, {
      status: 401,
      statusText: 'Unauthorized'
    });
    await fixture.whenStable();

    expect(fixture.componentInstance.seller.name).toBe('');
    expect(fixture.componentInstance.statusMessage).toContain('unreadable');
    expect(localStorage.getItem('bivzy_seller_profile')).toBeNull();
  });

  it('keeps an HSN-less item from being sent to the API and increments invoice number on reset', async () => {
    const fixture = await createGuestFixture();
    const app = fixture.componentInstance;
    app.invoiceNumber = `INV-${new Date().getFullYear()}-001`;
    app.isLoggedIn = true;
    app.seller = { name: 'Seller Ltd', gstin: '', address: 'Seller address', state: 'Delhi' };
    app.buyer = { name: 'Buyer Ltd', gstin: '', address: 'Buyer address', state: 'Delhi' };
    app.items[0].hsn = '';

    app.saveInvoice();
    expect(app.statusMessage).toContain('HSN/SAC');
    httpTesting.expectNone(`${environment.apiUrl}/auth/csrf`);

    app.resetInvoice();
    expect(app.invoiceNumber).toBe(`INV-${new Date().getFullYear()}-002`);
    expect(app.items[0].hsn).toBe('');
  });

  it('registers a guest and saves the same draft after authentication', async () => {
    const fixture = await createGuestFixture();
    const app = fixture.componentInstance;
    app.invoiceNumber = `INV-${new Date().getFullYear()}-001`;
    app.seller = { name: 'Seller Ltd', gstin: '', address: 'Seller address', state: 'Delhi' };
    app.buyer = { name: 'Buyer Ltd', gstin: '', address: 'Buyer address', state: 'Delhi' };
    app.loginData = { email: 'owner@example.com', password: 'StrongPassword123!' };
    app.registerData = { displayName: 'Owner', businessName: 'Seller Ltd' };
    app.openAuth('register', 'save');

    app.authenticate();
    const csrfRequest = httpTesting.expectOne(`${environment.apiUrl}/auth/csrf`);
    expect(csrfRequest.request.withCredentials).toBeTrue();
    csrfRequest.flush({ requestToken: 'csrf-token' });

    const registerRequest = httpTesting.expectOne(`${environment.apiUrl}/auth/register`);
    expect(registerRequest.request.withCredentials).toBeTrue();
    expect(registerRequest.request.headers.get('X-XSRF-TOKEN')).toBe('csrf-token');
    expect(registerRequest.request.body).toEqual({
      email: 'owner@example.com',
      password: 'StrongPassword123!',
      displayName: 'Owner',
      businessName: 'Seller Ltd'
    });
    registerRequest.flush({
      userId: 'user-id',
      displayName: 'Owner',
      email: 'owner@example.com',
      activeTenantId: 'tenant-id',
      tenants: []
    });

    httpTesting.expectOne(`${environment.apiUrl}/auth/csrf`).flush({ requestToken: 'csrf-token-2' });
    const invoiceRequest = httpTesting.expectOne(`${environment.apiUrl}/invoices/`);
    expect(invoiceRequest.request.withCredentials).toBeTrue();
    expect(invoiceRequest.request.headers.get('X-XSRF-TOKEN')).toBe('csrf-token-2');
    expect(invoiceRequest.request.body.invoiceNumber).toBe(`INV-${new Date().getFullYear()}-001`);
    expect(invoiceRequest.request.body.seller.name).toBe('Seller Ltd');
    invoiceRequest.flush({ id: 'invoice-id' });

    await fixture.whenStable();
    expect(app.isLoggedIn).toBeTrue();
    expect(app.statusMessage).toBe('Invoice saved successfully.');
    expect(app.invoiceNumber).toBe(`INV-${new Date().getFullYear()}-001`);
    expect(localStorage.getItem('bivzy_last_invoice_number')).toBe(`INV-${new Date().getFullYear()}-001`);
  });

  it('restores and saves the authenticated seller profile through the API', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    httpTesting.expectOne(`${environment.apiUrl}/auth/me`).flush({
      userId: 'user-id',
      displayName: 'Owner',
      email: 'owner@example.com',
      activeTenantId: 'tenant-id',
      tenants: []
    });

    const profileRequest = httpTesting.expectOne(`${environment.apiUrl}/seller-profile/`);
    expect(profileRequest.request.withCredentials).toBeTrue();
    profileRequest.flush({
      name: 'Cloud Seller',
      gstin: null,
      address: 'Cloud address',
      state: 'Delhi'
    });
    await fixture.whenStable();

    const app = fixture.componentInstance;
    expect(app.seller.name).toBe('Cloud Seller');
    expect(JSON.parse(localStorage.getItem('bivzy_seller_profile')!).name).toBe('Cloud Seller');

    app.seller = { name: 'Updated Seller', gstin: '', address: 'Updated address', state: 'Delhi' };
    app.saveSellerProfile();
    httpTesting.expectOne(`${environment.apiUrl}/auth/csrf`).flush({ requestToken: 'csrf-token' });
    const saveRequest = httpTesting.expectOne(`${environment.apiUrl}/seller-profile/`);
    expect(saveRequest.request.body).toEqual(app.seller);
    expect(saveRequest.request.withCredentials).toBeTrue();
    saveRequest.flush(app.seller);
    await fixture.whenStable();

    expect(app.saveText).toBe('Saved!');
  });
});
