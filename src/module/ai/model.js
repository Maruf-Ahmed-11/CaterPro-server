import { getDB } from "../../config/db.js";

const FALLBACK_CATEGORIES = [
  {
    name: "Wedding",
    description:
      "Multi-course banquets, live stations, and white-glove service.",
  },
  {
    name: "Corporate",
    description: "Executive luncheons, summits, and curated coffee breaks.",
  },
  {
    name: "Birthday",
    description: "Vibrant buffets, grazing tables, and artisanal desserts.",
  },
  {
    name: "Private Dinner",
    description: "Chef-led tasting menus for intimate family gatherings.",
  },
];

const FALLBACK_PACKAGES = [
  {
    _id: "pkg-midnight-banquet",
    title: "Royal Midnight Banquet",
    category: "Wedding",
    pricePerGuest: 28,
    basePrice: 4200,
    minGuests: 100,
    maxGuests: 600,
    shortDescription:
      "A grand five-course reception feast with live carving stations and signature mocktails.",
    menuItems: [
      "Smoked Saffron Chicken Skewers",
      "Crispy Lotus Root & Herb Tartlets",
      "Slow-Braised Beef Korma with Saffron Pilaf",
      "Grilled Sea Bass with Lemon-Capers Velouté",
      "Artisanal Pistachio Baklava & Rose Panna Cotta",
      "Hibiscus Sparkler & Mint-Cucumber Cooler",
    ],
    highlights: [
      "Dedicated event captain & 1:15 service staff",
      "Custom linen & ambient table styling",
      "Live grill & dessert bar setup included",
      "Dietary alternatives (halal, vegetarian, gluten-free)",
    ],
    managerName: "Nadia Rahman",
    rating: 4.9,
    reviewCount: 42,
    isAvailable: true,
  },
  {
    _id: "pkg-executive-summit",
    title: "Executive Summit Table",
    category: "Corporate",
    pricePerGuest: 19,
    basePrice: 1140,
    minGuests: 30,
    maxGuests: 300,
    shortDescription:
      "Streamlined buffet and artisanal beverage breaks built for conferences and boardrooms.",
    menuItems: [
      "Cardamom Croissants & Seasonal Fruit Cups",
      "Herb-Roasted Chicken Supreme",
      "Wild Mushroom & Truffle Penne",
      "Charred Broccoli & Quinoa Power Salad",
      "Dark Chocolate Espresso Squares",
      "Single-Origin Pour-Over & Herbal Teas",
    ],
    highlights: [
      "Guaranteed 30-minute early setup window",
      "Eco-friendly minimalist chaffing & signage",
      "Zero-disruption silent clearing service",
      "Clear allergen labeling on every dish",
    ],
    managerName: "Tariq Mahmud",
    rating: 4.8,
    reviewCount: 29,
    isAvailable: true,
  },
  {
    _id: "pkg-botanical-garden",
    title: "Botanical Soirée Spread",
    category: "Birthday",
    pricePerGuest: 22,
    basePrice: 1100,
    minGuests: 25,
    maxGuests: 180,
    shortDescription:
      "Colorful grazing boards, small plates, and hand-piped celebration desserts.",
    menuItems: [
      "Artisanal Cheese, Fig & Honeycomb Board",
      "Crispy Honey-Chili Cauliflower Bites",
      "Mini Brioche Sliders (Beef & Portobello)",
      "Garlic Butter Prawn Skewers",
      "Berry Pavlova & Lavender Cupcakes",
      "Sparkling Yuzu Lemonade Bar",
    ],
    highlights: [
      "Instagram-ready tiered grazing styling",
      "Custom cake display riser & floral accents",
      "Biodegradable designer plates & napkins",
      "Flexible afternoon or evening service slots",
    ],
    managerName: "Farhana Karim",
    rating: 4.7,
    reviewCount: 19,
    isAvailable: true,
  },
  {
    _id: "pkg-chefs-tasting",
    title: "Chef's Twilight Tasting",
    category: "Private Dinner",
    pricePerGuest: 38,
    basePrice: 760,
    minGuests: 10,
    maxGuests: 40,
    shortDescription:
      "An intimate four-course plated dinner prepared on-site by a private chef brigade.",
    menuItems: [
      "Roasted Squash Velouté with Crispy Sage",
      "Pan-Seared Scallops over Pea Purée",
      "Herb-Crusted Lamb Rack with Jus",
      "Caramelized Pear & Mascarpone Tart",
    ],
    highlights: [
      "On-site chef & dedicated sommelier-style server",
      "Full porcelain tableware & glassware included",
      "Custom printed keepsake menu cards",
      "Spotless kitchen cleanup before departure",
    ],
    managerName: "Nadia Rahman",
    rating: 5.0,
    reviewCount: 15,
    isAvailable: true,
  },
];

export async function getCatalogContextFromDB() {
  let packages = [];
  let categories = [];
  let source = "database";

  try {
    const db = getDB();
    packages = await db.collection("packages").find().toArray();
    categories = await db.collection("categories").find().toArray();
  } catch (err) {
    console.warn("Could not read catalog from DB for AI assistant:", err.message);
  }

  if (!packages.length) {
    packages = FALLBACK_PACKAGES;
    source = "catalog_snapshot";
  }
  if (!categories.length) {
    categories = FALLBACK_CATEGORIES;
  }

  return { packages, categories, source };
}
