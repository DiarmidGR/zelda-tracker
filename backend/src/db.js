// The mysql2 connection pool, shared by the whole app. Dev points at the
// Docker container from compose.yaml; production points at the hosted MySQL
// — only backend/.env changes between the two.
const mysql = require("mysql2/promise");
const config = require("./config");

const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  allowPublicKeyRetrieval: config.db.allowPublicKeyRetrieval,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

module.exports = pool;
