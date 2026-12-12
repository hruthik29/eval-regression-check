// The page runs the same compiled engine as the command line.
import { cpSync } from "node:fs";

for (const name of ["gate", "read"]) cpSync(`dist/${name}.js`, `site/engine/${name}.js`);
cpSync("bench/outcomes.json", "site/outcomes.json");
cpSync("results/summary.json", "site/summary.json");
