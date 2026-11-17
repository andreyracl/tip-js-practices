const ALLOWED_PRIORITIES = new Set(["low", "medium", "high"]);
const MAX_TITLE_LENGTH = 100;

function parseCategoryId(value) {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "") return Number(value);
  return Number.NaN;
}

export function validateTaskDraft(draft, categories) {
  const source = draft !== null && typeof draft === "object" ? draft : {};
  const knownCategories = Array.isArray(categories) ? categories : [];
  const errors = {};

  const title = typeof source.title === "string" ? source.title.trim() : "";
  if (title.length < 1 || title.length > MAX_TITLE_LENGTH) {
    errors.title = `Название должно содержать от 1 до ${MAX_TITLE_LENGTH} символов.`;
  }

  const { priority } = source;
  if (!ALLOWED_PRIORITIES.has(priority)) {
    errors.priority = "Выберите приоритет: низкий, средний или высокий.";
  }

  const categoryId = parseCategoryId(source.categoryId);
  const categoryExists = Number.isSafeInteger(categoryId)
    && knownCategories.some((category) => category.id === categoryId);
  if (!categoryExists) {
    errors.categoryId = "Выберите существующую категорию.";
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, value: null, errors };
  }
  return { valid: true, value: { title, priority, categoryId }, errors: {} };
}
