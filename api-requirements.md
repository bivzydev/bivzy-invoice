# Bivzy Invoice API

The Angular client uses this API for account sessions, cloud seller-profile sync,
and private invoice history.

## Base URL

Production Angular configuration currently uses:
`https://app-bizflow-api-dev-guggb7f8f2aeckem.centralindia-01.azurewebsites.net/api`

For local development, `src/environments/environment.development.ts` uses
`/api`, proxied to `http://localhost:5009`.

## Authentication and CSRF

The API issues a 30-day HttpOnly session cookie. Mutating requests require a
CSRF token:

1. `GET /auth/csrf` returns `{ "requestToken": "..." }` and sets the matching
   `bivzy_invoice_csrf` cookie.
2. Send that token in `X-XSRF-TOKEN` for registration, login, logout, profile
   writes, and invoice writes. Browser requests must include credentials.
3. `GET /auth/me` restores the signed-in account and available business
   workspaces. `POST /auth/register`, `POST /auth/login`, and `POST /auth/logout`
   create, start, and revoke sessions.

Invoice and seller-profile routes require an authenticated session and scope all
data to its active business workspace.

## Seller profile

- `GET /seller-profile` returns the current workspace's seller profile, or
  `404 Not Found` if none has been saved.
- `POST /seller-profile` creates or replaces that profile.

```json
{
  "name": "Bivzy Demo",
  "gstin": "07AABCU9603R1ZM",
  "address": "New Delhi",
  "state": "Delhi"
}
```

The Angular client also updates the cloud seller profile when an invoice is
created or replaced. It retains the device-local profile for guest use.

## Invoices

- `POST /invoices` creates an invoice and returns `201 Created`.
- `GET /invoices` returns the current workspace's history with
  `id`, `invoiceNumber`, `invoiceDate`, `totalAmount`, and `createdAt`.
- `GET /invoices/{id}` returns the complete invoice.
- `PUT /invoices/{id}` replaces an invoice.
- `DELETE /invoices/{id}` deletes an invoice.

Create and update requests use the Angular contract:

```json
{
  "invoiceNumber": "INV-2026-001",
  "invoiceDate": "2026-12-23",
  "seller": {
    "name": "Bivzy Demo",
    "gstin": "07AABCU9603R1ZM",
    "address": "New Delhi",
    "state": "Delhi"
  },
  "buyer": {
    "name": "Example Customer",
    "gstin": null,
    "address": "Gurugram",
    "state": "Haryana"
  },
  "items": [
    {
      "description": "Software Development Services",
      "hsn": "998314",
      "qty": 1,
      "rate": 10000,
      "gstRate": 18
    }
  ],
  "notes": "Payment due within 15 days.",
  "totalAmount": 11800
}
```

The API recalculates totals from line items and seller/buyer states; client
`totalAmount` is accepted for compatibility but is not trusted. Invoice IDs
belong to one workspace and are not accessible from another.

## Deployment notes

Configure the API CORS allowlist for `https://invoice.bivzy.com` and local
development. The production API currently uses a cross-origin Azure App Service
URL; configure credentialed CORS and HTTPS cookies there, or use a same-site
custom API domain to avoid browser third-party-cookie restrictions.
