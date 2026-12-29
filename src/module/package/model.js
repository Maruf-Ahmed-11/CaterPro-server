import { getDB, getObjectId } from "../../config/db.js";

function packageCollection() {
  return getDB().collection("packages");
}

function buildPackageIdQuery(id) {
  const objId = getObjectId(id);
  return objId ? { $or: [{ _id: objId }, { id }] } : { _id: id };
}

export function countPackagesInDB(query) {
  return packageCollection().countDocuments(query);
}

export function createPackageInDB(packageData) {
  return packageCollection().insertOne(packageData);
}

export function getPackagesFromDB(query, { sort, skip = 0, limit } = {}) {
  let cursor = packageCollection().find(query);
  if (sort) cursor = cursor.sort(sort);
  if (skip > 0) cursor = cursor.skip(skip);
  if (limit) cursor = cursor.limit(limit);
  return cursor.toArray();
}

export function getPackageByIdFromDB(id) {
  return packageCollection().findOne(buildPackageIdQuery(id));
}

export function updatePackageInDB(id, updateData) {
  return packageCollection().updateOne(buildPackageIdQuery(id), {
    $set: updateData,
  });
}

export function deletePackageFromDB(id) {
  return packageCollection().deleteOne(buildPackageIdQuery(id));
}
