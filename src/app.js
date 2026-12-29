import express from "express";
import cors from "cors";
import { databaseMiddleware } from "./middleware/databaseMiddleware.js";
import authRoutes from "./module/auth/route.js";
import categoryRoutes from "./module/category/route.js";
import packageRoutes from "./module/package/route.js";
import bookingRoutes from "./module/booking/route.js";
import paymentRoutes from "./module/payment/route.js";
import reviewRoutes from "./module/review/route.js";
import adminRoutes from "./module/admin/route.js";
import aiRoutes from "./module/ai/route.js";

const app = express();
const PROD_CLIENT_URL = "https://cater-r3k7isnd8-mugiwara14.vercel.app";
const CLIENT_URL = (process.env.CLIENT_URL || PROD_CLIENT_URL).replace(
  /\/$/,
  ""
);

// ==========================================
// 1. CORS CONFIGURATION
// ==========================================
const allowedOrigins = new Set(
  [CLIENT_URL, PROD_CLIENT_URL, "http://localhost:3000"].filter(Boolean)
);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const cleanOrigin = origin.replace(/\/$/, "");
      if (
        allowedOrigins.has(cleanOrigin) ||
        /^https:\/\/cater[\w-]*\.vercel\.app$/i.test(cleanOrigin)
      ) {
        return callback(null, true);
      }
      return callback(new Error(`CORS blocked for origin: ${origin}`));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
  })
);

app.use(express.json());

// ==========================================
// 2. HEALTH CHECK (before DB middleware)
// ==========================================
app.get("/", (req, res) => {
  res.send({ status: "ok", message: "CaterPro server is running fine!" });
});

app.get("/health", (req, res) => {
  res.status(200).json({
    status: "ok",
    service: "caterpro-server",
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

// Ensure the database is ready before module routes run.
app.use(databaseMiddleware);

// ==========================================
// 3. MODULE ROUTES
// ==========================================
app.use("/", authRoutes);
app.use("/categories", categoryRoutes);
app.use("/packages", packageRoutes);
app.use("/bookings", bookingRoutes);
app.use("/payments", paymentRoutes);
app.use("/reviews", reviewRoutes);
app.use("/admin", adminRoutes);
app.use("/ai", aiRoutes);

// ==========================================
// 4. 404 NOT FOUND HANDLER
// ==========================================
app.use((req, res) => {
  res.status(404).json({
    error: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// ==========================================
// 5. GLOBAL ERROR HANDLER
// ==========================================
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    return res.status(400).json({ message: "Invalid JSON payload" });
  }
  if (err?.message?.includes("CORS blocked")) {
    return res.status(403).json({ error: err.message });
  }
  console.error(err.stack || err);
  res.status(500).json({ error: "Internal Server Error" });
});

export default app;
