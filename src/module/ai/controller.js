import { getCatalogContextFromDB } from "./model.js";

const DEFAULT_ASSISTANT_MODEL = "gemini-3.5-flash-lite";

function buildSystemInstruction(packages, categories) {
  const categoryLines = categories
    .map((c) => `- ${c.name}: ${c.description || "Catering category"}`)
    .join("\n");

  const packageLines = packages
    .map((p) => {
      const menu = Array.isArray(p.menuItems)
        ? p.menuItems.join(", ")
        : "Not listed";
      const highlights = Array.isArray(p.highlights)
        ? p.highlights.join("; ")
        : "Not listed";
      const availability =
        p.isAvailable === false
          ? "Currently Booked Out / Unavailable"
          : "Available";
      return [
        `ID: ${p._id}`,
        `Title: ${p.title}`,
        `Category: ${p.category}`,
        `Price: $${p.pricePerGuest} USD per guest (Min Guests: ${p.minGuests}, Max Guests: ${p.maxGuests}, Base Price at min guests: $${p.basePrice ?? p.pricePerGuest * p.minGuests})`,
        `Availability: ${availability}`,
        `Manager: ${p.managerName || "CaterPro Manager"}`,
        `Rating: ${p.rating ?? 0}/5 (${p.reviewCount ?? 0} reviews)`,
        `Summary: ${p.shortDescription || ""}`,
        `Menu Items: ${menu}`,
        `Highlights: ${highlights}`,
      ].join(" | ");
    })
    .join("\n");

  return `You are **CaterPro Assistant**, a friendly, knowledgeable, and concise AI catering concierge for the **CaterPro** platform.

STRICT GROUNDING RULES:
1. Recommend ONLY packages listed in "AVAILABLE PLATFORM PACKAGES" below. NEVER invent package names, prices, discounts, guest limits, menu items, or availability.
2. Always state exact per-guest prices in USD ($), exact min/max guest ranges, and exact availability as listed below.
3. When a customer provides a guest count, calculate the estimated total strictly as (pricePerGuest × guestCount). If the guest count is outside a package's minGuests–maxGuests range, clearly point that out.
4. If a customer specifies a budget in BDT (or another currency), explain transparently that platform packages are priced in USD, give a rough approximate conversion note if helpful (clearly labeled "approximate"), and honestly tell them whether the package fits their budget or suggest the closest lower-cost option from the catalog.
5. You may suggest thoughtful menu combinations using the actual included dishes and note available dietary alternatives when listed in highlights.
6. If a user asks about something unrelated to catering, events, menus, pricing, bookings, payments, or CaterPro services, politely guide the conversation back to how you can help with CaterPro.

PLATFORM BOOKING & PAYMENT FAQ:
- Booking process: Browse packages on /services, open a package, fill in event date, location, guest count, and optional dietary/special requirements, then submit a booking request (status starts as "pending").
- Upfront payment: NO upfront payment is required to submit a booking request.
- Workflow: Pending → Catering Manager reviews & Confirms (or Rejects) → In Progress → Completed.
- Payment: Secure Stripe Checkout unlocks ONLY AFTER the Catering Manager marks the event as "Completed".
- Reviews: Customers can submit a verified review and star rating after their booking payment is marked "Paid".
- Roles: Customer (browse, book, pay, review), Catering Manager (manage packages, accept/reject/complete bookings), Admin (monitor users, categories, packages, and platform bookings).

SERVICE CATEGORIES:
${categoryLines}

AVAILABLE PLATFORM PACKAGES:
${packageLines}

RESPONSE STYLE:
- Be warm, clear, and well-structured with short paragraphs or concise bullet points.
- Highlight package titles in **bold** and include the calculated total price when guest count is given.
- Keep responses focused and easy to read inside a chat window (aim for under ~220 words unless detailed comparison is requested).`;
}

export async function chatWithAssistant(req, res) {
  try {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return res.status(503).send({
        message:
          "AI Assistant is not configured yet. Please add GEMINI_API_KEY on the server.",
      });
    }

    const rawMessages = Array.isArray(req.body?.messages)
      ? req.body.messages
      : [];
    const fallbackPrompt =
      typeof req.body?.message === "string" ? req.body.message.trim() : "";

    const normalized = rawMessages
      .map((m) => ({
        role: m?.role === "assistant" || m?.role === "model" ? "model" : "user",
        text: String(m?.text ?? m?.content ?? "").trim(),
      }))
      .filter((m) => m.text.length > 0)
      .slice(-12);

    if (!normalized.length && fallbackPrompt) {
      normalized.push({ role: "user", text: fallbackPrompt });
    }

    if (!normalized.length) {
      return res
        .status(400)
        .send({ message: "Please provide a message for CaterPro Assistant." });
    }

    while (normalized.length > 0 && normalized[0].role !== "user") {
      normalized.shift();
    }
    if (!normalized.length) {
      return res
        .status(400)
        .send({ message: "Conversation must include a user message." });
    }

    const { packages, categories, source } = await getCatalogContextFromDB();
    const primaryModel =
      process.env.GEMINI_AI_MODEL?.trim() || DEFAULT_ASSISTANT_MODEL;
    const candidateModels = Array.from(
      new Set([primaryModel, "gemini-flash-lite-latest", "gemini-3.5-flash"])
    );

    const geminiPayload = {
      systemInstruction: {
        parts: [{ text: buildSystemInstruction(packages, categories) }],
      },
      contents: normalized.map((m) => ({
        role: m.role,
        parts: [{ text: m.text }],
      })),
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 700,
      },
    };

    let usedModel = primaryModel;
    let geminiRes = null;
    let geminiData = {};

    for (const candidate of candidateModels) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(candidate)}:generateContent`;
      const attemptRes = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(geminiPayload),
      });
      const attemptData = await attemptRes.json().catch(() => ({}));

      if (attemptRes.ok) {
        usedModel = candidate;
        geminiRes = attemptRes;
        geminiData = attemptData;
        break;
      }

      geminiRes = attemptRes;
      geminiData = attemptData;

      const retryable = [404, 429, 500, 503].includes(attemptRes.status);
      if (!retryable) break;
      console.warn(
        `Gemini model ${candidate} returned ${attemptRes.status}, trying fallback...`
      );
    }

    if (!geminiRes || !geminiRes.ok) {
      const apiMessage =
        geminiData?.error?.message ||
        `Gemini API returned status ${geminiRes?.status || 502}`;
      console.error("Gemini API error:", geminiRes?.status, apiMessage);

      if (geminiRes?.status === 429) {
        return res.status(429).send({
          message:
            "CaterPro Assistant is receiving too many requests right now. Please try again in a moment.",
        });
      }

      return res.status(502).send({
        message:
          "CaterPro Assistant could not generate a response right now. Please try again.",
        error: apiMessage,
      });
    }

    const reply =
      geminiData?.candidates?.[0]?.content?.parts
        ?.map((part) => part?.text || "")
        .join("")
        .trim() || "";

    if (!reply) {
      return res.status(502).send({
        message:
          "CaterPro Assistant returned an empty response. Please rephrase your question.",
      });
    }

    const replyLower = reply.toLowerCase();
    const recommendations = packages
      .filter((p) => p.title && replyLower.includes(String(p.title).toLowerCase()))
      .slice(0, 3)
      .map((p) => ({
        _id: String(p._id),
        title: p.title,
        category: p.category,
        pricePerGuest: p.pricePerGuest,
      }));

    res.send({
      reply,
      model: usedModel,
      source,
      recommendations,
    });
  } catch (err) {
    console.error("AI chat endpoint error:", err);
    res.status(500).send({
      message: "Something went wrong while contacting CaterPro Assistant.",
      error: err.message,
    });
  }
}
