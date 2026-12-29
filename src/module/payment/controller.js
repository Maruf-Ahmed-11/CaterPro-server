import Stripe from "stripe";
import { escapeRx } from "../../config/db.js";
import { resolveUserRole } from "../../middleware/resolveUserRole.js";
import {
  getBookingByIdFromDB,
  updateBookingInDB,
} from "../booking/model.js";
import {
  createPaymentInDB,
  findPaymentBySessionIdFromDB,
  getPaymentsFromDB,
} from "./model.js";

function getStripe() {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  return new Stripe(process.env.STRIPE_SECRET_KEY);
}

function getClientURL() {
  return (
    process.env.CLIENT_URL || "https://cater-r3k7isnd8-mugiwara14.vercel.app"
  ).replace(/\/$/, "");
}

export async function createCheckoutSession(req, res) {
  try {
    const { bookingId } = req.body;
    if (!bookingId) {
      return res.status(400).send({ message: "bookingId is required" });
    }

    const stripe = getStripe();
    if (!stripe) {
      return res
        .status(500)
        .send({ message: "Stripe is not configured on server" });
    }

    const booking = await getBookingByIdFromDB(bookingId);
    if (!booking) {
      return res.status(404).send({ message: "Booking not found" });
    }

    const currentEmail = (req.user?.email || "").toLowerCase().trim();
    if (booking.customerEmail?.toLowerCase() !== currentEmail) {
      return res
        .status(403)
        .send({ message: "Forbidden: You can only pay for your own booking" });
    }
    if (booking.status !== "completed") {
      return res.status(400).send({
        message:
          "Payment is only available after the booking is marked Completed",
      });
    }
    if (booking.paymentStatus === "paid") {
      return res
        .status(409)
        .send({ message: "This booking has already been paid" });
    }

    const unitAmount = Math.round(Number(booking.totalAmount) * 100);
    if (!unitAmount || unitAmount <= 0) {
      return res
        .status(400)
        .send({ message: "Invalid booking total amount" });
    }

    const clientURL = getClientURL();
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: currentEmail,
      line_items: [
        {
          price_data: {
            currency: "usd",
            unit_amount: unitAmount,
            product_data: {
              name: booking.packageTitle || "Catering Booking",
              description: `${booking.guestCount} guests · ${booking.eventDate}`,
            },
          },
          quantity: 1,
        },
      ],
      metadata: {
        bookingId: String(booking._id),
        userEmail: currentEmail,
        userId: String(req.user?.sub || req.user?.id || ""),
      },
      success_url: `${clientURL}/dashboard/bookings/${booking._id}?payment=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${clientURL}/dashboard/bookings/${booking._id}?payment=cancelled`,
    });

    res.send({ url: session.url, sessionId: session.id });
  } catch (err) {
    res.status(500).send({
      message: "Failed to create checkout session",
      error: err.message,
    });
  }
}

export async function verifyPayment(req, res) {
  try {
    const { sessionId, bookingId } = req.body;
    if (!sessionId) {
      return res.status(400).send({ message: "sessionId is required" });
    }

    const stripe = getStripe();
    if (!stripe) {
      return res
        .status(500)
        .send({ message: "Stripe is not configured on server" });
    }

    const session = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ["payment_intent"],
    });

    if (!session || session.payment_status !== "paid") {
      return res.status(400).send({
        message: "Payment has not been completed on Stripe",
        paymentStatus: session?.payment_status,
      });
    }

    const currentEmail = (req.user?.email || "").toLowerCase().trim();
    const sessionEmail = (
      session.customer_email ||
      session.metadata?.userEmail ||
      session.customer_details?.email ||
      ""
    )
      .toLowerCase()
      .trim();

    if (currentEmail && sessionEmail && currentEmail !== sessionEmail) {
      return res.status(403).send({
        message:
          "Forbidden: Checkout session does not match logged-in user account",
      });
    }

    const existing = await findPaymentBySessionIdFromDB(sessionId);
    if (existing) {
      if (
        existing.userEmail &&
        currentEmail &&
        existing.userEmail.toLowerCase() !== currentEmail
      ) {
        return res.status(409).send({
          message:
            "Conflict: This checkout session was already used by another user account.",
        });
      }
      return res.send({
        success: true,
        message: "Payment already processed and verified.",
        payment: existing,
        paymentStatus: "paid",
      });
    }

    const targetBookingId = bookingId || session.metadata?.bookingId || "";
    if (targetBookingId) {
      const booking = await getBookingByIdFromDB(targetBookingId);
      if (!booking) {
        return res.status(404).send({ message: "Booking not found" });
      }
      if (
        currentEmail &&
        booking.customerEmail?.toLowerCase() !== currentEmail
      ) {
        return res.status(403).send({
          message: "Forbidden: Booking does not belong to logged-in user",
        });
      }
      if (booking.status !== "completed") {
        return res.status(400).send({
          message:
            "Booking must be marked Completed before payment verification",
        });
      }
    }

    const paymentIntentId =
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : session.payment_intent?.id || session.id;

    const amount = (session.amount_total || 0) / 100;
    const effectiveEmail = sessionEmail || currentEmail;

    const paymentRecord = {
      sessionId: session.id,
      paymentIntentId,
      bookingId: String(targetBookingId),
      userId: session.metadata?.userId || req.user?.id || req.user?.sub || "",
      userEmail: effectiveEmail,
      customerEmail:
        session.customer_details?.email ||
        session.customer_email ||
        effectiveEmail,
      amount,
      currency: session.currency || "usd",
      status: "paid",
      createdAt: new Date(),
    };

    await createPaymentInDB(paymentRecord);

    if (targetBookingId) {
      await updateBookingInDB(targetBookingId, {
        paymentStatus: "paid",
        paidAt: new Date(),
        updatedAt: new Date(),
      });
    }

    res.send({
      success: true,
      message: "Payment verified successfully!",
      payment: paymentRecord,
      paymentStatus: "paid",
    });
  } catch (err) {
    res
      .status(500)
      .send({ message: "Payment verification failed", error: err.message });
  }
}

export async function getPayments(req, res) {
  try {
    const role = await resolveUserRole(req);
    const query = {};

    if (role !== "admin") {
      query.userEmail = {
        $regex: new RegExp(`^${escapeRx(req.user?.email || "")}$`, "i"),
      };
    } else if (req.query.email) {
      query.userEmail = {
        $regex: new RegExp(`^${escapeRx(req.query.email)}$`, "i"),
      };
    }

    const payments = await getPaymentsFromDB(query);
    res.send(payments);
  } catch (err) {
    res
      .status(500)
      .send({ message: "Failed to fetch payments", error: err.message });
  }
}
