import { runMigrations } from "./migrations.js";

await runMigrations();
console.log("migrations applied");
