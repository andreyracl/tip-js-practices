"use strict";

// КР1, задание 3. Изменение статуса задачи (функции из ПР2).
const demoTasks = [
  { id: 1, title: "Изучить функции", completed: true, priority: "medium" },
  { id: 4, title: "Подготовить модель задач", completed: false, priority: "high" },
  { id: 7, title: "Проверить методы массивов", completed: false, priority: "low" },
  { id: 10, title: "Оформить README", completed: true, priority: "medium" },
];

// --- Вспомогательные функции, которые использует setTaskCompleted ---

const fail = (error) => ({ ok: false, error });

function isValidId(id) {
  return Number.isSafeInteger(id) && id > 0;
}

function hasTask(tasks, id) {
  return tasks.some((task) => task.id === id);
}

function checkExisting(tasks, id) {
  if (!isValidId(id)) {
    return fail("id должен быть положительным безопасным целым");
  }
  if (!hasTask(tasks, id)) {
    return fail("Задача с указанным id не найдена");
  }
  return { ok: true };
}

// Новый массив; выбранная задача заменяется новым объектом с изменениями.
function patchTask(tasks, id, changes) {
  return tasks.map((task) => (task.id === id ? { ...task, ...changes } : task));
}

// --- Проверяемая функция ---

function setTaskCompleted(tasks, id, completed) {
  if (typeof completed !== "boolean") {
    return fail("completed должен быть логическим значением");
  }

  const existing = checkExisting(tasks, id);
  if (!existing.ok) return existing;

  return { ok: true, tasks: patchTask(tasks, id, { completed }) };
}

// --- Проверка 1: id = 4, completed = true ---
const result = setTaskCompleted(demoTasks, 4, true);
console.log("setTaskCompleted(demoTasks, 4, true).ok:", result.ok);
console.log("Новая запись id=4, completed:", result.tasks[1].completed);
console.log("Исходная запись id=4, completed:", demoTasks[1].completed);
console.log("Новый массив:", result.tasks !== demoTasks);
console.log("Новый объект id=4:", result.tasks[1] !== demoTasks[1]);

// --- Проверка 2: отсутствующая задача id = 777 ---
const failed = setTaskCompleted(demoTasks, 777, true);
console.log("setTaskCompleted(demoTasks, 777, true):", failed);
const statuses = demoTasks.map((task) => `${task.id}:${task.completed}`);
console.log("demoTasks после отказа, completed:", statuses.join(", "));
