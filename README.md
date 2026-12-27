# CaterPro — Backend API Server

## Purpose

The **CaterPro Backend API** is an Express.js and MongoDB service that powers secure data operations, JWT/JWKS authentication verification, role-based access control (`customer`, `manager`, `admin`), catering package search and filtering, booking lifecycle management, customer reviews, and Stripe payment verification for the CaterPro platform.

---

## Architecture & Conventions

Structured following the `mentorlagbe-server` pattern:

- **JWT & JWKS Verification:** Validates client Bearer tokens against BetterAuth Remote JWKS (`/api/auth/jwks` on `CLIENT_URL`) with HS256 `JWT_SECRET` fallback.
- **Role-Based Middlewares:** Dedicated `verifyToken`, `verifyCustomer`, `verifyManager`, and `verifyAdmin` middlewares resolving roles from MongoDB `caterpro.user`.
- **Database (`caterpro`):** Matches `CaterPro/src/lib/db.ts` collections: `packages`, `categories`, `bookings`, `user`, `payments`, and `reviews`.
- **Booking & Payment Flow:** Customers request bookings (`pending`); managers accept (`confirmed`), progress (`in_progress`), reject (`rejected`), or complete (`completed`). Payments verify Stripe Checkout sessions against replay/spoofing and mark bookings `paid`. Reviews unlock for customers with paid bookings and automatically recompute package ratings.

---

## Environment Variables

Configure the following variables in your `.env` file:

| Variable | Description |
| :--- | :--- |
| `MONGODB_URI` | MongoDB connection string |
| `PORT` | Server port (defaults to `8000`) |
| `CLIENT_URL` | Frontend origin for CORS & BetterAuth JWKS (e.g. `http://localhost:3000`) |
| `JWT_SECRET` | Optional HS256 fallback secret |
| `STRIPE_SECRET_KEY` | Stripe secret key for Checkout session verification |

---

## NPM Scripts

- `npm start` — Run server with `node index.js`
- `npm run dev` — Run server in watch mode with `node --watch index.js`

---

## NPM Packages Used

| Package | Description |
| :--- | :--- |
| `express` | Fast, minimalist Node.js web framework for REST APIs |
| `mongodb` | Official MongoDB driver for database queries |
| `jose` | Standards-compliant JWT and Remote JWKS verification |
| `stripe` | Stripe SDK for server-side Checkout session retrieval and verification |
| `cors` | Cross-Origin Resource Sharing middleware for frontend integration |
| `dotenv` | Environment variable loader for configuration management |
