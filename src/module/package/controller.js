import { escapeRx } from "../../config/db.js";
import {
  countPackagesInDB,
  createPackageInDB,
  deletePackageFromDB,
  getPackageByIdFromDB,
  getPackagesFromDB,
  updatePackageInDB,
} from "./model.js";

export async function countPackages(req, res) {
  try {
    const query = {};
    if (req.query.managerEmail) {
      query.managerEmail = {
        $regex: new RegExp(`^${escapeRx(req.query.managerEmail)}$`, "i"),
      };
    }
    if (req.query.category && req.query.category.toLowerCase() !== "all") {
      query.category = {
        $regex: new RegExp(`^${escapeRx(req.query.category)}$`, "i"),
      };
    }
    const count = await countPackagesInDB(query);
    res.send({ count });
  } catch (err) {
    res
      .status(500)
      .send({ message: "Failed to count packages", error: err.message });
  }
}

export async function createPackage(req, res) {
  try {
    const data = req.body;
    if (!data.title?.trim() || !data.category?.trim()) {
      return res
        .status(400)
        .send({ message: "Package title and category are required" });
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
      managerName: data.managerName || req.user?.name || "Catering Manager",
      managerEmail: (data.managerEmail || req.user?.email || "")
        .toLowerCase()
        .trim(),
      rating: 0,
      reviewCount: 0,
      isAvailable:
        data.isAvailable !== undefined ? Boolean(data.isAvailable) : true,
      createdAt: data.createdAt ? new Date(data.createdAt) : new Date(),
    };

    const result = await createPackageInDB(doc);
    res.status(201).send(result);
  } catch (err) {
    res
      .status(500)
      .send({ message: "Failed to create package", error: err.message });
  }
}

export async function getAllPackages(req, res) {
  try {
    const query = {};
    if (req.query.managerEmail) {
      query.managerEmail = {
        $regex: new RegExp(`^${escapeRx(req.query.managerEmail)}$`, "i"),
      };
    }
    if (req.query.category && req.query.category.toLowerCase() !== "all") {
      query.category = {
        $regex: `^${escapeRx(req.query.category)}$`,
        $options: "i",
      };
    }
    if (req.query.isAvailable !== undefined) {
      query.isAvailable = req.query.isAvailable === "true";
    }
    if (req.query.q) {
      const safeQ = escapeRx(req.query.q.trim());
      if (safeQ) {
        query.$or = [
          { title: { $regex: safeQ, $options: "i" } },
          { category: { $regex: safeQ, $options: "i" } },
          { shortDescription: { $regex: safeQ, $options: "i" } },
          { managerName: { $regex: safeQ, $options: "i" } },
          { menuItems: { $elemMatch: { $regex: safeQ, $options: "i" } } },
        ];
      }
    }

    let sort;
    if (req.query.sort === "price-asc" || req.query.sort === "price_asc") {
      sort = { pricePerGuest: 1 };
    } else if (
      req.query.sort === "price-desc" ||
      req.query.sort === "price_desc"
    ) {
      sort = { pricePerGuest: -1 };
    } else if (req.query.sort === "newest" || req.query.sort === "-1") {
      sort = { _id: -1 };
    } else if (req.query.sort === "rating") {
      sort = { rating: -1, reviewCount: -1 };
    }

    const skip = req.query.skip ? parseInt(req.query.skip, 10) : 0;
    const limit = req.query.limit
      ? parseInt(req.query.limit, 10)
      : undefined;

    const result = await getPackagesFromDB(query, { sort, skip, limit });
    res.send(result);
  } catch (err) {
    res
      .status(500)
      .send({ message: "Failed to fetch packages", error: err.message });
  }
}

export async function getPackageById(req, res) {
  try {
    const result = await getPackageByIdFromDB(req.params.id);
    if (!result) {
      return res.status(404).send({ message: "Catering package not found" });
    }
    res.send(result);
  } catch (err) {
    res
      .status(500)
      .send({ message: "Failed to fetch package", error: err.message });
  }
}

export async function updatePackage(req, res) {
  try {
    const { id } = req.params;
    const data = { ...req.body };
    delete data._id;

    const existing = await getPackageByIdFromDB(id);
    if (!existing) {
      return res.status(404).send({ message: "Catering package not found" });
    }

    const reqEmail = (req.user?.email || "").toLowerCase().trim();
    if (
      req.userRole !== "admin" &&
      existing.managerEmail &&
      reqEmail &&
      existing.managerEmail.toLowerCase() !== reqEmail
    ) {
      return res
        .status(403)
        .send({ message: "Forbidden: You can only update your own packages" });
    }

    if (data.pricePerGuest !== undefined)
      data.pricePerGuest = Number(data.pricePerGuest);
    if (data.basePrice !== undefined) data.basePrice = Number(data.basePrice);
    if (data.minGuests !== undefined) data.minGuests = Number(data.minGuests);
    if (data.maxGuests !== undefined) data.maxGuests = Number(data.maxGuests);
    data.updatedAt = new Date();

    const result = await updatePackageInDB(id, data);
    res.send(result);
  } catch (err) {
    res
      .status(500)
      .send({ message: "Failed to update package", error: err.message });
  }
}

export async function deletePackage(req, res) {
  try {
    const { id } = req.params;
    const existing = await getPackageByIdFromDB(id);
    if (!existing) {
      return res.status(404).send({ message: "Catering package not found" });
    }

    const reqEmail = (req.user?.email || "").toLowerCase().trim();
    if (
      req.userRole !== "admin" &&
      existing.managerEmail &&
      reqEmail &&
      existing.managerEmail.toLowerCase() !== reqEmail
    ) {
      return res
        .status(403)
        .send({ message: "Forbidden: You can only delete your own packages" });
    }

    const result = await deletePackageFromDB(id);
    res.send(result);
  } catch (err) {
    res
      .status(500)
      .send({ message: "Failed to delete package", error: err.message });
  }
}
