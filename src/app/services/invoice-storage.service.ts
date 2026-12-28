import { Inject, Injectable, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { SellerProfile } from '../models/invoice';

@Injectable({ providedIn: 'root' })
export class InvoiceStorageService {
  errorMessage = '';

  constructor(@Inject(PLATFORM_ID) private readonly platformId: object) {}

  readSellerProfile(validStates: string[]): SellerProfile | null {
    const saved = this.read('bivzy_seller_profile');
    if (!saved) return null;

    try {
      const parsed: unknown = JSON.parse(saved);
      if (!this.isSellerProfile(parsed, validStates)) {
        throw new Error('Saved business profile has an unsupported format.');
      }
      return parsed;
    } catch {
      this.remove('bivzy_seller_profile');
      this.errorMessage =
        'Saved business information was unreadable and has been reset.';
      return null;
    }
  }

  readLastInvoiceNumber(): string | null {
    return this.read('bivzy_last_invoice_number');
  }

  writeSellerProfile(profile: SellerProfile): boolean {
    return this.write('bivzy_seller_profile', JSON.stringify(profile));
  }

  writeLastInvoiceNumber(invoiceNumber: string): boolean {
    return this.write('bivzy_last_invoice_number', invoiceNumber);
  }

  private isSellerProfile(
    value: unknown,
    validStates: string[]): value is SellerProfile {
    if (typeof value !== 'object' || value === null) return false;
    const profile = value as Partial<SellerProfile>;
    return typeof profile.name === 'string'
      && (typeof profile.gstin === 'string' || profile.gstin === null)
      && typeof profile.address === 'string'
      && typeof profile.state === 'string'
      && validStates.includes(profile.state);
  }

  private read(key: string): string | null {
    if (!isPlatformBrowser(this.platformId)) return null;
    try {
      return localStorage.getItem(key);
    } catch {
      this.errorMessage =
        'Browser storage is unavailable. Your work remains in this tab.';
      return null;
    }
  }

  private write(key: string, value: string): boolean {
    if (!isPlatformBrowser(this.platformId)) return false;
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      this.errorMessage =
        'Browser storage is unavailable. Your work remains in this tab.';
      return false;
    }
  }

  private remove(key: string): void {
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      localStorage.removeItem(key);
    } catch {
      this.errorMessage =
        'Browser storage is unavailable. Your work remains in this tab.';
    }
  }
}
