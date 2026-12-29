# CaterPro — Backend API Server

## Purpose

The **CaterPro Backend API** is a modular Express.js and MongoDB REST API server that powers authentication verification, role-based access control (`customer`, `manager`, `admin`), catering package & category management, booking lifecycle workflows, Stripe payment verification, verified customer reviews, and the **CaterPro Assistant** Gemini AI chatbot.

---

## Folder Structure

```text
CaterPro-Server/
├── server.js
├── package.json
└── src/
    ├── app.js
    ├── config/
    │   └── db.js
    ├── middleware/
    │   ├── databaseMiddleware.js
    │   ├── resolveUserRole.js
    │   ├── verifyToken.js
    │   ├── verifyCustomer.js
    │   ├── verifyManager.js
    │   └── verifyAdmin.js
    └── module/
        ├── auth/        (model.js, controller.js, route.js)
        ├── category/    (model.js, controller.js, route.js)
        ├── package/     (model.js, controller.js, route.js)
        ├── booking/     (model.js, controller.js, route.js)
        ├── payment/     (model.js, controller.js, route.js)
        ├── review/      (model.js, controller.js, route.js)
        ├── admin/       (model.js, controller.js, route.js)
        └── ai/          (model.js, controller.js, route.js)
```

---

## Architecture

- **`server.js`** — Entry point. Connects to MongoDB via `connectDB()` and listens on `PORT` locally; exports the Express `app` for serverless deployments (e.g. Vercel).
- **`src/app.js`** — Configures CORS, `express.json()`, `GET /` health check, `databaseMiddleware`, all module routes, and global error handling.
- **`src/config/db.js`** — Cached MongoDB connection (`connectDB()`, `getDB()`) targeting the `caterpro` database, plus `getObjectId()` and `escapeRx()` helpers.
- **`src/middleware/`** — Database readiness check, JWT verification (BetterAuth Remote JWKS primary + `JWT_SECRET` HS256 fallback), and role checks resolved from `caterpro.user`.
- **`src/module/<name>/`** — Each domain module separates concerns cleanly:
  - `route.js` — HTTP method, path, and middleware wiring.
  - `controller.js` — Request parsing, validation, and HTTP responses.
  - `model.js` — MongoDB collection queries only.

---

## API Route List

Base URL: `http://localhost:8000`

| Method | Endpoint | Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | Public | Server health check |
| `POST` | `/jwt` | Public | Generate HS256 fallback JWT signed with `JWT_SECRET` |
| `GET` | `/auth/me` | Login token | Return authenticated user claims and resolved role |
| `GET` | `/categories` | Public | Get all catering categories |
| `POST` | `/categories` | Admin | Create a new category |
| `GET` | `/packages/count` | Public | Count packages (supports `category`, `managerEmail`) |
| `GET` | `/packages` | Public | Search, filter, sort, and paginate catering packages |
| `GET` | `/packages/:id` | Public | Get single catering package details |
| `POST` | `/packages` | Manager / Admin | Create a new catering package |
| `PATCH` | `/packages/:id` | Manager (owner) / Admin | Update a catering package |
| `DELETE` | `/packages/:id` | Manager (owner) / Admin | Delete a catering package |
| `POST` | `/bookings` | Login token | Submit a booking request (`pending`, zero upfront payment) |
| `GET` | `/bookings/count` | Login token | Count bookings with optional filters |
| `GET` | `/bookings` | Login token | List bookings scoped by role (`customer`, `manager`, `admin`) |
| `GET` | `/bookings/:id` | Owner / Manager / Admin | Get single booking details |
| `PATCH` | `/bookings/:id` | Manager (assigned) / Admin | Update status (`pending`, `confirmed`, `in_progress`, `completed`, `rejected`) |
| `DELETE` | `/bookings/:id` | Customer (owner) | Cancel a `pending` booking |
| `POST` | `/payments/create-checkout-session` | Customer (owner) | Create Stripe Checkout session for a `completed`, `unpaid` booking |
| `POST` | `/payments/verify` | Login token | Verify Stripe Checkout session & mark booking `paid` |
| `GET` | `/payments` | Login token | List payment records (own records, or all for admin) |
| `GET` | `/reviews` | Public | Get reviews & average rating for a `packageId` |
| `POST` | `/reviews` | Customer (paid booking) | Submit or update a review and recompute package rating |
| `GET` | `/admin/users` | Admin | List all platform users |
| `PATCH` | `/admin/users` | Admin | Update a user's role (`customer`, `manager`, `admin`) |
| `POST` | `/ai/chat` | Public | **CaterPro Assistant** (Gemini AI grounded in live catalog data) |

Protected routes require the header:

```text
Authorization: Bearer <YOUR_TOKEN>
```

---

## Environment Variables

Configure the following variables in your `.env` file:

| Variable | Description |
| :--- | :--- |
| `MONGODB_URI` | MongoDB connection string |
| `PORT` | Server port (defaults to `8000`) |
| `CLIENT_URL` | Frontend origin for CORS & BetterAuth JWKS (e.g. `http://localhost:3000`) |
| `JWT_SECRET` | HS256 secret for fallback JWT signing & verification |
| `STRIPE_SECRET_KEY` | Stripe secret key for Checkout session creation and verification |
| `GEMINI_API_KEY` | Google Gemini API key for CaterPro Assistant (server-side only) |
| `GEMINI_AI_MODEL` | Gemini model name (defaults to `gemini-3.5-flash-lite` with fallback chain) |

---

## Running the Server

```bash
# Install dependencies
npm install

# Development (with nodemon auto-restart)
npm run dev

# Production
npm start
```

---

## NPM Packages Used

| Package | Type | Description |
| :--- | :--- | :--- |
| `express` | dependency | Fast, minimalist Node.js web framework for REST APIs |
| `mongodb` | dependency | Official MongoDB driver for database queries |
| `jose` | dependency | Standards-compliant JWT and Remote JWKS verification |
| `stripe` | dependency | Stripe SDK for server-side Checkout creation & verification |
| `cors` | dependency | Cross-Origin Resource Sharing middleware |
| `dotenv` | dependency | Environment variable loader |
| `nodemon` | devDependency | Auto-restart server on file changes during development |
