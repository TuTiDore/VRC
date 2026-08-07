import { readFile, writeFile } from "node:fs/promises";
import { parseDashboardData } from "../src/lib/dashboard.js";

const input = process.argv[2] ?? ".generated/dashboard.json";
const output = "worker/dashboard-seed.json";
const raw: unknown = JSON.parse(await readFile(input, "utf8"));
const dashboard = parseDashboardData(raw);
if (dashboard.creators.length === 0) throw new Error("Refusing to seed an empty dashboard");
await writeFile(output, `${JSON.stringify([{ key: "dashboard/current", value: JSON.stringify(dashboard) }], null, 2)}\n`);
console.log(`Prepared ${dashboard.creators.length} creators in ${output}`);
