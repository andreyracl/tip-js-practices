import { ApiError } from "./api-client.js";

const ALLOWED_PRIORITIES = new Set(["low", "medium", "high"]);
const ALLOWED_FILTERS = new Set(["completed", "priority", "categoryId", "q"]);
const ALLOWED_CHANGES = new Set(["title", "completed", "priority", "categoryId"]);
const MAX_QUERY_LENGTH = 100;

function invalidResponse(message) {
  return new ApiError(message, { kind: "invalid-response" });
}

function isPositiveSafeInteger(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isTask(value) {
  return Boolean(
    value
    && typeof value === "object"
    && isPositiveSafeInteger(value.id)
    && typeof value.title === "string"
    && value.title.trim().length >= 1
    && value.title.trim().length <= 100
    && typeof value.completed === "boolean"
    && ALLOWED_PRIORITIES.has(value.priority)
    && isPositiveSafeInteger(value.categoryId),
  );
}

export function isCategory(value) {
  return Boolean(
    value
    && typeof value === "object"
    && isPositiveSafeInteger(value.id)
    && typeof value.name === "string"
    && value.name.trim().length >= 1
    && value.name.trim().length <= 100,
  );
}

function normalizeFilters(filters) {
  if (!isPlainObject(filters)) {
    throw new TypeError("Фильтры должны быть обычным объектом");
  }

  const query = {};
  for (const [key, value] of Object.entries(filters)) {
    if (!ALLOWED_FILTERS.has(key)) {
      throw new TypeError(`Неизвестный фильтр: ${key}`);
    }
    if (value === undefined) continue;

    if (key === "completed") {
      if (typeof value !== "boolean") throw new TypeError("completed должен быть boolean");
      query.completed = value;
    } else if (key === "priority") {
      if (!ALLOWED_PRIORITIES.has(value)) throw new TypeError("priority: low, medium или high");
      query.priority = value;
    } else if (key === "categoryId") {
      if (!isPositiveSafeInteger(value)) throw new TypeError("categoryId должен быть положительным целым");
      query.categoryId = value;
    } else {
      if (typeof value !== "string") throw new TypeError("q должен быть строкой");
      const trimmed = value.trim();
      if (trimmed.length > MAX_QUERY_LENGTH) {
        throw new TypeError(`q не длиннее ${MAX_QUERY_LENGTH} символов`);
      }
      if (trimmed !== "") query.q = trimmed;
    }
  }

  return query;
}

function assertId(id) {
  if (!isPositiveSafeInteger(id)) {
    throw new TypeError("id должен быть положительным безопасным целым");
  }
}

function hasUniqueIds(items) {
  return new Set(items.map((item) => item.id)).size === items.length;
}

function validateCollection(payload, isItem, name) {
  if (!isPlainObject(payload) || !Array.isArray(payload.data)) {
    throw invalidResponse(`Ответ ${name} не содержит массив data.`);
  }
  if (!payload.data.every(isItem)) {
    throw invalidResponse(`Ответ ${name} содержит запись с неверной схемой.`);
  }
  if (!hasUniqueIds(payload.data)) {
    throw invalidResponse(`Ответ ${name} содержит повторяющиеся id.`);
  }
  if (!isPlainObject(payload.meta) || payload.meta.total !== payload.data.length) {
    throw invalidResponse(`meta.total ответа ${name} не совпадает с длиной data.`);
  }
  return payload;
}

function readTask(payload) {
  if (!isPlainObject(payload) || !isTask(payload.data)) {
    throw invalidResponse("Ответ задачи имеет неверную схему.");
  }
  return payload.data;
}

function pickChanges(changes) {
  if (!isPlainObject(changes)) {
    throw new TypeError("Изменения должны быть обычным объектом");
  }
  const body = {};
  for (const [key, value] of Object.entries(changes)) {
    if (!ALLOWED_CHANGES.has(key)) throw new TypeError(`Поле ${key} нельзя изменить`);
    if (value !== undefined) body[key] = value;
  }
  if (Object.keys(body).length === 0) {
    throw new TypeError("Нет изменяемых полей");
  }
  return body;
}

function withSignal(options, extra = {}) {
  return options?.signal ? { ...extra, signal: options.signal } : extra;
}

export function createTaskApi(client) {
  if (!client || typeof client.requestJson !== "function") {
    throw new TypeError("client должен содержать метод requestJson");
  }

  async function getTasks(filters = {}, options = {}) {
    const query = normalizeFilters(filters);
    const payload = await client.requestJson("/tasks", withSignal(options, { query }));
    const { data, meta } = validateCollection(payload, isTask, "задач");
    return { tasks: data, meta };
  }

  async function getTaskById(id, options = {}) {
    assertId(id);
    return readTask(await client.requestJson(`/tasks/${id}`, withSignal(options)));
  }

  async function getCategories(options = {}) {
    const payload = await client.requestJson("/categories", withSignal(options));
    return validateCollection(payload, isCategory, "категорий").data;
  }

  async function loadInitialData(filters = {}, options = {}) {
    const [{ tasks, meta }, categories] = await Promise.all([
      getTasks(filters, options),
      getCategories(options),
    ]);
    return { tasks, categories, meta };
  }

  async function createTask(draft, options = {}) {
    if (!isPlainObject(draft)) throw new TypeError("draft должен быть обычным объектом");
    const { title, priority, categoryId } = draft;
    const payload = await client.requestJson("/tasks", withSignal(options, {
      method: "POST",
      body: { title, priority, categoryId },
    }));
    return readTask(payload);
  }

  async function updateTask(id, changes, options = {}) {
    assertId(id);
    const body = pickChanges(changes);
    const payload = await client.requestJson(`/tasks/${id}`, withSignal(options, {
      method: "PATCH",
      body,
    }));
    return readTask(payload);
  }

  async function setTaskCompleted(id, completed, options = {}) {
    if (typeof completed !== "boolean") throw new TypeError("completed должен быть boolean");
    return updateTask(id, { completed }, options);
  }

  async function deleteTask(id, options = {}) {
    assertId(id);
    const payload = await client.requestJson(`/tasks/${id}`, withSignal(options, { method: "DELETE" }));
    if (payload !== null) {
      throw invalidResponse("После удаления ожидался пустой ответ 204.");
    }
    return null;
  }

  async function resetDemoData(options = {}) {
    const payload = await client.requestJson("/debug/reset", withSignal(options, { method: "POST" }));
    if (
      !isPlainObject(payload)
      || !isPlainObject(payload.data)
      || payload.data.reset !== true
      || !Number.isSafeInteger(payload.data.total)
    ) {
      throw invalidResponse("Сервер не подтвердил восстановление данных.");
    }
    return payload.data;
  }

  return {
    getTasks,
    getTaskById,
    getCategories,
    loadInitialData,
    createTask,
    updateTask,
    setTaskCompleted,
    deleteTask,
    resetDemoData,
  };
}
