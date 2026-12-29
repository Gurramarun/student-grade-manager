"use strict";

const STORAGE_KEY = "student-grade-manager.students.v1";
const THEME_KEY = "student-grade-manager.theme.v1";
const SUBJECTS = ["mathematics", "science", "english"];
const GRADE_ORDER = ["A+", "A", "B", "C", "D", "F"];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const elements = {
  form: document.querySelector("#student-form"),
  formTitle: document.querySelector("#form-title"),
  submitButton: document.querySelector("#submit-button"),
  cancelEdit: document.querySelector("#cancel-edit"),
  rows: document.querySelector("#student-rows"),
  emptyState: document.querySelector("#empty-state"),
  emptyTitle: document.querySelector("#empty-title"),
  emptyDescription: document.querySelector("#empty-description"),
  search: document.querySelector("#search"),
  gradeFilter: document.querySelector("#grade-filter"),
  statusFilter: document.querySelector("#status-filter"),
  sortBy: document.querySelector("#sort-by"),
  clearAll: document.querySelector("#clear-all"),
  notice: document.querySelector("#notice"),
  themeToggle: document.querySelector("#theme-toggle"),
  rosterCount: document.querySelector("#roster-count"),
  resultsCount: document.querySelector("#results-count"),
};

let editingId = null;
let noticeTimer;
let students = loadStudents();

function calculateResults(marks) {
  const total = SUBJECTS.reduce((sum, subject) => sum + marks[subject], 0);
  const average = total / SUBJECTS.length;
  let grade = "F";

  if (average >= 90) grade = "A+";
  else if (average >= 80) grade = "A";
  else if (average >= 70) grade = "B";
  else if (average >= 60) grade = "C";
  else if (average >= 50) grade = "D";

  const status = SUBJECTS.every((subject) => marks[subject] >= 40) ? "Pass" : "Fail";
  return { total, average, grade, status };
}

function isValidStoredStudent(value) {
  return value !== null
    && typeof value === "object"
    && !Array.isArray(value)
    && typeof value.id === "string"
    && value.id.trim() !== ""
    && typeof value.name === "string"
    && value.name.trim() !== ""
    && typeof value.email === "string"
    && EMAIL_PATTERN.test(value.email)
    && SUBJECTS.every((subject) => typeof value[subject] === "number"
      && Number.isFinite(value[subject])
      && value[subject] >= 0
      && value[subject] <= 100);
}

function loadStudents() {
  let storedData;
  try {
    storedData = localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    showNotice("Your browser blocked access to saved records. Changes may not persist.", "error", false);
    return [];
  }

  if (storedData === null) {
    return loadSampleStudents("Loaded the included fictional sample class.");
  }

  try {
    const parsed = JSON.parse(storedData);
    if (!Array.isArray(parsed)) throw new TypeError("Saved records are not a list.");
    if (isPreviousDemoRoster(parsed)) {
      return loadSampleStudents("Replaced the earlier demo records with the included sample class.");
    }

    const validStudents = parsed.filter(isValidStoredStudent);
    const uniqueIds = new Set();
    const uniqueStudents = validStudents.filter((student) => {
      const normalizedId = student.id.trim().toLocaleLowerCase();
      if (uniqueIds.has(normalizedId)) return false;
      uniqueIds.add(normalizedId);
      return true;
    });

    if (uniqueStudents.length !== parsed.length) {
      showNotice("Some saved records were malformed or duplicated and were not loaded.", "error", false);
    }
    return uniqueStudents;
  } catch (error) {
    showNotice("Saved student data is malformed and could not be loaded. Add a student to replace it.", "error", false);
    return [];
  }
}

function isPreviousDemoRoster(records) {
  const previousDemoIds = ["DEMO-001", "DEMO-002", "DEMO-003"];
  return records.length === previousDemoIds.length
    && previousDemoIds.every((id) => records.some((student) => student?.id === id));
}

function loadSampleStudents(message) {
  const sampleStudents = SAMPLE_STUDENTS.map((student) => ({ ...student }));
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sampleStudents));
    showNotice(message, "success");
  } catch (error) {
    showNotice("The sample class is shown, but your browser could not save it.", "error", false);
  }
  return sampleStudents;
}

function saveStudents(nextStudents) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextStudents));
    students = nextStudents;
    return true;
  } catch (error) {
    showNotice("Could not save your changes. Check your browser storage settings and try again.", "error");
    return false;
  }
}

function showNotice(message, type = "success", autoHide = true) {
  window.clearTimeout(noticeTimer);
  elements.notice.textContent = message;
  elements.notice.className = `notice notice-${type}`;
  elements.notice.hidden = false;
  if (autoHide) {
    noticeTimer = window.setTimeout(() => {
      elements.notice.hidden = true;
    }, 5000);
  }
}

function clearNotice() {
  window.clearTimeout(noticeTimer);
  elements.notice.hidden = true;
  elements.notice.textContent = "";
}

function setFieldError(fieldName, message) {
  const field = elements.form.elements.namedItem(fieldName);
  const error = document.querySelector(`#${field.id}-error`);
  field.setAttribute("aria-invalid", message ? "true" : "false");
  error.textContent = message;
}

function clearFieldErrors() {
  [...elements.form.elements].forEach((field) => {
    if (field.name) setFieldError(field.name, "");
  });
}

function validateForm(formData) {
  const errors = {};
  const studentId = formData.get("studentId").trim();
  const name = formData.get("name").trim();
  const email = formData.get("email").trim();

  if (!studentId) errors.studentId = "Student ID is required.";
  else if (students.some((student) => student.id.toLocaleLowerCase() === studentId.toLocaleLowerCase()
    && student.id !== editingId)) errors.studentId = "This student ID is already in use.";

  if (!name) errors.name = "Full name is required.";
  if (!email) errors.email = "Email address is required.";
  else if (!EMAIL_PATTERN.test(email)) errors.email = "Enter a valid email address.";

  const marks = {};
  SUBJECTS.forEach((subject) => {
    const rawValue = formData.get(subject).trim();
    const value = Number(rawValue);
    if (rawValue === "" || !Number.isFinite(value)) errors[subject] = "Enter a number from 0 to 100.";
    else if (value < 0 || value > 100) errors[subject] = "Marks must be between 0 and 100.";
    else marks[subject] = value;
  });

  Object.entries(errors).forEach(([fieldName, message]) => setFieldError(fieldName, message));
  return Object.keys(errors).length === 0
    ? { id: studentId, name, email, ...marks }
    : null;
}

function makeElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function gradeClass(grade) {
  return `grade-${grade.toLowerCase().replace("+", "-plus")}`;
}

function renderStudent(student) {
  const results = calculateResults(student);
  const row = document.createElement("tr");
  const studentCell = makeElement("td", "student-cell");
  studentCell.append(
    makeElement("span", "student-name", student.name),
    makeElement("span", "student-meta", `${student.id} · ${student.email}`),
  );
  row.append(studentCell);

  SUBJECTS.forEach((subject) => row.append(makeElement("td", "", formatMark(student[subject]))));
  row.append(
    makeElement("td", "", formatMark(results.total)),
    makeElement("td", "", `${results.average.toFixed(2)}%`),
  );

  const gradeCell = document.createElement("td");
  gradeCell.append(makeElement("span", `grade-badge ${gradeClass(results.grade)}`, results.grade));
  row.append(gradeCell);

  const statusCell = document.createElement("td");
  statusCell.append(makeElement("span", `status-badge status-${results.status.toLowerCase()}`, results.status));
  row.append(statusCell);

  const actionsCell = document.createElement("td");
  const actions = makeElement("div", "action-group");
  const editButton = makeElement("button", "row-action", "Edit");
  editButton.type = "button";
  editButton.dataset.action = "edit";
  editButton.dataset.studentId = student.id;
  editButton.setAttribute("aria-label", `Edit ${student.name}`);
  const deleteButton = makeElement("button", "row-action row-action-delete", "Delete");
  deleteButton.type = "button";
  deleteButton.dataset.action = "delete";
  deleteButton.dataset.studentId = student.id;
  deleteButton.setAttribute("aria-label", `Delete ${student.name}`);
  actions.append(editButton, deleteButton);
  actionsCell.append(actions);
  row.append(actionsCell);
  return row;
}

function formatMark(value) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function getVisibleStudents() {
  const query = elements.search.value.trim().toLocaleLowerCase();
  const grade = elements.gradeFilter.value;
  const status = elements.statusFilter.value;
  const visible = students.filter((student) => {
    const results = calculateResults(student);
    const matchesQuery = !query
      || student.id.toLocaleLowerCase().includes(query)
      || student.name.toLocaleLowerCase().includes(query);
    return matchesQuery && (!grade || results.grade === grade) && (!status || results.status === status);
  });

  const sortBy = elements.sortBy.value;
  visible.sort((first, second) => {
    if (sortBy === "average") return calculateResults(second).average - calculateResults(first).average;
    if (sortBy === "grade") {
      return GRADE_ORDER.indexOf(calculateResults(first).grade) - GRADE_ORDER.indexOf(calculateResults(second).grade)
        || first.name.localeCompare(second.name);
    }
    return first.name.localeCompare(second.name);
  });
  return visible;
}

function renderDashboard() {
  const passed = students.filter((student) => calculateResults(student).status === "Pass").length;
  const averages = students.map((student) => ({ student, average: calculateResults(student).average }));
  const classAverage = students.length
    ? averages.reduce((sum, item) => sum + item.average, 0) / students.length
    : null;
  const highest = averages.reduce((best, item) => !best || item.average > best.average ? item : best, null);

  document.querySelector("#total-students").textContent = String(students.length);
  document.querySelector("#passed-students").textContent = String(passed);
  document.querySelector("#failed-students").textContent = String(students.length - passed);
  document.querySelector("#class-average").innerHTML = classAverage === null
    ? "—<span class=\"value-unit\">%</span>"
    : `${classAverage.toFixed(2)}<span class="value-unit">%</span>`;
  document.querySelector("#highest-average").innerHTML = highest
    ? `${highest.average.toFixed(2)}<span class="value-unit">%</span>`
    : "—<span class=\"value-unit\">%</span>";
  document.querySelector("#highest-student").textContent = highest ? highest.student.name : "Top performer";
}

function render() {
  const visibleStudents = getVisibleStudents();
  elements.rows.replaceChildren(...visibleStudents.map(renderStudent));
  elements.rosterCount.textContent = String(students.length);
  elements.resultsCount.textContent = students.length === 0
    ? "Showing 0 students"
    : `Showing ${visibleStudents.length} of ${students.length} students`;
  elements.clearAll.disabled = students.length === 0;
  elements.emptyState.hidden = visibleStudents.length > 0;

  if (students.length === 0) {
    elements.emptyTitle.textContent = "Your class list starts here";
    elements.emptyDescription.textContent = "Add a student to see grades and class progress.";
  } else {
    elements.emptyTitle.textContent = "No students match";
    elements.emptyDescription.textContent = "Try another search or adjust your filters.";
  }
  renderDashboard();
}

function resetForm() {
  elements.form.reset();
  clearFieldErrors();
  editingId = null;
  elements.formTitle.textContent = "Add a student";
  elements.submitButton.innerHTML = 'Add student <span aria-hidden="true">→</span>';
  elements.cancelEdit.hidden = true;
}

function startEditing(student) {
  editingId = student.id;
  elements.form.elements.namedItem("studentId").value = student.id;
  elements.form.elements.namedItem("name").value = student.name;
  elements.form.elements.namedItem("email").value = student.email;
  SUBJECTS.forEach((subject) => {
    elements.form.elements.namedItem(subject).value = String(student[subject]);
  });
  clearFieldErrors();
  clearNotice();
  elements.formTitle.textContent = "Edit student";
  elements.submitButton.innerHTML = 'Save changes <span aria-hidden="true">→</span>';
  elements.cancelEdit.hidden = false;
  document.querySelector("#student-id").focus();
}

function handleSubmit(event) {
  event.preventDefault();
  clearNotice();
  clearFieldErrors();
  const student = validateForm(new FormData(elements.form));
  if (!student) {
    const firstInvalid = elements.form.querySelector('[aria-invalid="true"]');
    firstInvalid?.focus();
    return;
  }

  const wasEditing = editingId !== null;
  const nextStudents = wasEditing
    ? students.map((existing) => existing.id === editingId ? student : existing)
    : [...students, student];
  if (saveStudents(nextStudents)) {
    resetForm();
    render();
    showNotice(wasEditing ? "Student record updated." : "Student added successfully.", "success");
  }
}

function handleRosterAction(event) {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const student = students.find((item) => item.id === button.dataset.studentId);
  if (!student) return;

  if (button.dataset.action === "edit") {
    startEditing(student);
    return;
  }

  if (window.confirm(`Delete ${student.name} (${student.id})? This cannot be undone.`)) {
    const nextStudents = students.filter((item) => item.id !== student.id);
    if (saveStudents(nextStudents)) {
      if (editingId === student.id) resetForm();
      render();
      showNotice("Student record deleted.", "success");
    }
  }
}

function handleClearAll() {
  if (students.length === 0) return;
  if (window.confirm(`Delete all ${students.length} student records? This cannot be undone.`)) {
    if (saveStudents([])) {
      resetForm();
      render();
      showNotice("All student records cleared.", "success");
    }
  }
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const isDark = theme === "dark";
  elements.themeToggle.setAttribute("aria-pressed", String(isDark));
  elements.themeToggle.setAttribute("aria-label", `Switch to ${isDark ? "light" : "dark"} theme`);
  elements.themeToggle.querySelector(".theme-icon").textContent = isDark ? "☀" : "☾";
  elements.themeToggle.querySelector(".theme-label").textContent = isDark ? "Light mode" : "Dark mode";
}

function initializeTheme() {
  let savedTheme;
  try {
    savedTheme = localStorage.getItem(THEME_KEY);
  } catch (error) {
    savedTheme = null;
  }
  applyTheme(savedTheme === "dark" ? "dark" : "light");
}

elements.form.addEventListener("submit", handleSubmit);
elements.form.addEventListener("input", (event) => {
  if (event.target.name) setFieldError(event.target.name, "");
});
elements.cancelEdit.addEventListener("click", resetForm);
elements.rows.addEventListener("click", handleRosterAction);
elements.clearAll.addEventListener("click", handleClearAll);
[elements.search, elements.gradeFilter, elements.statusFilter, elements.sortBy]
  .forEach((control) => control.addEventListener("input", render));
elements.themeToggle.addEventListener("click", () => {
  const nextTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(nextTheme);
  try {
    localStorage.setItem(THEME_KEY, nextTheme);
  } catch (error) {
    showNotice("Theme changed, but your browser could not save this preference.", "error");
  }
});

initializeTheme();
render();
