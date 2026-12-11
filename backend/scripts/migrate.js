// Applies schema.sql to the configured database. Every statement is
// idempotent, so re-running is safe. Usage: npm run migrate (from backend/).
const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");
const config = require("../src/config");

async function main() {
  const schema = fs.readFileSync(path.join(__dirname, "..", "schema.sql"), "utf8");

  const conn = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    allowPublicKeyRetrieval: config.db.allowPublicKeyRetrieval,
    multipleStatements: true,
  });

  try {
    // The database may not exist yet (a fresh hosted MySQL); create it when
    // the account is allowed to. Lacking the privilege is fine as long as
    // the database is already there.
    try {
      await conn.query(
        `CREATE DATABASE IF NOT EXISTS \`${config.db.database}\` ` +
          "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
      );
    } catch (err) {
      if (err.code !== "ER_DBACCESS_DENIED_ERROR") throw err;
    }

    try {
      await conn.changeUser({ database: config.db.database });
    } catch (err) {
      if (err.code === "ER_BAD_DB_ERROR") {
        throw new Error(
          `Database "${config.db.database}" does not exist and could not be created. ` +
            "Create it in phpMyAdmin (or check DB_NAME / DB_USER privileges)."
        );
      }
      throw err;
    }

    await conn.query(schema);
    console.log(`Migrated database "${config.db.database}".`);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error("Migration failed:", err.message);
  console.error("Is MySQL running? (cd backend && npm run db:up)");
  process.exit(1);
});
