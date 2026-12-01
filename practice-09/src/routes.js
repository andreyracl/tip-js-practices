import express, { Router } from 'express';
import { ApiError } from './errors.js';
import { parseFilters, parsePositiveId, validateTaskDraft } from './validation.js';

export function createRouter(store, { enableCreation = false } = {}) {
  const router = Router({ caseSensitive: true });
  router.get('/health', (req, res) => res.json({ data: { status: 'ok' } }));

  router.get('/categories', (req, res) => {
    const data = store.listCategories();
    res.json({ data, meta: { total: data.length } });
  });

  router.get('/tasks', (req, res) => {
    const filters = parseFilters(new URL(req.originalUrl, 'http://localhost').searchParams);
    const data = store.listTasks(filters);
    res.json({ data, meta: { total: data.length, filters } });
  });

  router.get('/tasks/:id', (req, res) => {
    const id = parsePositiveId(req.params.id);
    if (id === null) throw new ApiError(400, 'INVALID_ID', 'Некорректный id задачи.');
    const data = store.getTask(id);
    if (!data) throw new ApiError(404, 'TASK_NOT_FOUND', 'Задача не найдена.', { id });
    res.json({ data });
  });

  if (enableCreation) {
    router.post('/tasks', express.json(), (req, res) => {
      const draft = validateTaskDraft(req.body, store.listCategories());
      const data = store.addTask(draft);
      res.set('Location', `/api/tasks/${data.id}`).status(201).json({ data });
    });
  }

  for (const path of ['/health', '/categories', '/tasks', '/tasks/:id']) {
    const allow = path === '/tasks' && enableCreation ? 'GET, HEAD, POST, OPTIONS' : 'GET, HEAD, OPTIONS';
    router.all(path, (req, res) => {
      res.set('Allow', allow);
      throw new ApiError(405, 'METHOD_NOT_ALLOWED', 'Метод не поддерживается.');
    });
  }
  return router;
}
