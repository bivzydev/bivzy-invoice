import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, switchMap } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  AuthSession,
  InvoiceSummary,
  SavedInvoice,
  SellerProfile
} from '../models/invoice';

@Injectable({ providedIn: 'root' })
export class InvoiceApiService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = environment.apiUrl;

  getAuthSession(): Observable<AuthSession> {
    return this.http.get<AuthSession>(`${this.apiUrl}/auth/me`, {
      withCredentials: true
    });
  }

  authenticate(endpoint: '/auth/register' | '/auth/login', body: unknown):
    Observable<AuthSession> {
    return this.postWithCsrf<AuthSession>(endpoint, body);
  }

  logout(): Observable<unknown> {
    return this.postWithCsrf('/auth/logout', {});
  }

  getInvoices(): Observable<InvoiceSummary[]> {
    return this.http.get<InvoiceSummary[]>(`${this.apiUrl}/invoices/`);
  }

  getInvoice(id: string): Observable<SavedInvoice> {
    return this.http.get<SavedInvoice>(`${this.apiUrl}/invoices/${id}`);
  }

  createInvoice(invoice: unknown): Observable<unknown> {
    return this.postWithCsrf('/invoices/', invoice);
  }

  getSellerProfile(): Observable<SellerProfile> {
    return this.http.get<SellerProfile>(`${this.apiUrl}/seller-profile/`, {
      withCredentials: true
    });
  }

  saveSellerProfile(profile: SellerProfile): Observable<unknown> {
    return this.postWithCsrf('/seller-profile/', profile);
  }

  private postWithCsrf<T>(path: string, body: unknown): Observable<T> {
    return this.http.get<{ requestToken: string }>(
      `${this.apiUrl}/auth/csrf`,
      { withCredentials: true }).pipe(
        switchMap(({ requestToken }) =>
          this.http.post<T>(`${this.apiUrl}${path}`, body, {
            headers: new HttpHeaders({ 'X-XSRF-TOKEN': requestToken }),
            withCredentials: true
          }))
      );
  }
}
