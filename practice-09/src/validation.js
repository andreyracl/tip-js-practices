import { ApiError } from './errors.js';

const priorities = new Set(['low', 'medium', 'high']);

export function parsePositiveId(raw) {
  if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : null;
}

export function parseFilters(searchParams) {
  const filters = { completed: null, priority: null, categoryId: null, q: '' };
  const seen = new Set();
  for (const [key, raw] of searchParams) {
    if (!Object.hasOwn(filters, key) || seen.has(key)) {
      throw new ApiError(400, 'INVALID_QUERY', `Неизвестный или повторный параметр: ${key}.`);
    }
    seen.add(key);
    if (key === 'completed' && (raw === 'true' || raw === 'false')) {
      filters.completed = raw === 'true';
    } else if (key === 'priority' && priorities.has(raw)) {
      filters.priority = raw;
    } else if (key === 'categoryId' && parsePositiveId(raw) !== null) {
      filters.categoryId = parsePositiveId(raw);
    } else if (key === 'q' && raw.trim().length <= 100) {
      filters.q = raw.trim();
    } else {
      throw new ApiError(400, 'INVALID_QUERY', `Некорректное значение параметра ${key}.`);
    }
  }
  return filters;
}

export function validateTaskDraft(draft, categories) {
  const title = typeof draft?.title === 'string' ? draft.title.trim() : '';
  const priority = draft?.priority;
  const categoryId = draft?.categoryId;
  const details = {};
  if (!title || title.length > 100) details.title = 'Введите название от 1 до 100 символов.';
  if (!priorities.has(priority)) details.priority = 'Выберите допустимый приоритет.';
  if (!categories.some(category => category.id === categoryId)) {
    details.categoryId = 'Укажите существующую категорию.';
  }
  if (Object.keys(details).length) {
    throw new ApiError(400, 'INVALID_TASK', 'Проверьте поля задачи.', details);
  }
  return { title, priority, categoryId };
}
