import { ApiError } from "./api-client.js";

const ALLOWED_PRIORITIES = new Set(["low", "medium", "high"]);
const ALLOWED_FILTERS = new Set(["completed", "priority", "categoryId", "q"]);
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

function isTask(value) {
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

function isCategory(value) {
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

export function createTaskApi(client) {
  if (!client || typeof client.requestJson !== "function") {
    throw new TypeError("client должен содержать метод requestJson");
  }

  async function getTasks(filters = {}) {
    const query = normalizeFilters(filters);
    const payload = await client.requestJson("/tasks", { query });
    const { data, meta } = validateCollection(payload, isTask, "задач");
    return { tasks: data, meta };
  }

  async function getTaskById(id) {
    if (!isPositiveSafeInteger(id)) {
      throw new TypeError("id должен быть положительным безопасным целым");
    }
    const payload = await client.requestJson(`/tasks/${id}`);
    if (!isPlainObject(payload) || !isTask(payload.data)) {
      throw invalidResponse("Ответ задачи имеет неверную схему.");
    }
    return payload.data;
  }

  async function getCategories() {
    const payload = await client.requestJson("/categories");
    return validateCollection(payload, isCategory, "категорий").data;
  }

  async function loadInitialData(filters = {}) {
    const [{ tasks, meta }, categories] = await Promise.all([
      getTasks(filters),
      getCategories(),
    ]);
    return { tasks, categories, meta };
  }

  return { getTasks, getTaskById, getCategories, loadInitialData };
}
