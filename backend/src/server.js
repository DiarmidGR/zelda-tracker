// Entry point: starts the HTTP server and shuts down cleanly on signals.
const app = require("./app");
const config = require("./config");
const pool = require("./db");

const server = app.listen(config.port, () => {
  console.log(`Pieces of Heart backend listening on http://localhost:${config.port}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    console.log(`\n${signal} received — shutting down.`);
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  });
}
