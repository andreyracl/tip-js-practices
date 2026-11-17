import assert from "node:assert/strict";
import { ApiError, buildUrl, createApiClient } from "../src/api-client.js";
import { createTaskApi } from "../src/task-api.js";

const baseUrl = process.env.API_URL ?? "http://127.0.0.1:5505/api";
const client = createApiClient({ baseUrl, timeoutMs: 2000 });
const api = createTaskApi(client);

let passed = 0;
let failed = 0;

async function check(name, action) {
  try {
    await action();
    passed += 1;
    console.log(`OK: ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(error.message);
  }
}

async function catchError(action) {
  try {
    await action();
  } catch (error) {
    return error;
  }
  throw new Error("Ожидалась ошибка");
}

await check("С1. Комбинация priority + categoryId + q с пробелами по краям", async () => {
  const { tasks, meta } = await api.getTasks({ priority: "high", categoryId: 2, q: "  клиент " });
  assert.deepEqual(tasks.map((task) => task.id), [34]);
  assert.equal(meta.total, 1);
  assert.equal(
    buildUrl(baseUrl, "/tasks", { priority: "high", categoryId: 2, q: "клиент" }),
    `${baseUrl}/tasks?priority=high&categoryId=2&q=%D0%BA%D0%BB%D0%B8%D0%B5%D0%BD%D1%82`,
  );
});

await check("С2. Вариант 2: completed=true даёт [1, 10, 16, 25, 31]", async () => {
  const { tasks, meta } = await api.getTasks({ completed: true });
  assert.deepEqual(tasks.map((task) => task.id), [1, 10, 16, 25, 31]);
  assert.equal(meta.total, 5);
  assert.ok(tasks.every((task) => task.completed === true));
});

await check("С3. Неизвестная категория 999 даёт HTTP 404 CATEGORY_NOT_FOUND", async () => {
  const error = await catchError(() => client.requestJson("/categories/999"));
  assert.ok(error instanceof ApiError);
  assert.equal(error.kind, "http");
  assert.equal(error.status, 404);
  assert.equal(error.code, "CATEGORY_NOT_FOUND");
});

await check("С4. Неизвестный параметр status даёт HTTP 400, а не network", async () => {
  const error = await catchError(() => client.requestJson("/tasks", {
    query: { status: "done" },
  }));
  assert.equal(error.kind, "http");
  assert.equal(error.status, 400);
  assert.equal(error.code, "INVALID_QUERY");
});

await check("С5. Тайм-аут больше задержки: запрос успешен; меньше — timeout", async () => {
  const ok = await client.requestJson("/debug/delay", { query: { ms: 50 }, timeoutMs: 500 });
  assert.equal(typeof ok, "object");
  const error = await catchError(() => client.requestJson("/debug/delay", {
    query: { ms: 300 },
    timeoutMs: 100,
  }));
  assert.equal(error.kind, "timeout");
});

await check("С6. Уже отменённый сигнал даёт aborted без ожидания тайм-аута", async () => {
  const controller = new AbortController();
  controller.abort();
  const startedAt = performance.now();
  const error = await catchError(() => client.requestJson("/debug/delay", {
    query: { ms: 1000 },
    signal: controller.signal,
  }));
  assert.equal(error.kind, "aborted");
  assert.ok(performance.now() - startedAt < 500);
});

console.log(`\nИтог собственных проверок: успешно ${passed}, ошибок ${failed}.`);
if (failed > 0) process.exitCode = 1;
