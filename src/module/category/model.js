import { getDB } from "../../config/db.js";

function categoryCollection() {
  return getDB().collection("categories");
}

export function getAllCategoriesFromDB() {
  return categoryCollection().find().sort({ name: 1 }).toArray();
}

export function findCategoryBySlugFromDB(slug) {
  return categoryCollection().findOne({ slug });
}

export function createCategoryInDB(categoryData) {
  return categoryCollection().insertOne(categoryData);
}
