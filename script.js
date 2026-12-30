"use strict";

const LEGACY_STORAGE_KEY = "student-grade-manager.students.v1";
const THEME_KEY = "student-grade-manager.theme.v1";
const SUBJECTS = ["mathematics", "science", "english"];
const GRADE_ORDER = ["A+", "A", "B", "C", "D", "F"];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const elements = {
  authScreen: document.querySelector("#auth-screen"),
  authForm: document.querySelector("#auth-form"),
  authEmail: document.querySelector("#auth-email"),
  authPassword: document.querySelector("#auth-password"),
  authTitle: document.querySelector("#auth-title"),
  authHint: document.querySelector("#auth-hint"),
  authError: document.querySelector("#auth-error"),
  authSubmit: document.querySelector("#auth-submit"),
  authSwitch: document.querySelector("#auth-switch"),
  appShell: document.querySelector("#app-shell"),
  accountEmail: document.querySelector("#account-email"),
  signOut: document.querySelector("#sign-out"),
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
let students = [];
let authMode = "login";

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

async function api(url, options = {}) {
  let response;
  try {
    response = await fetch(url, {
      credentials: "same-origin",
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...options.headers,
      },
    });
  } catch (error) {
    throw new Error("Could not reach the application server. Check your connection and try again.");
  }

  if (response.status === 204) return null;
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(result?.error || `Request failed (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return result;
}

function showAuthError(message) {
  elements.authError.textContent = message;
  elements.authError.hidden = !message;
}

function setAuthMode(mode) {
  authMode = mode;
  const isRegister = mode === "register";
  elements.authTitle.textContent = isRegister ? "Create your account" : "Sign in to your gradebook";
  elements.authPassword.autocomplete = isRegister ? "new-password" : "current-password";
  elements.authHint.hidden = !isRegister;
  elements.authSubmit.textContent = isRegister ? "Create account" : "Sign in";
  elements.authSwitch.textContent = isRegister ? "Already have an account? Sign in" : "Create an account";
  showAuthError("");
}

function validLegacyStudent(student) {
  return student !== null
    && typeof student === "object"
    && !Array.isArray(student)
    && typeof student.id === "string"
    && student.id.trim() !== ""
    && student.id.length <= 40
    && typeof student.name === "string"
    && student.name.trim() !== ""
    && student.name.length <= 100
    && typeof student.email === "string"
    && student.email.length <= 254
    && EMAIL_PATTERN.test(student.email)
    && SUBJECTS.every((subject) => typeof student[subject] === "number"
      && Number.isFinite(student[subject])
      && student[subject] >= 0
      && student[subject] <= 100);
}

function getLegacyStudents() {
  let storedData;
  try {
    storedData = localStorage.getItem(LEGACY_STORAGE_KEY);
  } catch (error) {
    return undefined;
  }
  if (storedData === null) return undefined;
  try {
    const parsed = JSON.parse(storedData);
    if (!Array.isArray(parsed)) return [];
    const seenIds = new Set();
    return parsed.filter((student) => {
      if (!validLegacyStudent(student)) return false;
      const normalizedId = student.id.trim().toLocaleLowerCase();
      if (seenIds.has(normalizedId)) return false;
      seenIds.add(normalizedId);
      return true;
    });
  } catch (error) {
    showAuthError("Your saved browser records could not be read, but you can still create an account.");
    return [];
  }
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  const submittedMode = authMode;
  showAuthError("");
  elements.authSubmit.disabled = true;
  elements.authSwitch.disabled = true;
  try {
    const body = {
      email: elements.authEmail.value.trim(),
      password: elements.authPassword.value,
    };
    if (submittedMode === "register") {
      const legacyStudents = getLegacyStudents();
      if (legacyStudents && legacyStudents.length > 500) {
        throw new Error("This browser has more than 500 saved records. Export the roster before creating an account.");
      }
      if (legacyStudents !== undefined) body.legacyStudents = legacyStudents;
    }
    const endpoint = submittedMode === "register" ? "/api/auth/register" : "/api/auth/login";
    const result = await api(endpoint, { method: "POST", body: JSON.stringify(body) });
    elements.accountEmail.textContent = result.user.email;
    elements.authScreen.hidden = true;
    elements.appShell.hidden = false;
    elements.authForm.reset();
    const rosterLoaded = await loadStudents();
    if (!rosterLoaded) return;
    if (submittedMode === "register" && body.legacyStudents !== undefined) {
      try {
        localStorage.removeItem(LEGACY_STORAGE_KEY);
        showNotice("Account created. Your saved browser roster was moved to your account.", "success");
      } catch (error) {
        showNotice("Your roster is saved to your account, but the old browser copy could not be removed.", "error");
      }
    } else if (submittedMode === "register") {
      showNotice("Account created. The fictional sample class is ready.", "success");
    }
  } catch (error) {
    showAuthError(error.message);
  } finally {
    elements.authSubmit.disabled = false;
    elements.authSwitch.disabled = false;
  }
}

async function initializeAuth() {
  try {
    const result = await api("/api/auth/me");
    elements.accountEmail.textContent = result.user.email;
    elements.authScreen.hidden = true;
    elements.appShell.hidden = false;
    await loadStudents();
  } catch (error) {
    if (error.status === 401) {
      elements.authScreen.hidden = false;
      elements.appShell.hidden = true;
    } else {
      showAuthError(`${error.message} The application may still be starting up.`);
    }
  }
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
  const studentId = String(formData.get("studentId") || "").trim();
  const name = String(formData.get("name") || "").trim();
  const email = String(formData.get("email") || "").trim();

  if (!studentId) errors.studentId = "Student ID is required.";
  else if (students.some((student) => student.id.toLocaleLowerCase() === studentId.toLocaleLowerCase()
    && student.id.toLocaleLowerCase() !== editingId?.toLocaleLowerCase())) {
    errors.studentId = "This student ID is already in use.";
  }

  if (!name) errors.name = "Full name is required.";
  if (!email) errors.email = "Email address is required.";
  else if (email.length > 254 || !EMAIL_PATTERN.test(email)) errors.email = "Enter a valid email address.";

  const marks = {};
  SUBJECTS.forEach((subject) => {
    const rawValue = String(formData.get(subject) || "").trim();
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

async function loadStudents() {
  try {
    const result = await api("/api/students");
    students = result.students;
    render();
    return true;
  } catch (error) {
    if (error.status === 401) {
      elements.appShell.hidden = true;
      elements.authScreen.hidden = false;
      showAuthError("Your session expired. Sign in again.");
      return false;
    }
    showNotice(error.message, "error", false);
    return false;
  }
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

async function handleSubmit(event) {
  event.preventDefault();
  clearNotice();
  clearFieldErrors();
  const student = validateForm(new FormData(elements.form));
  if (!student) {
    elements.form.querySelector('[aria-invalid="true"]')?.focus();
    return;
  }

  const wasEditing = editingId !== null;
  elements.submitButton.disabled = true;
  try {
    const url = wasEditing ? `/api/students/${encodeURIComponent(editingId)}` : "/api/students";
    const result = await api(url, {
      method: wasEditing ? "PUT" : "POST",
      body: JSON.stringify(student),
    });
    students = wasEditing
      ? students.map((existing) => existing.id === editingId ? result.student : existing)
      : [...students, result.student];
    resetForm();
    render();
    showNotice(wasEditing ? "Student record updated." : "Student added successfully.", "success");
  } catch (error) {
    showNotice(error.message, "error");
  } finally {
    elements.submitButton.disabled = false;
  }
}

async function handleRosterAction(event) {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const student = students.find((item) => item.id === button.dataset.studentId);
  if (!student) return;

  if (button.dataset.action === "edit") {
    startEditing(student);
    return;
  }

  if (!window.confirm(`Delete ${student.name} (${student.id})? This cannot be undone.`)) return;
  try {
    await api(`/api/students/${encodeURIComponent(student.id)}`, { method: "DELETE" });
    students = students.filter((item) => item.id !== student.id);
    if (editingId === student.id) resetForm();
    render();
    showNotice("Student record deleted.", "success");
  } catch (error) {
    showNotice(error.message, "error");
  }
}

async function handleClearAll() {
  if (students.length === 0) return;
  if (!window.confirm(`Delete all ${students.length} student records? This cannot be undone.`)) return;
  try {
    await api("/api/students", { method: "DELETE" });
    students = [];
    resetForm();
    render();
    showNotice("All student records cleared.", "success");
  } catch (error) {
    showNotice(error.message, "error");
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

elements.authForm.addEventListener("submit", handleAuthSubmit);
elements.authSwitch.addEventListener("click", () => {
  setAuthMode(authMode === "login" ? "register" : "login");
});
elements.form.addEventListener("submit", handleSubmit);
elements.form.addEventListener("input", (event) => {
  if (event.target.name) setFieldError(event.target.name, "");
});
elements.cancelEdit.addEventListener("click", resetForm);
elements.rows.addEventListener("click", handleRosterAction);
elements.clearAll.addEventListener("click", handleClearAll);
[elements.search, elements.gradeFilter, elements.statusFilter, elements.sortBy]
  .forEach((control) => control.addEventListener("input", render));
elements.signOut.addEventListener("click", async () => {
  try {
    await api("/api/auth/logout", { method: "POST" });
    students = [];
    resetForm();
    elements.appShell.hidden = true;
    elements.authScreen.hidden = false;
    setAuthMode("login");
  } catch (error) {
    showNotice(error.message, "error");
  }
});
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
setAuthMode("login");
initializeAuth();
