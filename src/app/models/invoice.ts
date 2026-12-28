export interface InvoiceItem {
  description: string;
  hsn: string;
  qty: number;
  rate: number;
  gstRate: number;
}

export interface AuthSession {
  userId: string;
  displayName: string;
  email: string;
  activeTenantId: string | null;
  tenants: { id: string; name: string; role: string }[];
}

export interface InvoiceSummary {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  totalAmount: number;
  createdAt: string;
}

export interface SavedInvoice extends InvoiceSummary {
  seller: SellerProfile;
  buyer: SellerProfile;
  items: InvoiceItem[];
  notes: string | null;
}

export interface SellerProfile {
  name: string;
  gstin: string | null;
  address: string;
  state: string;
}
