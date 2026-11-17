import { ApiError } from "./api-client.js";
import { validateTaskDraft } from "./form-validation.js";

export function messageForError(error) {
  if (!(error instanceof ApiError)) return "Не удалось выполнить операцию.";
  if (error.kind === "timeout") return "Сервер не ответил вовремя. Попробуйте ещё раз.";
  if (error.kind === "network") return "Нет соединения с учебным API. Проверьте, запущен ли npm start.";
  if (error.kind === "invalid-response") return "Сервер вернул ответ неожиданного формата.";
  if (error.kind === "http" && error.status === 404) return "Запись уже отсутствует на сервере. Обновите список.";
  if (error.kind === "http") return error.message || `Сервер вернул ошибку ${error.status}.`;
  return "Не удалось выполнить операцию.";
}

const API_METHODS = [
  "loadInitialData",
  "getTasks",
  "createTask",
  "updateTask",
  "setTaskCompleted",
  "deleteTask",
  "resetDemoData",
];

const VIEW_METHODS = [
  "setListState",
  "setTasks",
  "setCategories",
  "setTotal",
  "setFormTask",
  "showFormErrors",
  "setMutationPending",
  "notify",
];

function hasMethods(value, names) {
  return value !== null
    && typeof value === "object"
    && names.every((name) => typeof value[name] === "function");
}

export function createAppController({ api, view, validateDraft = validateTaskDraft } = {}) {
  if (!hasMethods(api, API_METHODS)) {
    throw new TypeError(`api должен содержать методы: ${API_METHODS.join(", ")}`);
  }
  if (!hasMethods(view, VIEW_METHODS)) {
    throw new TypeError(`view должен содержать методы: ${VIEW_METHODS.join(", ")}`);
  }
  if (typeof validateDraft !== "function") {
    throw new TypeError("validateDraft должен быть функцией");
  }

  let tasks = [];
  let categories = null;
  let filters = {};
  let editingId = null;
  let loadController = null;
  let loadSequence = 0;
  let mutationPending = false;

  async function loadCurrentTasks() {
    loadController?.abort();
    const controller = new AbortController();
    loadController = controller;
    loadSequence += 1;
    const sequence = loadSequence;
    const isCurrent = () => sequence === loadSequence;

    view.setListState("loading");

    try {
      const options = { signal: controller.signal };
      const result = categories === null
        ? await api.loadInitialData({ ...filters }, options)
        : await api.getTasks({ ...filters }, options);
      if (!isCurrent()) return;

      if (result.categories) {
        categories = result.categories;
        view.setCategories(categories);
      }
      tasks = result.tasks;
      view.setTasks(tasks, categories);
      view.setTotal(result.meta?.total ?? tasks.length);
      view.setListState(tasks.length === 0 ? "empty" : "ready");
    } catch (error) {
      if (!isCurrent() || (error instanceof ApiError && error.kind === "aborted")) return;
      view.setListState("error", messageForError(error));
    } finally {
      if (loadController === controller) loadController = null;
    }
  }

  function resetForm() {
    editingId = null;
    view.showFormErrors({});
    view.setFormTask(null);
  }

  async function runMutation(operation, successMessage, { onSuccess, onError } = {}) {
    if (mutationPending) return;
    mutationPending = true;
    view.setMutationPending(true);

    try {
      await operation();
      onSuccess?.();
      view.notify(successMessage, "success");
      await loadCurrentTasks();
    } catch (error) {
      onError?.(error);
      view.notify(messageForError(error), "error");
    } finally {
      mutationPending = false;
      view.setMutationPending(false);
    }
  }

  function findTask(id) {
    const task = tasks.find((item) => item.id === id);
    if (!task) view.notify("Задача отсутствует в текущем списке. Обновите список.", "error");
    return task;
  }

  function start(initialFilters = {}) {
    filters = { ...initialFilters };
    editingId = null;
    return loadCurrentTasks();
  }

  function applyFilters(nextFilters = {}) {
    filters = { ...nextFilters };
    view.notify("");
    return loadCurrentTasks();
  }

  function refresh() {
    return loadCurrentTasks();
  }

  async function submit(draft) {
    const result = validateDraft(draft, categories ?? []);
    if (!result.valid) {
      view.showFormErrors(result.errors);
      return;
    }
    view.showFormErrors({});

    const targetId = editingId;
    await runMutation(
      () => (targetId === null
        ? api.createTask(result.value)
        : api.updateTask(targetId, result.value)),
      targetId === null ? "Задача добавлена." : "Изменения сохранены.",
      {
        onSuccess: resetForm,
        onError(error) {
          if (error instanceof ApiError && error.details && typeof error.details === "object") {
            view.showFormErrors(error.details);
          }
        },
      },
    );
  }

  function beginEdit(id) {
    const task = findTask(id);
    if (!task) return;
    editingId = id;
    view.showFormErrors({});
    view.setFormTask(task);
  }

  function cancelEdit() {
    resetForm();
  }

  function toggleTask(id) {
    const task = findTask(id);
    if (!task) return Promise.resolve();
    return runMutation(
      () => api.setTaskCompleted(id, !task.completed),
      task.completed ? "Задача возвращена в работу." : "Задача отмечена выполненной.",
    );
  }

  function deleteTask(id) {
    return runMutation(() => api.deleteTask(id), "Задача удалена.", {
      onSuccess() {
        if (editingId === id) resetForm();
      },
    });
  }

  function resetData() {
    return runMutation(() => api.resetDemoData(), "Учебные данные восстановлены.", {
      onSuccess: resetForm,
    });
  }

  function destroy() {
    loadSequence += 1;
    loadController?.abort();
    loadController = null;
  }

  return {
    start,
    applyFilters,
    refresh,
    submit,
    beginEdit,
    cancelEdit,
    toggleTask,
    deleteTask,
    resetData,
    destroy,
  };
}
