import express from 'express';
import cors from 'cors';
import { MongoClient, ObjectId, ServerApiVersion } from 'mongodb';
import { createRemoteJWKSet, jwtVerify, SignJWT } from 'jose';
import Stripe from 'stripe';
import 'dotenv/config';

const app = express();
const PORT = process.env.PORT || 8000;
const CLIENT_URL = (process.env.CLIENT_URL || 'http://localhost:3000').replace(/\/$/, '');
const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;

const escapeRx = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ==========================================
// 1. CORS CONFIGURATION
// Configured strictly via CLIENT_URL env and Vercel preview/production aliases
// ==========================================
const allowedOrigins = new Set(
  [CLIENT_URL, 'http://localhost:3000'].filter(Boolean)
);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const cleanOrigin = origin.replace(/\/$/, '');
      if (
        allowedOrigins.has(cleanOrigin) ||
        /^https:\/\/caterpro[\w-]*\.vercel\.app$/i.test(cleanOrigin)
      ) {
        return callback(null, true);
      }
      return callback(new Error(`CORS blocked for origin: ${origin}`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  })
);

app.use(express.json());

// ==========================================
// 2. REMOTE JWKS & JWT VERIFICATION MIDDLEWARE
// Verifies tokens using Remote JWKS (from Better-Auth) with fallback to JWT_SECRET
// ==========================================
const jwksUrl = new URL('/api/auth/jwks', CLIENT_URL);
const JWKS = createRemoteJWKSet(jwksUrl);

export const verifyToken = async (req, res, next) => {
  const authHeader = req.headers.authorization || req.headers.Authorization;
  if (!authHeader) {
    return res.status(401).send({ message: 'Unauthorized access: No token provided' });
  }

  const token = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : authHeader.trim();

  if (!token) {
    return res.status(401).send({ message: 'Unauthorized access: Invalid token format' });
  }

  try {
    // 1. Primary: Verify against Better-Auth Remote JWKS
    const { payload } = await jwtVerify(token, JWKS);
    req.user = payload;
    req.token = token;
    return next();
  } catch (jwksErr) {
    // 2. Fallback: Verify with HS256 secret if JWT_SECRET is configured
    if (process.env.JWT_SECRET) {
      try {
        const secret = new TextEncoder().encode(process.env.JWT_SECRET);
        const { payload } = await jwtVerify(token, secret);
        req.user = payload;
        req.token = token;
        return next();
      } catch {
        return res.status(401).send({
          message: 'Unauthorized access: Invalid or expired token',
          error: jwksErr.message,
        });
      }
    }

    return res.status(401).send({
      message: 'Unauthorized access: Invalid or expired token',
      error: jwksErr.message,
    });
  }
};

// Role-based access middlewares (matches CaterPro UserRole: customer | manager | admin)
const resolveUserRole = async (req) => {
  const email = (req.user?.email || '').toLowerCase().trim();
  if (email && usersCollection) {
    const userDoc = await usersCollection.findOne({
      email: { $regex: new RegExp(`^${escapeRx(email)}$`, 'i') },
    });
    if (userDoc?.role) return String(userDoc.role).toLowerCase();
  }
  return String(req.user?.role || 'customer').toLowerCase();
};

export const verifyCustomer = async (req, res, next) => {
  const role = await resolveUserRole(req);
  if (role !== 'customer') {
    return res.status(403).send({ message: 'Forbidden: Customer role required' });
  }
  req.userRole = role;
  return next();
};

export const verifyManager = async (req, res, next) => {
  const role = await resolveUserRole(req);
  if (role !== 'manager' && role !== 'admin') {
    return res.status(403).send({ message: 'Forbidden: Catering Manager role required' });
  }
  req.userRole = role;
  return next();
};

export const verifyAdmin = async (req, res, next) => {
  const role = await resolveUserRole(req);
  if (role !== 'admin') {
    return res.status(403).send({ message: 'Forbidden: Admin role required' });
  }
  req.userRole = role;
  return next();
};

// ==========================================
// 3. DATABASE SETUP & COLLECTIONS
// Uses the same `caterpro` database name as CaterPro client (src/lib/db.ts)
// ==========================================
const DB_NAME = 'caterpro';
const uri = process.env.MONGODB_URI;
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

let db;
export let packagesCollection;
export let categoriesCollection;
export let bookingsCollection;
export let usersCollection;
export let paymentsCollection;
export let reviewsCollection;

async function connectDB() {
  try {
    await client.connect();
    db = client.db(DB_NAME);
    packagesCollection = db.collection('packages');
    categoriesCollection = db.collection('categories');
    bookingsCollection = db.collection('bookings');
    usersCollection = db.collection('user');
    paymentsCollection = db.collection('payments');
    reviewsCollection = db.collection('reviews');
    console.log(`Successfully connected to MongoDB (${DB_NAME})!`);
  } catch (err) {
    console.error('MongoDB connection error:', err.message);
  }
}

connectDB();

const getObjectId = (id) => {
  try {
    return new ObjectId(id);
  } catch {
    return null;
  }
};

// ==========================================
// 4. JWT TOKEN GENERATION & SESSION CHECK
// Supports HS256 fallback tokens signed with JWT_SECRET
// ==========================================
const ALLOWED_ROLES = ['customer', 'manager', 'admin'];

app.post('/jwt', async (req, res) => {
  try {
    const email = String(req.body?.email || '').toLowerCase().trim();
    const name = String(req.body?.name || '').trim();
    const requestedRole = String(req.body?.role || 'customer').toLowerCase().trim();

    if (!email) {
      return res.status(400).send({ message: 'Valid email is required to generate token' });
    }
    if (!process.env.JWT_SECRET) {
      return res.status(500).send({ message: 'JWT_SECRET is not configured on server' });
    }

    // Look up authoritative role from DB when available
    let role = ALLOWED_ROLES.includes(requestedRole) ? requestedRole : 'customer';
    let userId = req.body?.id || req.body?.sub || '';
    if (usersCollection) {
      const userDoc = await usersCollection.findOne({
        email: { $regex: new RegExp(`^${escapeRx(email)}$`, 'i') },
      });
      if (userDoc) {
        if (userDoc.role && ALLOWED_ROLES.includes(String(userDoc.role).toLowerCase())) {
          role = String(userDoc.role).toLowerCase();
        }
        userId = String(userDoc._id || userId);
      }
    }

    const payload = {
      sub: userId || email,
      email,
      name: name || email.split('@')[0],
      role,
    };

    const secret = new TextEncoder().encode(process.env.JWT_SECRET);
    const token = await new SignJWT(payload)
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('7d')
      .sign(secret);

    res.send({ token });
  } catch (err) {
    res.status(500).send({ message: 'Failed to generate token', error: err.message });
  }
});

// Verify active token & return current user role/claims (Secured)
app.get('/auth/me', verifyToken, async (req, res) => {
  try {
    const role = await resolveUserRole(req);
    res.send({
      user: {
        id: req.user?.sub || req.user?.id || '',
        email: req.user?.email || '',
        name: req.user?.name || '',
        role,
      },
    });
  } catch (err) {
    res.status(500).send({ message: 'Failed to resolve authenticated user', error: err.message });
  }
});

// ==========================================
// 5. CATEGORIES & PACKAGES API ROUTES
// Fields match CaterPro client types (Category & CateringPackage)
// ==========================================

// Get all categories (Public)
app.get('/categories', async (req, res) => {
  try {
    const categories = await categoriesCollection.find().sort({ name: 1 }).toArray();
    res.send(categories);
  } catch (err) {
    res.status(500).send({ message: 'Failed to fetch categories', error: err.message });
  }
});

// Create category (Secured: Admin only)
app.post('/categories', verifyToken, verifyAdmin, async (req, res) => {
  try {
    const { name, slug, description } = req.body;
    if (!name?.trim()) {
      return res.status(400).send({ message: 'Category name is required' });
    }
    const normalizedSlug =
      slug?.trim().toLowerCase() ||
      name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

    const existing = await categoriesCollection.findOne({ slug: normalizedSlug });
    if (existing) {
      return res.status(409).send({ message: 'A category with this slug already exists' });
    }

    const result = await categoriesCollection.insertOne({
      name: name.trim(),
      slug: normalizedSlug,
      description: description?.trim() || '',
      createdAt: new Date(),
    });
    res.status(201).send(result);
  } catch (err) {
    res.status(500).send({ message: 'Failed to create category', error: err.message });
  }
});

// Count packages (Public with filters)
app.get('/packages/count', async (req, res) => {
  try {
    const query = {};
    if (req.query.managerEmail) {
      query.managerEmail = { $regex: new RegExp(`^${escapeRx(req.query.managerEmail)}$`, 'i') };
    }
    if (req.query.category && req.query.category.toLowerCase() !== 'all') {
      query.category = { $regex: new RegExp(`^${escapeRx(req.query.category)}$`, 'i') };
    }
    const count = await packagesCollection.countDocuments(query);
    res.send({ count });
  } catch (err) {
    res.status(500).send({ message: 'Failed to count packages', error: err.message });
  }
});

// Create a new catering package (Secured: Manager or Admin)
app.post('/packages', verifyToken, verifyManager, async (req, res) => {
  try {
    const data = req.body;
    if (!data.title?.trim() || !data.category?.trim()) {
      return res.status(400).send({ message: 'Package title and category are required' });
    }

    const pricePerGuest = Number(data.pricePerGuest) || 0;
    const minGuests = Number(data.minGuests) || 1;
    const maxGuests = Number(data.maxGuests) || minGuests;

    const doc = {
      ...data,
      title: data.title.trim(),
      category: data.category.trim(),
      pricePerGuest,
      basePrice: Number(data.basePrice) || pricePerGuest * minGuests,
      minGuests,
      maxGuests,
      menuItems: Array.isArray(data.menuItems) ? data.menuItems : [],
      highlights: Array.isArray(data.highlights) ? data.highlights : [],
      managerName: data.managerName || req.user?.name || 'Catering Manager',
      managerEmail: (data.managerEmail || req.user?.email || '').toLowerCase().trim(),
      rating: 0,
      reviewCount: 0,
      isAvailable: data.isAvailable !== undefined ? Boolean(data.isAvailable) : true,
      createdAt: data.createdAt ? new Date(data.createdAt) : new Date(),
    };

    const result = await packagesCollection.insertOne(doc);
    res.status(201).send(result);
  } catch (err) {
    res.status(500).send({ message: 'Failed to create package', error: err.message });
  }
});

// Get all catering packages (Public with server-side search, filter & sort)
app.get('/packages', async (req, res) => {
  try {
    const query = {};
    if (req.query.managerEmail) {
      query.managerEmail = { $regex: new RegExp(`^${escapeRx(req.query.managerEmail)}$`, 'i') };
    }
    if (req.query.category && req.query.category.toLowerCase() !== 'all') {
      query.category = { $regex: `^${escapeRx(req.query.category)}$`, $options: 'i' };
    }
    if (req.query.isAvailable !== undefined) {
      query.isAvailable = req.query.isAvailable === 'true';
    }
    if (req.query.q) {
      const safeQ = escapeRx(req.query.q.trim());
      if (safeQ) {
        query.$or = [
          { title: { $regex: safeQ, $options: 'i' } },
          { category: { $regex: safeQ, $options: 'i' } },
          { shortDescription: { $regex: safeQ, $options: 'i' } },
          { managerName: { $regex: safeQ, $options: 'i' } },
          { menuItems: { $elemMatch: { $regex: safeQ, $options: 'i' } } },
        ];
      }
    }

    let cursor = packagesCollection.find(query);

    if (req.query.sort === 'price-asc' || req.query.sort === 'price_asc') {
      cursor = cursor.sort({ pricePerGuest: 1 });
    } else if (req.query.sort === 'price-desc' || req.query.sort === 'price_desc') {
      cursor = cursor.sort({ pricePerGuest: -1 });
    } else if (req.query.sort === 'newest' || req.query.sort === '-1') {
      cursor = cursor.sort({ _id: -1 });
    } else if (req.query.sort === 'rating') {
      cursor = cursor.sort({ rating: -1, reviewCount: -1 });
    }

    const skip = req.query.skip ? parseInt(req.query.skip, 10) : 0;
    if (skip > 0) {
      cursor = cursor.skip(skip);
    }
    if (req.query.limit) {
      cursor = cursor.limit(parseInt(req.query.limit, 10));
    }

    const result = await cursor.toArray();
    res.send(result);
  } catch (err) {
    res.status(500).send({ message: 'Failed to fetch packages', error: err.message });
  }
});

// Get single package by ID (Public)
app.get('/packages/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const objId = getObjectId(id);
    const query = objId ? { $or: [{ _id: objId }, { id }] } : { _id: id };
    const result = await packagesCollection.findOne(query);

    if (!result) {
      return res.status(404).send({ message: 'Catering package not found' });
    }

    res.send(result);
  } catch (err) {
    res.status(500).send({ message: 'Failed to fetch package', error: err.message });
  }
});

// Update a catering package (Secured: Manager owner or Admin)
app.patch('/packages/:id', verifyToken, verifyManager, async (req, res) => {
  try {
    const { id } = req.params;
    const data = { ...req.body };
    delete data._id;

    const objId = getObjectId(id);
    const query = objId ? { $or: [{ _id: objId }, { id }] } : { _id: id };
    const existing = await packagesCollection.findOne(query);

    if (!existing) {
      return res.status(404).send({ message: 'Catering package not found' });
    }

    const reqEmail = (req.user?.email || '').toLowerCase().trim();
    if (
      req.userRole !== 'admin' &&
      existing.managerEmail &&
      reqEmail &&
      existing.managerEmail.toLowerCase() !== reqEmail
    ) {
      return res.status(403).send({ message: 'Forbidden: You can only update your own packages' });
    }

    if (data.pricePerGuest !== undefined) data.pricePerGuest = Number(data.pricePerGuest);
    if (data.basePrice !== undefined) data.basePrice = Number(data.basePrice);
    if (data.minGuests !== undefined) data.minGuests = Number(data.minGuests);
    if (data.maxGuests !== undefined) data.maxGuests = Number(data.maxGuests);
    data.updatedAt = new Date();

    const result = await packagesCollection.updateOne(query, { $set: data });
    res.send(result);
  } catch (err) {
    res.status(500).send({ message: 'Failed to update package', error: err.message });
  }
});

// Delete a catering package (Secured: Manager owner or Admin)
app.delete('/packages/:id', verifyToken, verifyManager, async (req, res) => {
  try {
    const { id } = req.params;
    const objId = getObjectId(id);
    const query = objId ? { $or: [{ _id: objId }, { id }] } : { _id: id };
    const existing = await packagesCollection.findOne(query);

    if (!existing) {
      return res.status(404).send({ message: 'Catering package not found' });
    }

    const reqEmail = (req.user?.email || '').toLowerCase().trim();
    if (
      req.userRole !== 'admin' &&
      existing.managerEmail &&
      reqEmail &&
      existing.managerEmail.toLowerCase() !== reqEmail
    ) {
      return res.status(403).send({ message: 'Forbidden: You can only delete your own packages' });
    }

    const result = await packagesCollection.deleteOne(query);
    res.send(result);
  } catch (err) {
    res.status(500).send({ message: 'Failed to delete package', error: err.message });
  }
});

// ==========================================
// 6. BOOKINGS API ROUTES
// Fields match CaterPro client types (Booking, BookingStatus, PaymentStatus)
// ==========================================

// Create a new booking request (Secured: Authenticated customer)
app.post('/bookings', verifyToken, async (req, res) => {
  try {
    const data = req.body;
    const customerEmail = (data.customerEmail || req.user?.email || '').toLowerCase().trim();

    if (!data.packageId || !data.eventDate || !data.eventLocation?.trim()) {
      return res.status(400).send({
        message: 'packageId, eventDate, and eventLocation are required',
      });
    }

    const guestCount = Number(data.guestCount) || 0;
    if (guestCount <= 0) {
      return res.status(400).send({ message: 'Guest count must be greater than zero' });
    }

    // Look up package to compute authoritative totalAmount when available
    const pkgObjId = getObjectId(data.packageId);
    const pkgQuery = pkgObjId ? { $or: [{ _id: pkgObjId }, { id: data.packageId }] } : { _id: data.packageId };
    const pkgDoc = await packagesCollection.findOne(pkgQuery);

    if (pkgDoc && (guestCount < pkgDoc.minGuests || guestCount > pkgDoc.maxGuests)) {
      return res.status(400).send({
        message: `Guest count must be between ${pkgDoc.minGuests} and ${pkgDoc.maxGuests}.`,
      });
    }

    const totalAmount = pkgDoc
      ? guestCount * Number(pkgDoc.pricePerGuest)
      : Number(data.totalAmount) || 0;

    const doc = {
      packageId: String(data.packageId),
      packageTitle: pkgDoc?.title || data.packageTitle || 'Catering Package',
      category: pkgDoc?.category || data.category || '',
      customerName: data.customerName || req.user?.name || 'Customer',
      customerEmail,
      customerPhone: data.customerPhone || '',
      managerName: pkgDoc?.managerName || data.managerName || 'Catering Manager',
      managerEmail: (pkgDoc?.managerEmail || data.managerEmail || '').toLowerCase().trim(),
      eventDate: data.eventDate,
      eventLocation: data.eventLocation.trim(),
      guestCount,
      specialRequirements: data.specialRequirements?.trim() || '',
      totalAmount,
      status: 'pending',
      paymentStatus: 'unpaid',
      reviewSubmitted: false,
      createdAt: new Date(),
    };

    const result = await bookingsCollection.insertOne(doc);
    res.status(201).send(result);
  } catch (err) {
    res.status(500).send({ message: 'Failed to create booking', error: err.message });
  }
});

// Count bookings (Secured)
app.get('/bookings/count', verifyToken, async (req, res) => {
  try {
    const query = {};
    if (req.query.customerEmail) {
      query.customerEmail = { $regex: new RegExp(`^${escapeRx(req.query.customerEmail)}$`, 'i') };
    }
    if (req.query.managerEmail) {
      query.managerEmail = { $regex: new RegExp(`^${escapeRx(req.query.managerEmail)}$`, 'i') };
    }
    if (req.query.status) {
      query.status = req.query.status;
    }
    const count = await bookingsCollection.countDocuments(query);
    res.send({ count });
  } catch (err) {
    res.status(500).send({ message: 'Failed to count bookings', error: err.message });
  }
});

// Get bookings (Secured: Scoped by role)
app.get('/bookings', verifyToken, async (req, res) => {
  try {
    const role = await resolveUserRole(req);
    const reqEmail = (req.user?.email || '').toLowerCase().trim();
    const query = {};

    if (role === 'admin') {
      if (req.query.customerEmail) {
        query.customerEmail = { $regex: new RegExp(`^${escapeRx(req.query.customerEmail)}$`, 'i') };
      }
      if (req.query.managerEmail) {
        query.managerEmail = { $regex: new RegExp(`^${escapeRx(req.query.managerEmail)}$`, 'i') };
      }
    } else if (role === 'manager') {
      query.managerEmail = { $regex: new RegExp(`^${escapeRx(reqEmail)}$`, 'i') };
    } else {
      query.customerEmail = { $regex: new RegExp(`^${escapeRx(reqEmail)}$`, 'i') };
    }

    if (req.query.status) {
      query.status = req.query.status;
    }
    if (req.query.paymentStatus) {
      query.paymentStatus = req.query.paymentStatus;
    }

    const result = await bookingsCollection.find(query).sort({ createdAt: -1 }).toArray();
    res.send(result);
  } catch (err) {
    res.status(500).send({ message: 'Failed to fetch bookings', error: err.message });
  }
});

// Get single booking by ID (Secured: Owner, assigned manager, or admin)
app.get('/bookings/:id', verifyToken, async (req, res) => {
  try {
    const { id } = req.params;
    const objId = getObjectId(id);
    const query = objId ? { $or: [{ _id: objId }, { id }] } : { _id: id };
    const booking = await bookingsCollection.findOne(query);

    if (!booking) {
      return res.status(404).send({ message: 'Booking not found' });
    }

    const role = await resolveUserRole(req);
    const reqEmail = (req.user?.email || '').toLowerCase().trim();
    const isCustomerOwner = booking.customerEmail?.toLowerCase() === reqEmail;
    const isManagerOwner = booking.managerEmail?.toLowerCase() === reqEmail;

    if (role !== 'admin' && !isCustomerOwner && !isManagerOwner) {
      return res.status(403).send({ message: 'Forbidden: You do not have access to this booking' });
    }

    res.send(booking);
  } catch (err) {
    res.status(500).send({ message: 'Failed to fetch booking', error: err.message });
  }
});

// Update booking status (Secured: Manager owner or Admin)
const VALID_BOOKING_STATUSES = ['pending', 'confirmed', 'in_progress', 'completed', 'rejected'];

app.patch('/bookings/:id', verifyToken, verifyManager, async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!VALID_BOOKING_STATUSES.includes(status)) {
      return res.status(400).send({
        message: `Invalid booking status. Must be one of: ${VALID_BOOKING_STATUSES.join(', ')}`,
      });
    }

    const objId = getObjectId(id);
    const query = objId ? { $or: [{ _id: objId }, { id }] } : { _id: id };
    const existing = await bookingsCollection.findOne(query);

    if (!existing) {
      return res.status(404).send({ message: 'Booking not found' });
    }

    const reqEmail = (req.user?.email || '').toLowerCase().trim();
    if (
      req.userRole !== 'admin' &&
      existing.managerEmail &&
      reqEmail &&
      existing.managerEmail.toLowerCase() !== reqEmail
    ) {
      return res.status(403).send({ message: 'Forbidden: You can only manage bookings assigned to you' });
    }

    const result = await bookingsCollection.updateOne(query, {
      $set: { status, updatedAt: new Date() },
    });
    res.send(result);
  } catch (err) {
    res.status(500).send({ message: 'Failed to update booking', error: err.message });
  }
});

// Delete / Cancel pending booking (Secured: Customer owner)
app.delete('/bookings/:id', verifyToken, verifyCustomer, async (req, res) => {
  try {
    const { id } = req.params;
    const objId = getObjectId(id);
    const query = objId ? { $or: [{ _id: objId }, { id }] } : { _id: id };
    const existing = await bookingsCollection.findOne(query);

    if (!existing) {
      return res.status(404).send({ message: 'Booking not found' });
    }
    if (
      req.user?.email &&
      existing.customerEmail &&
      existing.customerEmail.toLowerCase() !== req.user.email.toLowerCase()
    ) {
      return res.status(403).send({ message: 'Forbidden: You can only cancel your own booking' });
    }
    if (String(existing.status || 'pending').toLowerCase() !== 'pending') {
      return res.status(400).send({ message: 'Only pending bookings can be cancelled' });
    }

    const result = await bookingsCollection.deleteOne(query);
    res.send(result);
  } catch (err) {
    res.status(500).send({ message: 'Failed to delete booking', error: err.message });
  }
});

// ==========================================
// 7. PAYMENTS API ROUTES (STRIPE CHECKOUT VERIFICATION)
// Payment unlocks only after a booking is marked `completed`
// ==========================================

// Create Stripe Checkout Session for a completed, unpaid booking (Secured: Customer owner)
app.post('/payments/create-checkout-session', verifyToken, verifyCustomer, async (req, res) => {
  try {
    const { bookingId } = req.body;
    if (!bookingId) {
      return res.status(400).send({ message: 'bookingId is required' });
    }
    if (!stripe) {
      return res.status(500).send({ message: 'Stripe is not configured on server' });
    }

    const objId = getObjectId(bookingId);
    const bookingQuery = objId ? { $or: [{ _id: objId }, { id: bookingId }] } : { _id: bookingId };
    const booking = await bookingsCollection.findOne(bookingQuery);

    if (!booking) {
      return res.status(404).send({ message: 'Booking not found' });
    }

    const currentEmail = (req.user?.email || '').toLowerCase().trim();
    if (booking.customerEmail?.toLowerCase() !== currentEmail) {
      return res.status(403).send({ message: 'Forbidden: You can only pay for your own booking' });
    }
    if (booking.status !== 'completed') {
      return res.status(400).send({ message: 'Payment is only available after the booking is marked Completed' });
    }
    if (booking.paymentStatus === 'paid') {
      return res.status(409).send({ message: 'This booking has already been paid' });
    }

    const unitAmount = Math.round(Number(booking.totalAmount) * 100);
    if (!unitAmount || unitAmount <= 0) {
      return res.status(400).send({ message: 'Invalid booking total amount' });
    }

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      customer_email: currentEmail,
      line_items: [
        {
          price_data: {
            currency: 'usd',
            unit_amount: unitAmount,
            product_data: {
              name: booking.packageTitle || 'Catering Booking',
              description: `${booking.guestCount} guests · ${booking.eventDate}`,
            },
          },
          quantity: 1,
        },
      ],
      metadata: {
        bookingId: String(booking._id),
        userEmail: currentEmail,
        userId: String(req.user?.sub || req.user?.id || ''),
      },
      success_url: `${CLIENT_URL}/dashboard/bookings/${booking._id}?payment=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${CLIENT_URL}/dashboard/bookings/${booking._id}?payment=cancelled`,
    });

    res.send({ url: session.url, sessionId: session.id });
  } catch (err) {
    res.status(500).send({ message: 'Failed to create checkout session', error: err.message });
  }
});

// Verify Stripe Checkout Session & Mark Booking Paid
app.post('/payments/verify', verifyToken, async (req, res) => {
  try {
    const { sessionId, bookingId } = req.body;
    if (!sessionId) {
      return res.status(400).send({ message: 'sessionId is required' });
    }

    if (!stripe) {
      return res.status(500).send({ message: 'Stripe is not configured on server' });
    }

    const session = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ['payment_intent'],
    });

    if (!session || session.payment_status !== 'paid') {
      return res.status(400).send({
        message: 'Payment has not been completed on Stripe',
        paymentStatus: session?.payment_status,
      });
    }

    const currentEmail = (req.user?.email || '').toLowerCase().trim();
    const sessionEmail = (
      session.customer_email ||
      session.metadata?.userEmail ||
      session.customer_details?.email ||
      ''
    ).toLowerCase().trim();

    // Anti-spoofing: Check if session belongs to currently logged in user
    if (currentEmail && sessionEmail && currentEmail !== sessionEmail) {
      return res.status(403).send({
        message: 'Forbidden: Checkout session does not match logged-in user account',
      });
    }

    // Anti-replay: Check if session ID has already been recorded
    const existing = await paymentsCollection.findOne({ sessionId });
    if (existing) {
      if (existing.userEmail && currentEmail && existing.userEmail.toLowerCase() !== currentEmail) {
        return res.status(409).send({
          message: 'Conflict: This checkout session was already used by another user account.',
        });
      }
      return res.send({
        success: true,
        message: 'Payment already processed and verified.',
        payment: existing,
        paymentStatus: 'paid',
      });
    }

    const targetBookingId = bookingId || session.metadata?.bookingId || '';
    if (targetBookingId) {
      const objId = getObjectId(targetBookingId);
      const bookingQuery = objId
        ? { $or: [{ _id: objId }, { id: targetBookingId }] }
        : { _id: targetBookingId };
      const booking = await bookingsCollection.findOne(bookingQuery);

      if (!booking) {
        return res.status(404).send({ message: 'Booking not found' });
      }
      if (currentEmail && booking.customerEmail?.toLowerCase() !== currentEmail) {
        return res.status(403).send({ message: 'Forbidden: Booking does not belong to logged-in user' });
      }
      if (booking.status !== 'completed') {
        return res.status(400).send({ message: 'Booking must be marked Completed before payment verification' });
      }
    }

    const paymentIntentId =
      typeof session.payment_intent === 'string'
        ? session.payment_intent
        : session.payment_intent?.id || session.id;

    const amount = (session.amount_total || 0) / 100;
    const effectiveEmail = sessionEmail || currentEmail;

    const paymentRecord = {
      sessionId: session.id,
      paymentIntentId,
      bookingId: String(targetBookingId),
      userId: session.metadata?.userId || req.user?.id || req.user?.sub || '',
      userEmail: effectiveEmail,
      customerEmail: session.customer_details?.email || session.customer_email || effectiveEmail,
      amount,
      currency: session.currency || 'usd',
      status: 'paid',
      createdAt: new Date(),
    };

    await paymentsCollection.insertOne(paymentRecord);

    // Update booking paymentStatus to 'paid'
    if (targetBookingId) {
      const objId = getObjectId(targetBookingId);
      const bookingQuery = objId
        ? { $or: [{ _id: objId }, { id: targetBookingId }] }
        : { _id: targetBookingId };
      await bookingsCollection.updateOne(bookingQuery, {
        $set: { paymentStatus: 'paid', paidAt: new Date(), updatedAt: new Date() },
      });
    }

    res.send({
      success: true,
      message: 'Payment verified successfully!',
      payment: paymentRecord,
      paymentStatus: 'paid',
    });
  } catch (err) {
    res.status(500).send({ message: 'Payment verification failed', error: err.message });
  }
});

// Get user payment transactions (Secured)
app.get('/payments', verifyToken, async (req, res) => {
  try {
    const role = await resolveUserRole(req);
    const query = {};

    if (role !== 'admin') {
      query.userEmail = { $regex: new RegExp(`^${escapeRx(req.user?.email || '')}$`, 'i') };
    } else if (req.query.email) {
      query.userEmail = { $regex: new RegExp(`^${escapeRx(req.query.email)}$`, 'i') };
    }

    const payments = await paymentsCollection.find(query).sort({ createdAt: -1 }).toArray();
    res.send(payments);
  } catch (err) {
    res.status(500).send({ message: 'Failed to fetch payments', error: err.message });
  }
});

// ==========================================
// 8. REVIEWS & ADMIN ENDPOINTS
// Fields match CaterPro client types (Review)
// ==========================================

// Get reviews for a package (Public)
app.get('/reviews', async (req, res) => {
  try {
    const { packageId } = req.query;
    if (!packageId) {
      return res.status(400).send({ message: 'packageId is required' });
    }
    const reviews = await reviewsCollection
      .find({ packageId: String(packageId) })
      .sort({ createdAt: -1 })
      .toArray();
    const totalReviews = reviews.length;
    const averageRating =
      totalReviews > 0
        ? Number((reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / totalReviews).toFixed(1))
        : 0;
    res.send({ reviews, totalReviews, averageRating });
  } catch (err) {
    res.status(500).send({ message: 'Failed to fetch reviews', error: err.message });
  }
});

// Submit a review (Secured: Customer with a completed & paid booking)
app.post('/reviews', verifyToken, verifyCustomer, async (req, res) => {
  try {
    const { packageId, bookingId, rating, comment } = req.body;
    const customerEmail = (req.user?.email || '').toLowerCase().trim();
    const numRating = Number(rating);

    if (!packageId || !comment?.trim() || numRating < 1 || numRating > 5) {
      return res.status(400).send({
        message: 'Valid packageId, rating (1-5), and comment are required',
      });
    }

    const bookingFilter = {
      packageId: String(packageId),
      customerEmail: { $regex: new RegExp(`^${escapeRx(customerEmail)}$`, 'i') },
      paymentStatus: 'paid',
    };
    if (bookingId) {
      const objId = getObjectId(bookingId);
      bookingFilter.$or = objId ? [{ _id: objId }, { id: bookingId }] : [{ _id: bookingId }];
    }

    const paidBooking = await bookingsCollection.findOne(bookingFilter);
    if (!paidBooking) {
      return res.status(403).send({
        message: 'Only customers with a paid booking can review this package',
      });
    }

    await reviewsCollection.updateOne(
      { packageId: String(packageId), customerEmail },
      {
        $set: {
          packageId: String(packageId),
          bookingId: String(bookingId || paidBooking._id),
          customerName: req.user?.name || paidBooking.customerName || 'Customer',
          customerEmail,
          rating: numRating,
          comment: comment.trim(),
          updatedAt: new Date(),
        },
        $setOnInsert: { createdAt: new Date() },
      },
      { upsert: true }
    );

    // Mark booking as reviewed
    await bookingsCollection.updateOne(
      { _id: paidBooking._id },
      { $set: { reviewSubmitted: true, updatedAt: new Date() } }
    );

    // Recompute package aggregate rating
    const pkgReviews = await reviewsCollection.find({ packageId: String(packageId) }).toArray();
    const reviewCount = pkgReviews.length;
    const avgRating =
      reviewCount > 0
        ? Number((pkgReviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / reviewCount).toFixed(1))
        : 0;
    const pkgObjId = getObjectId(packageId);
    const pkgQuery = pkgObjId ? { $or: [{ _id: pkgObjId }, { id: packageId }] } : { _id: packageId };
    await packagesCollection.updateOne(pkgQuery, {
      $set: { rating: avgRating, reviewCount },
    });

    res.send({ success: true, message: 'Review submitted successfully' });
  } catch (err) {
    res.status(500).send({ message: 'Failed to submit review', error: err.message });
  }
});

// Admin Users Management (Secured: Admin only)
app.get('/admin/users', verifyToken, verifyAdmin, async (req, res) => {
  try {
    const users = await usersCollection.find().sort({ createdAt: -1 }).toArray();
    res.send({ users });
  } catch (err) {
    res.status(500).send({ message: 'Failed to fetch users', error: err.message });
  }
});

app.patch('/admin/users', verifyToken, verifyAdmin, async (req, res) => {
  try {
    const { email, role } = req.body;
    if (!email || !['customer', 'manager', 'admin'].includes(role)) {
      return res.status(400).send({ message: 'Valid email and role (customer | manager | admin) are required' });
    }
    const result = await usersCollection.updateOne(
      { email: { $regex: new RegExp(`^${escapeRx(email)}$`, 'i') } },
      { $set: { role, updatedAt: new Date() } }
    );
    res.send({ success: true, result });
  } catch (err) {
    res.status(500).send({ message: 'Failed to update user role', error: err.message });
  }
});

// ==========================================
// 9. ROOT / HEALTH CHECK & ERROR HANDLING
// ==========================================
app.get('/', (req, res) => {
  res.send({ status: 'ok', message: 'CaterPro server is running fine!' });
});

app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ message: 'Invalid JSON payload' });
  }
  if (err?.message?.includes('CORS blocked')) {
    return res.status(403).json({ error: err.message });
  }
  console.error(err.stack || err);
  res.status(500).json({ error: 'Internal Server Error' });
});

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
  });
}

export default app;
