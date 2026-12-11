# Sweet Web Beauty

[![CI](https://github.com/oinga01/sweet-web-beauty/actions/workflows/ci.yml/badge.svg)](https://github.com/oinga01/sweet-web-beauty/actions/workflows/ci.yml)
![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL%20%2B%20RLS-3ECF8E?logo=supabase&logoColor=white)
![Stripe](https://img.shields.io/badge/Stripe-test%20mode-635BFF?logo=stripe&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Tests](https://img.shields.io/badge/tests-Vitest%20%7C%20Playwright-6E9F18)
![Status](https://img.shields.io/badge/status-pre--launch-orange)

A bilingual (French / English) multi-brand beauty e-commerce platform for Canada (CAD) and the United States (USD), built for a dropshipping business model. It includes a full storefront, customer accounts, Stripe Checkout payments, transactional emails and a complete back office (orders, suppliers, purchase orders, refunds, returns, support, privacy requests).

> **Project status — pre-launch.** The store is **closed to real sales**. Payments were tested end to end with **Stripe in test mode only**; **real (live) payments have not been validated** and remain to be tested before any launch.

---

## Table of Contents

- [Project Overview](#project-overview)
- [Project Objectives](#project-objectives)
- [Key Features](#key-features)
- [Technology Stack](#technology-stack)
- [System Architecture](#system-architecture)
- [Project Structure](#project-structure)
- [Database Architecture](#database-architecture)
- [Authentication and Security](#authentication-and-security)
- [Payment Integration](#payment-integration)
- [Installation Instructions](#installation-instructions)
- [Environment Variables](#environment-variables)
- [Running Locally](#running-locally)
- [Testing](#testing)
- [Deployment](#deployment)
- [Screenshots](#screenshots)
- [Live Demo](#live-demo)
- [Current Limitations](#current-limitations)
- [Future Improvements](#future-improvements)

---

## Project Overview

Sweet Web Beauty is the name of the **store**, not a cosmetics brand: it resells products from several brands, starting with skincare, and is designed to grow into other product families (makeup, hair care, fragrances, accessories) without rebuilding the site.

The application covers the whole order lifecycle of a dropshipping store:

1. A customer browses a bilingual catalog with prices set independently per market (CAD / USD).
2. The server recomputes every amount (prices, shipping, taxes, promotions) and creates the order.
3. Payment happens on Stripe's hosted Checkout page; a signed webhook confirms it.
4. The admin generates one purchase order per supplier (PDF), tracks supply and shipping, and handles refunds, returns, disputes and support requests.

## Project Objectives

| Objective | How it is addressed |
|---|---|
| Never trust the browser | The cart holds only `{ variantId, quantity }`; the server rebuilds the quote; amounts are frozen on the order before payment |
| Sell only what may be sold | Per-market "purchase gating": authorized brand, internal compliance approval, price, stock, active supplier, open store |
| Bilingual and bi-national by design | `next-intl` with translated paths (`/fr/boutique` ↔ `/en/shop`), separate CAD and USD prices, Canadian sales taxes (GST/HST/QST/PST) |
| Secure by default | Row Level Security on every table, admin MFA enforced in the database, closed-by-default flags for sales, payments and emails |
| Extensible catalog | Product types, attributes and filters defined in the database, not in code |
| Testable | Pure domain layer, real PostgreSQL tests (migrations, RLS, triggers) and end-to-end tests on desktop and mobile |

## Key Features

### Storefront

- Home, shop, categories, brands, new arrivals, best sellers, promotions, gift sets, product pages with variants
- Instant search with suggestions; shop filters generated from product attributes
- Guest cart, market selector (Canada / United States), currency always displayed
- Checkout through Stripe Checkout and an order confirmation page
- Information pages (shipping, returns, refunds, privacy, cookies, accessibility, FAQ, contact), maintenance and "opening soon" modes
- SEO: `hreflang`, sitemap, `robots.txt` (no indexing outside production)

### Customer accounts

- Sign up, sign in, password reset (Supabase Auth)
- Order history, support requests and return requests
- Privacy requests (export, correction, consent withdrawal, anonymization)
- Newsletter with double opt-in and one-click unsubscribe (signed links)

### Administration (two-factor authentication required)

| Module | Capabilities |
|---|---|
| Products, prices, brands, categories, product types | CRUD, per-market prices and approvals, attributes, CSV import |
| Orders and transactions | Three independent status machines (payment, supply, shipping), history, cancellations |
| Refunds and disputes | Full and partial refunds through Stripe, capped and idempotent; dispute tracking |
| Suppliers and purchase orders | Supplier catalog and costs, one purchase order per supplier, PDF generation, optional email sending |
| Margins | Estimated margin per order and per product, refunds deducted |
| Returns and support | Return workflow linked to refunds, support tickets with automatic priority |
| Customers, marketing, emails | Customer records, promotions, editable bilingual email templates |
| Privacy | Audited JSON export, anonymization, append-only request log |
| Settings | Store opening, return windows, admin alert address |

## Technology Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router, React Server Components, Server Actions), React 19 |
| Language | TypeScript (strict) |
| UI | Tailwind CSS 4, Radix UI primitives (shadcn/ui style), Lucide icons, Sonner |
| Internationalization | next-intl (French / English, translated routes) |
| Validation | Zod (forms, actions, webhooks, environment variables) |
| Database and auth | Supabase: PostgreSQL, Auth (email + password, TOTP MFA), Storage |
| Payments | Stripe Checkout + signed webhooks (`stripe` SDK) |
| Emails | Resend, through a database outbox queue |
| PDF | pdf-lib (supplier purchase orders) |
| Testing | Vitest, PGlite (embedded PostgreSQL), Playwright |
| Tooling | ESLint, GitHub Actions, Docker, Render Blueprint |

## System Architecture

```mermaid
flowchart LR
    B["Browser<br/>customer / admin"] -->|HTTPS| N["Next.js App Router<br/>RSC, Server Actions, Route Handlers"]
    N --> D["Domain layer<br/>src/lib/domain (pure TypeScript)"]
    N -->|"supabase-js + RLS"| S[("Supabase<br/>PostgreSQL, Auth, Storage")]
    N -->|PaymentGateway| ST["Stripe Checkout"]
    ST -->|"signed webhook"| W["/api/webhooks/stripe"]
    W --> S
    N -->|"email_outbox queue"| R["Resend"]
    N -->|"PDF purchase orders"| SUP["Suppliers"]
```

Design principles:

- **The server decides.** Prices, taxes, purchase rights, statuses and roles are checked on the server, and critical checks are repeated in SQL.
- **Pure domain layer.** `src/lib/domain` (pricing, taxes, shipping, addresses, order status machines, purchase gating, promotions) depends on neither Next.js, Supabase nor Stripe, so it is unit-tested without a network.
- **Replaceable providers.** Payments go through a `PaymentGateway` interface and supplier integrations through a `SupplierConnector` interface.
- **Idempotency everywhere.** Checkout attempts, webhook events, refunds and emails use idempotency or deduplication keys.

More detail (in French): [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Project Structure

```
sweet-web-beauty/
├── src/
│   ├── app/
│   │   ├── [locale]/(store)/     Public storefront and customer account pages
│   │   ├── [locale]/admin/       Back office (MFA-protected)
│   │   └── api/                  Route handlers: Stripe webhook, cron, health, search, exports, PDF
│   ├── components/               UI primitives (ui/) and feature components (cart, product, admin…)
│   ├── i18n/                     next-intl routing and translated paths
│   ├── lib/
│   │   ├── domain/               Pure business rules (no I/O)
│   │   ├── catalog/              Catalog access (demo + Supabase implementations)
│   │   ├── payments/             Stripe helpers shared by the app and scripts
│   │   └── env.ts, env-schema.ts Validated environment variables
│   └── server/                   Server-only code: actions, payments, email, suppliers, auth
├── messages/                     UI translations (fr.json, en.json)
├── supabase/
│   ├── migrations/               Versioned SQL schema (16 migrations)
│   ├── seed.sql                  Demo data (development only)
│   └── dev/                      Development-only SQL helpers (test product, test orders)
├── tests/
│   ├── unit/                     Domain, validation and helper tests
│   ├── db/                       Database tests on embedded PostgreSQL (schema, RLS, functions)
│   └── e2e/                      Playwright tests (desktop, mobile, empty store)
├── scripts/                      Environment checker, seed generator, Stripe CLI relay
├── docs/                         Architecture, security, deployment, admin and supplier guides
├── .github/workflows/ci.yml      Typecheck, lint, tests, build, end-to-end tests
├── Dockerfile                    Multi-stage production image (non-root user)
└── render.yaml                   Render Blueprint (preview service)
```

## Database Architecture

PostgreSQL on Supabase: **56 tables** defined in 16 versioned migrations, with Row Level Security enabled on every table.

| Domain | Main tables |
|---|---|
| Catalog | `products`, `product_variants`, `product_prices`, `product_images`, `brands`, `categories`, `product_types`, `attribute_definitions`, `product_attribute_values` |
| Compliance | `product_market_approvals`, `product_compliance_documents`, `product_ingredients` |
| Customers | `profiles`, `addresses`, `favorites`, `carts`, `cart_items`, `marketing_consents`, `newsletter_subscribers` |
| Orders | `orders`, `order_items`, `order_status_history`, `shipments`, `shipment_items` |
| Payments | `payments`, `payment_events`, `refunds`, `disputes` |
| Suppliers | `suppliers`, `supplier_products`, `supplier_purchase_orders`, `supplier_purchase_order_items`, `delivery_issues` |
| After-sales | `return_requests`, `return_request_items`, `support_requests`, `support_messages` |
| Privacy | `privacy_requests`, `privacy_request_log` |
| Pricing rules | `promotions`, `promotion_targets`, `shipping_zones`, `shipping_rates`, `tax_settings` |
| Platform | `roles`, `permissions`, `role_permissions`, `user_roles`, `store_settings`, `email_outbox`, `email_template_overrides`, `audit_logs` |

Key design decisions:

- Amounts are stored as **integer cents** (`bigint`); CAD and USD prices are entered independently (no automatic conversion).
- Orders keep **frozen copies** of names, SKUs, prices, taxes and addresses.
- Status transitions are enforced both in TypeScript and by SQL triggers; every change is recorded in `order_status_history` and in the append-only `audit_logs`.
- Sensitive operations are transactional SQL functions (`create_checkout_order`, `mark_order_paid`, `request_refund`, `generate_purchase_orders`, `claim_email_batch` with `SKIP LOCKED`…).

## Authentication and Security

| Threat | Control |
|---|---|
| Unauthorized data access | RLS on all tables; minimal privileges for `anon` and `authenticated`; every callable function reviewed and explicitly granted |
| Admin account takeover | Admin = `admin` role **and** an MFA session (`aal2`), checked in SQL by `is_admin()` |
| Price tampering | Amounts recomputed on the server and frozen on the order; the Checkout session is built from the order total |
| Forged payment confirmation | Webhook signature verified on the raw body; the confirmation page re-reads the session from Stripe; amount, currency and mode compared with the order |
| Duplicate processing | Webhook events stored once; idempotency keys on checkout and refunds |
| Secret leakage | Secret keys only in server-only modules, never `NEXT_PUBLIC_`; `sk_live_` refused outside production |
| Injection / XSS | Zod validation at every boundary, parameterized queries, Content Security Policy and security headers |
| Open redirect, brute force | Safe redirect helper; rate limiting on sign-in, checkout, support, privacy and newsletter actions |
| Regressions | A database "security gate" test fails if a table lacks RLS, if a visitor can read a non-public table or write anything, or if a callable function was not reviewed |

See [docs/SECURITY.md](docs/SECURITY.md) (in French) for the full list of controls and the incident log.

## Payment Integration

```
Cart ──► startCheckout (server action)
          1. buildQuote: full server-side recomputation, promotion re-checked
          2. create_checkout_order: "pending" order with frozen copies (idempotent)
          3. Stripe Checkout session (idempotency key, server amounts, card only)
Customer pays on Stripe ──► confirmation page re-reads the session from Stripe
Stripe ──► POST /api/webhooks/stripe
          1. signature verified (STRIPE_WEBHOOK_SECRET)
          2. event recorded once (payment_events)
          3. mark_order_paid: lock, compare amount/currency/mode, flag duplicate payments
          4. confirmation email and admin alert queued
```

- Handled events: `checkout.session.*`, `payment_intent.payment_failed`, `refund.*`, `charge.dispute.*`.
- Refunds are capped at *paid − already refunded*, idempotent, and applied from Stripe's result.
- `PAYMENTS_MODE=disabled | test | live`; `live` is refused unless `APP_ENV=production` **and** the key is a live key.
- `npm run stripe:listen` relays webhooks locally through the Stripe CLI and masks secrets in its output.

> **Tested:** payments in CAD and USD, declined cards, interrupted checkouts, full and partial refunds and webhooks, all with **Stripe test mode** and test cards.
> **Not tested:** live payments. They must be validated end to end (activated Stripe account, production webhook, real refund) before sales are opened.

## Installation Instructions

Prerequisites:

- Node.js **20.9 or later** (CI uses Node 24) and npm
- Optional: a [Supabase](https://supabase.com) project, a [Stripe](https://stripe.com) account in test mode, a [Resend](https://resend.com) account, the Stripe CLI

```bash
git clone https://github.com/oinga01/sweet-web-beauty.git
cd sweet-web-beauty
npm ci
cp .env.example .env.local
```

Without any external service, the site runs on a **built-in demo catalog** (`DEMO_CATALOG=on`): browsing, search and cart work; checkout stays closed.

To connect a database:

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push --remote          # applies supabase/migrations
```

Then, in development only, load `supabase/seed.sql` from the Supabase SQL editor for demo data, and grant the `admin` role to your account as described in [docs/ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md).

## Environment Variables

Copy [`.env.example`](.env.example) to `.env.local`. **Never commit `.env.local`** (it is ignored by Git). Variables prefixed `NEXT_PUBLIC_` are visible in the browser and must never hold a secret.

| Variable | Needed for | Secret | Description |
|---|---|---|---|
| `APP_ENV` | always | no | `development`, `test`, `preview` or `production` |
| `NEXT_PUBLIC_SITE_URL` | always | no | Public URL of the site |
| `DEMO_CATALOG` | optional | no | `on` / `off`; forced `off` in production |
| `MAINTENANCE_MODE` | optional | no | `on` shows the maintenance page |
| `NEXT_PUBLIC_SUPABASE_URL` | accounts, admin | no | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | accounts, admin | no | Supabase publishable (anon) key |
| `SUPABASE_SECRET_KEY` | payments, emails | **yes** | Supabase secret key, server only |
| `PAYMENTS_MODE` | payments | no | `disabled`, `test` or `live` |
| `STRIPE_SECRET_KEY` | payments | **yes** | `sk_test_…` or restricted `rk_test_…` |
| `STRIPE_WEBHOOK_SECRET` | live payments | **yes** | `whsec_…` |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | optional | no | Reserved for future embedded forms |
| `TEST_CHECKOUT` | optional | no | `on` lets test-card orders through, development only |
| `RESEND_API_KEY` | emails | **yes** | Resend "Sending access" key |
| `EMAIL_FROM`, `EMAIL_REPLY_TO` | emails | no | Sender and reply-to addresses |
| `EMAIL_MODE` | emails | no | `off`, `restricted` or `live` (forced to `restricted` outside production) |
| `EMAIL_ALLOWED_RECIPIENTS` | restricted mode | no | Comma-separated allow-list |
| `SUPPLIER_EMAILS` | optional | no | `on` allows emailing purchase orders (one explicit click each) |
| `CRON_SECRET` | email job | **yes** | At least 32 random characters |
| `LINK_SIGNING_SECRET` | recommended | **yes** | At least 32 random characters; signs newsletter links |
| `SENTRY_DSN` | optional | no | Reserved for error monitoring (not wired yet) |

Check your configuration without printing any value:

```bash
npm run check:env
```

## Running Locally

```bash
npm run dev            # http://localhost:3000/en or http://localhost:3000/fr
```

| Command | Purpose |
|---|---|
| `npm run dev` | Development server |
| `npm run build` then `npm start` | Local production build |
| `npm run typecheck` | TypeScript (strict) |
| `npm run lint` | ESLint |
| `npm test` | Unit and database tests |
| `npm run test:e2e` | Playwright end-to-end tests (after `npm run build`) |
| `npm run check` | Typecheck + lint + tests + build |
| `npm run stripe:listen` | Relay Stripe test webhooks to the local server |
| `npm run db:seed:generate` | Regenerate `supabase/seed.sql` from the demo catalog |

## Testing

| Suite | Tool | Scope | Tests |
|---|---|---|---|
| Unit | Vitest | Pricing, taxes, shipping, order status machines, purchase gating, validation, email recipients, cookies, redirects, Stripe helpers | 145 |
| Database | Vitest + PGlite | All migrations on an embedded PostgreSQL: schema, RLS, security gate, SQL injection attempts, checkout, refunds, purchase orders, returns, privacy, emails | 99 |
| End-to-end | Playwright | Storefront, cart, accounts, admin access, empty store; desktop (Chrome) and mobile (Pixel 7) | 35 scenarios, 65 runs |

```bash
npm test                              # unit + database, no external service needed
npx playwright install chromium       # once
npm run build && npm run test:e2e     # end-to-end
```

Latest run (December 10, 2026, clean `npm ci` without any external service):

| Check | Result |
|---|---|
| `npm run typecheck` | ✅ passed |
| `npm run lint` | ✅ passed |
| `npm test` (unit + database) | ✅ 30 files, 244 tests passed |
| `npm run build` | ✅ passed (117 pages generated) |
| `npm run test:e2e` (desktop, mobile, empty store) | ✅ 58 passed, 7 skipped |

Skipped end-to-end tests need a Supabase project (sign-in and admin redirection); without one, a dedicated test checks that the admin area fails closed.

Manual tests previously performed with real services (development project, fictitious data only): Stripe test payments, declines and refunds with webhooks; Resend emails in restricted mode; supplier purchase-order workflow; mobile layout.

## Deployment

The app ships as a multi-stage Docker image (non-root user, port 10000) and includes a Render Blueprint (`render.yaml`) for a preview service with payments disabled. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the build commands, environment variables, Stripe webhook setup, database migrations and the launch checklist.

CI (GitHub Actions) runs typecheck, lint, unit and database tests, the production build and the Playwright suite on every push to `main` and on pull requests.

## Screenshots

| Home (desktop) | Product page (desktop) |
|---|---|
| ![Home page](docs/screenshots/home-desktop.png) | ![Product page](docs/screenshots/product-desktop.png) |

| Shop (mobile) | Cart (mobile) |
|---|---|
| ![Shop on mobile](docs/screenshots/shop-mobile.png) | ![Cart on mobile](docs/screenshots/cart-mobile.png) |

*Taken from a local production build with the demo catalog (fictitious products and brands).*

## Live Demo

No public demo is available at the moment. A pre-launch preview ("Opening soon": no products, no payments) was deployed on a free hosting instance but is currently not operational. To try the project, run it locally with the demo catalog (see [Running Locally](#running-locally)).

## Current Limitations

- **Real payments are not validated**: only Stripe test mode has been used, and sales are closed (`sales_enabled = false`).
- No live demo, production database or custom domain yet.
- Taxes use an in-house configurable engine that still needs review by an accountant; US sales tax (nexus) is not automated.
- Supplier integrations are manual (PDF / email purchase orders); no supplier API connector yet.
- Error monitoring (`SENTRY_DSN`) is not wired; a strict nonce-based CSP is planned (a static CSP is used today).
- Legal pages and the compliance checklist are templates that require professional review before launch.
- Internal documentation in `docs/` is written in French (except the deployment guide).

## Future Improvements

- Validate live payments end to end, then open sales behind the existing feature flags
- Stripe Tax for US sales tax, and tax classes per product type
- Supplier API connectors through the existing `SupplierConnector` interface
- Database-backed carts for signed-in customers across devices
- Nonce-based Content Security Policy and error monitoring
- Admin-editable home page content; extensible units and per-profile compliance checklists

---

## Documentation

| File | Content |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Technical choices, payment flow, statuses, decision log (French) |
| [docs/SECURITY.md](docs/SECURITY.md) | Security controls and incident log (French) |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Deployment guide |
| [docs/ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md) | Store administration (French) |
| [docs/SUPPLIER_GUIDE.md](docs/SUPPLIER_GUIDE.md) | Working with suppliers (French) |
| [docs/COMPLIANCE_CHECKLIST.md](docs/COMPLIANCE_CHECKLIST.md) | Cosmetics compliance, Canada / United States (French) |
| [docs/RISKS.md](docs/RISKS.md) | Risk register (French) |

## License

Published as a portfolio project. All rights reserved: no license is granted for reuse without the author's permission.
