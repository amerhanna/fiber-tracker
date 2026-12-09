import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import * as schema from "./schema";

const DATABASE_URL =
  process.env.DATABASE_URL ??
  "mysql://root:root@localhost:3306/fiber_tracker?allowPublicKeyRetrieval=true";

declare global {
  var __fiberTrackerPool: mysql.Pool | undefined;
}

export const pool =
  globalThis.__fiberTrackerPool ??
  mysql.createPool({
    uri: DATABASE_URL,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
  });

if (process.env.NODE_ENV !== "production") {
  globalThis.__fiberTrackerPool = pool;
}

export const db = drizzle(pool, { schema, mode: "default" });
