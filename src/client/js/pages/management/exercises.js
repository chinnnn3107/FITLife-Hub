/**
 * pages/management/exercises.html - tab "Thư viện bài tập" of the UI/UX Prototype (exercisesAdmin), Admin only.
 *   KPI strip: number of exercises, Gym, Yoga · Cardio · Stretching, Advanced.
 *   Card "Thư viện bài tập" (UC 2.52): add, edit and delete exercises; the name is unique (EXE-01).
 * API (Contract v1.2, Table 26): GET/POST /exercises, PATCH/DELETE /exercises/{id}.
 */
import { mountShell } from '../../layout/shell.js';
import { ROLES, PORTALS } from '../../config.js';
import { goTo } from '../../core/paths.js';
import { api } from '../../api/apiClient.js';
import { confirmDialog } from '../../components/modal.js';
import { formDialog } from '../../components/groupSession.js';
import { toast } from '../../components/toast.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { el } from '../../utils/dom.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'management', active: 'exercises' });

// The allowed values (EXE-02, API Contract Table 7).
const CATEGORIES = ['GYM', 'YOGA', 'CARDIO', 'STRETCHING'];
const LEVELS = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'];

let exercises = [];

function text(key, params) {
  return t('people.exercises.' + key, params);
}

// ---------- KPI strip ----------

function countWhere(field, value) {
  let n = 0;
  for (const exercise of exercises) {
    if (exercise[field] === value) {
      n = n + 1;
    }
  }
  return n;
}

function showCounts() {
  document.getElementById('kpi-total').textContent = exercises.length;
  document.getElementById('kpi-gym').textContent = countWhere('category', 'GYM');
  document.getElementById('kpi-others').textContent =
    countWhere('category', 'YOGA') + ' · ' + countWhere('category', 'CARDIO') + ' · ' + countWhere('category', 'STRETCHING');
  document.getElementById('kpi-advanced').textContent = countWhere('level', 'ADVANCED');
}

// ---------- Table ----------

function actionsCell(exercise) {
  return el(
    'div',
    { class: 'u-row' },
    el('button', { class: 'btn btn--outline btn--sm', type: 'button', onClick: () => editExercise(exercise) }, text('edit')),
    el('button', { class: 'btn btn--danger btn--sm', type: 'button', onClick: () => deleteExercise(exercise) }, text('delete')),
  );
}

const columns = [
  { key: 'name', label: text('cols.name'), render: (x) => el('b', {}, x.exerciseName) },
  { key: 'category', label: text('cols.category'), render: (x) => t('people.exercises.categories.' + x.category) },
  { key: 'level', label: text('cols.level'), render: (x) => t('people.exercises.levels.' + x.level) },
  { key: 'description', label: text('cols.description'), render: (x) => x.description || '—' },
  { key: 'actions', label: '', align: 'actions', render: actionsCell },
];

async function loadExercises() {
  const table = document.getElementById('exercises');
  renderTableLoading(table, columns);
  try {
    // shortcut: one page of 100 exercises; add paging when the library grows past that.
    exercises = await api.get('/exercises', { query: { pageSize: 100 } });
  } catch (err) {
    showError(err);
    exercises = [];
  }
  renderTable(table, columns, exercises, { emptyText: text('empty') });
  showCounts();
}

// ---------- Dialogs ----------

function options(values, group) {
  const list = [];
  for (const value of values) {
    list.push({ value: value, label: t('people.exercises.' + group + '.' + value) });
  }
  return list;
}

// "Thêm bài tập" / "Sửa bài tập": the same form. exercise is null for a new one.
async function exerciseForm(exercise) {
  let title = text('addTitle');
  let values = { exerciseName: '', category: 'GYM', level: 'BEGINNER', description: '' };
  if (exercise) {
    title = text('editTitle');
    values = {
      exerciseName: exercise.exerciseName,
      category: exercise.category,
      level: exercise.level,
      description: exercise.description || '',
    };
  }
  return formDialog({
    title: title,
    confirmText: text('save'),
    fields: [
      { name: 'exerciseName', label: text('fields.name'), value: values.exerciseName, required: true, maxlength: 100 },
      { name: 'category', label: text('fields.category'), type: 'select', options: options(CATEGORIES, 'categories'), value: values.category },
      { name: 'level', label: text('fields.level'), type: 'select', options: options(LEVELS, 'levels'), value: values.level },
      { name: 'description', label: text('fields.description'), value: values.description, maxlength: 1000 },
    ],
  });
}

// The body of POST / PATCH. An empty description is sent as null (no description).
function bodyOf(values) {
  let description = null;
  if (values.description !== '') {
    description = values.description;
  }
  return { exerciseName: values.exerciseName, category: values.category, level: values.level, description: description };
}

async function addExercise() {
  const values = await exerciseForm(null);
  if (!values) {
    return;
  }
  try {
    await api.post('/exercises', { body: bodyOf(values) });
    toast.success(text('saved'));
  } catch (err) {
    showError(err);
  }
  await loadExercises();
}

async function editExercise(exercise) {
  const values = await exerciseForm(exercise);
  if (!values) {
    return;
  }
  try {
    await api.patch('/exercises/' + exercise.exerciseId, { body: bodyOf(values) });
    toast.success(text('saved'));
  } catch (err) {
    showError(err);
  }
  await loadExercises();
}

async function deleteExercise(exercise) {
  const ok = await confirmDialog({
    title: text('deleteTitle'),
    message: text('deleteText', { name: exercise.exerciseName }),
    confirmText: text('delete'),
    danger: true,
  });
  if (!ok) {
    return;
  }
  try {
    await api.delete('/exercises/' + exercise.exerciseId);
    toast.success(text('deleted'));
  } catch (err) {
    showError(err);
  }
  await loadExercises();
}

// ---------- Setup ----------

async function setup() {
  // The prototype gives the "Thư viện bài tập" tab to the Admin only.
  if (ctx.user.role !== ROLES.ADMIN) {
    goTo(PORTALS.management.home);
    return;
  }
  document.getElementById('add-btn').addEventListener('click', addExercise);
  await loadExercises();
}

if (ctx) {
  setup();
}
