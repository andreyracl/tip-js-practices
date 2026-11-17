"use strict";

// КР1, задание 2. Отбор невыполненных задач (функция из ПР2).
const demoTasks = [
  { id: 1, title: "Изучить функции", completed: true, priority: "medium" },
  { id: 4, title: "Подготовить модель задач", completed: false, priority: "high" },
  { id: 7, title: "Проверить методы массивов", completed: false, priority: "low" },
  { id: 10, title: "Оформить README", completed: true, priority: "medium" },
];

function getPendingTasks(tasks) {
  return tasks.filter((task) => task.completed === false);
}

// Проверка 1: общий набор demoTasks.
const pendingDemo = getPendingTasks(demoTasks);
console.log("getPendingTasks(demoTasks), id:", pendingDemo.map((task) => task.id));
console.log("Новый массив, а не исходный:", pendingDemo !== demoTasks);
console.log("Исходный demoTasks, id:", demoTasks.map((task) => task.id));

// Проверка 2: пустой список.
const pendingEmpty = getPendingTasks([]);
console.log("getPendingTasks([]):", pendingEmpty);
