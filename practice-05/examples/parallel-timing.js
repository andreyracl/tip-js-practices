import { createApiClient } from "../src/api-client.js";

const baseUrl = process.env.API_URL ?? "http://127.0.0.1:5505/api";
const client = createApiClient({ baseUrl, timeoutMs: 2000 });
const delay = { query: { ms: 300 } };

async function sequential() {
  const startedAt = performance.now();
  await client.requestJson("/debug/delay", delay);
  await client.requestJson("/debug/delay", delay);
  return performance.now() - startedAt;
}

async function parallel() {
  const startedAt = performance.now();
  await Promise.all([
    client.requestJson("/debug/delay", delay),
    client.requestJson("/debug/delay", delay),
  ]);
  return performance.now() - startedAt;
}

for (const [name, run] of [["Последовательно", sequential], ["Promise.all", parallel]]) {
  const results = [];
  for (let i = 0; i < 3; i += 1) results.push((await run()).toFixed(1));
  console.log(`${name}: ${results.join(" / ")} мс`);
}
