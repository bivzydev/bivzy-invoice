# Bivzy Invoice

Angular GST invoice generator for Indian businesses. Guest invoices and seller
details remain available locally; signed-in accounts can sync the seller
profile and save invoice history to the Bivzy API.

## Local development

Run the API and Angular app in separate terminals from the workspace root:

```powershell
dotnet run --project .\bivzy-api\src\Bivzy.Api\Bivzy.Api.csproj
npm --prefix .\bivzy-invoice start
```

The Angular dev server proxies `/api` to `http://localhost:5009`. Open
`http://localhost:4200`.

## API integration

Production builds use the API URL in `src/environments/environment.ts`.
Development builds use `/api` from `src/environments/environment.development.ts`.
The client and API share the contract and setup details in
[api-requirements.md](./api-requirements.md).

Authenticated requests use a 30-day HttpOnly session cookie and a CSRF token.
Saved seller profiles and invoice history are scoped to the account's business
workspace. Guest profile data is stored in browser local storage with schema
validation and recovery from corrupt saved values.

The Download PDF action creates a multi-page A4 PDF in the browser. The Print
action remains available for browser-specific print and PDF settings.

## Build and tests

```powershell
npm --prefix .\bivzy-invoice run build
npm --prefix .\bivzy-invoice test -- --watch=false
```

For API configuration, migrations, and production storage requirements, see
the [Bivzy API README](../bivzy-api/src/Bivzy.Api/README.md).
