# API Requirements: Bivzy Invoice Sync

This document outlines the API endpoints required to support the Bivzy Invoice application's persistence features.

## Base URL
`https://app-bizflow-api-dev-guggb7f8f2aeckem.centralindia-01.azurewebsites.net/api`

---

## 1. Save/Update Seller Profile

Used to store the business details provided by the user.

- **Endpoint:** `POST /seller-profile`
- **Request Body (JSON):**
```json
{
  "name": "string",
  "gstin": "string",
  "address": "string",
  "state": "string"
}
```
- **Expected Behavior:** If the seller record exists (associated with the user/session), update it; otherwise, create a new record.

---

## 2. Save Invoice

Used to persist a generated invoice.

- **Endpoint:** `POST /invoices`
- **Request Body (JSON):**
```json
{
  "invoiceNumber": "string",
  "invoiceDate": "string",
  "seller": {
    "name": "string",
    "gstin": "string",
    "address": "string",
    "state": "string"
  },
  "buyer": {
    "name": "string",
    "gstin": "string",
    "address": "string",
    "state": "string"
  },
  "items": [
    {
      "description": "string",
      "hsn": "string",
      "qty": "number",
      "rate": "number",
      "gstRate": "number"
    }
  ],
  "notes": "string",
  "totalAmount": "number"
}
```

---

## 3. Retrieve Invoices (Optional Enhancement)

Used to list previously saved invoices.

- **Endpoint:** `GET /invoices`
- **Response (JSON):**
```json
[
  {
    "id": "uuid",
    "invoiceNumber": "string",
    "invoiceDate": "string",
    "totalAmount": "number",
    "createdAt": "timestamp"
  }
]
```
