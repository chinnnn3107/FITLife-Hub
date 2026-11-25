/**
 * pages/member/exercises.html - member page "Thư viện bài tập" of the UI/UX Prototype (exercisesViewBase).
 *   Filters "Nhóm", "Cấp độ" and "Tìm theo tên"; one tile per exercise; "Xem chi tiết" shows the description.
 *   Only logged-in members see the library (EXE-03): the member portal already asks visitors to log in.
 * API (Contract v1.2, Table 26): GET /exercises.
 */
import { mountShell } from '../../layout/shell.js';
import { api } from '../../api/apiClient.js';
import { icon } from '../../components/icons.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'member', active: 'exercises' });

const CATEGORIES = ['GYM', 'YOGA', 'CARDIO', 'STRETCHING'];
const LEVELS = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'];

let exercises = []; // the whole library, filtered on the page

function text(key, params) {
  return t('people.exercises.' + key, params);
}

// "Tất cả" first, then the allowed values.
function fillSelect(select, values, group) {
  select.append(el('option', { value: '' }, text('all')));
  for (const value of values) {
    select.append(el('option', { value: value }, t('people.exercises.' + group + '.' + value)));
  }
}

// "Gym · Beginner"
function tagLine(exercise) {
  return t('people.exercises.categories.' + exercise.category) + ' · ' + t('people.exercises.levels.' + exercise.level);
}

function descriptionOf(exercise) {
  if (exercise.description) {
    return exercise.description;
  }
  return text('noDescription');
}

// "Xem chi tiết": a dialog with the name, the group and level, the description and one "Đóng" button.
function showDetail(exercise) {
  const dialog = el(
    'dialog',
    { class: 'modal', 'aria-labelledby': 'ex-detail-title' },
    el(
      'form',
      { method: 'dialog', class: 'modal__panel' },
      el(
        'header',
        { class: 'modal__header' },
        el('h2', { class: 'modal__title', id: 'ex-detail-title' }, exercise.exerciseName),
        el('button', { class: 'btn btn--ghost btn--icon modal__close', value: 'close', 'aria-label': t('common.close') }, icon('close')),
      ),
      el('div', { class: 'modal__body u-stack' }, el('p', { class: 'u-small' }, tagLine(exercise)), el('p', {}, descriptionOf(exercise))),
      el('footer', { class: 'modal__footer' }, el('button', { class: 'btn btn--primary', value: 'close' }, t('common.close'))),
    ),
  );
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

function tile(exercise) {
  return el(
    'article',
    { class: 'ex-tile' },
    el('span', { class: 'u-label' }, tagLine(exercise)),
    el('h3', {}, exercise.exerciseName),
    el('p', { class: 'u-muted u-small' }, descriptionOf(exercise)),
    el('button', { class: 'btn btn--outline btn--sm', type: 'button', onClick: () => showDetail(exercise) }, text('detail')),
  );
}

// true when the exercise matches the three filters.
function matches(exercise, category, level, search) {
  if (category !== '' && exercise.category !== category) {
    return false;
  }
  if (level !== '' && exercise.level !== level) {
    return false;
  }
  return exercise.exerciseName.toLowerCase().includes(search);
}

function showTiles() {
  const category = document.getElementById('category-select').value;
  const level = document.getElementById('level-select').value;
  const search = document.getElementById('search-input').value.trim().toLowerCase();
  const tiles = [];
  for (const exercise of exercises) {
    if (matches(exercise, category, level, search)) {
      tiles.push(tile(exercise));
    }
  }
  const grid = document.getElementById('tiles');
  if (tiles.length === 0) {
    replaceChildren(grid, el('p', { class: 'u-muted' }, text('noMatch')));
    return;
  }
  replaceChildren(grid, tiles);
}

async function setup() {
  fillSelect(document.getElementById('category-select'), CATEGORIES, 'categories');
  fillSelect(document.getElementById('level-select'), LEVELS, 'levels');
  document.getElementById('category-select').addEventListener('change', showTiles);
  document.getElementById('level-select').addEventListener('change', showTiles);
  document.getElementById('search-input').addEventListener('input', showTiles);
  try {
    // shortcut: one page of 100 exercises; add paging when the library grows past that.
    exercises = await api.get('/exercises', { query: { pageSize: 100 } });
  } catch (err) {
    showError(err);
  }
  showTiles();
}

if (ctx) {
  setup();
}
