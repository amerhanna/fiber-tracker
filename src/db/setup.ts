import "dotenv/config";
import mysql from "mysql2/promise";

async function main() {
  const urlStr =
    process.env.DATABASE_URL ??
    "mysql://root:root@localhost:3306/fiber_tracker?allowPublicKeyRetrieval=true";
  const url = new URL(urlStr);
  const dbName = url.pathname.replace(/^\//, "") || "fiber_tracker";

  const conn = await mysql.createConnection({
    host: url.hostname || "localhost",
    port: url.port ? Number(url.port) : 3306,
    user: decodeURIComponent(url.username || "root"),
    password: decodeURIComponent(url.password || ""),
    allowPublicKeyRetrieval: true,
  } as mysql.ConnectionOptions);

  try {
    await conn.query(
      `CREATE DATABASE IF NOT EXISTS \`${dbName.replace(/`/g, "")}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    console.log(`Database "${dbName}" is ready.`);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error("Failed to create database:", err);
  process.exit(1);
});
