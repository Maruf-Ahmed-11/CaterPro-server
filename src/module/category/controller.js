import {
  createCategoryInDB,
  findCategoryBySlugFromDB,
  getAllCategoriesFromDB,
} from "./model.js";

export async function getAllCategories(req, res) {
  try {
    const categories = await getAllCategoriesFromDB();
    res.send(categories);
  } catch (err) {
    res
      .status(500)
      .send({ message: "Failed to fetch categories", error: err.message });
  }
}

export async function createCategory(req, res) {
  try {
    const { name, slug, description } = req.body;
    if (!name?.trim()) {
      return res.status(400).send({ message: "Category name is required" });
    }

    const normalizedSlug =
      slug?.trim().toLowerCase() ||
      name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");

    const existing = await findCategoryBySlugFromDB(normalizedSlug);
    if (existing) {
      return res
        .status(409)
        .send({ message: "A category with this slug already exists" });
    }

    const result = await createCategoryInDB({
      name: name.trim(),
      slug: normalizedSlug,
      description: description?.trim() || "",
      createdAt: new Date(),
    });
    res.status(201).send(result);
  } catch (err) {
    res
      .status(500)
      .send({ message: "Failed to create category", error: err.message });
  }
}
