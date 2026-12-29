import { MongoClient, ObjectId, ServerApiVersion } from "mongodb";

export const DATABASE_NAME = "caterpro";

let client;
let database;
let connectionPromise;

export async function connectDB() {
  if (database) return database;

  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is not configured");
  }

  if (!connectionPromise) {
    client = new MongoClient(process.env.MONGODB_URI, {
      serverApi: {
        version: ServerApiVersion.v1,
        strict: true,
        deprecationErrors: true,
      },
    });

    connectionPromise = client
      .connect()
      .then(() => {
        database = client.db(DATABASE_NAME);
        console.log(`Successfully connected to MongoDB (${DATABASE_NAME})!`);
        return database;
      })
      .catch((error) => {
        client = undefined;
        connectionPromise = undefined;
        throw error;
      });
  }

  return connectionPromise;
}

export function getDB() {
  if (!database) {
    throw new Error("Database is not connected. Call connectDB() first.");
  }

  return database;
}

export function getObjectId(id) {
  try {
    return new ObjectId(id);
  } catch {
    return null;
  }
}

export function escapeRx(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
