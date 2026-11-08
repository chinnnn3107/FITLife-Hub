/**
 * Form helpers that pair with css/components/form.css.
 *
 *   const data = serializeForm(form);
 *   clearFieldErrors(form);
 *   setLoading(submitBtn, true);
 *   try { await api.post('/members', { body: data }); }
 *   catch (err) { showError(err, { form }); }       // fills field errors
 *   finally { setLoading(submitBtn, false); }
 */

/** Form -> plain object. Checkboxes become booleans; empty strings stay ''. */
export function serializeForm(form) {
  const data = {};
  Array.from(form.elements).forEach((input) => {
    if (!input.name || input.disabled) return;
    if (input.type === 'checkbox') data[input.name] = input.checked;
    else if (input.type === 'radio') {
      if (input.checked) data[input.name] = input.value;
    } else if (input.type === 'number') data[input.name] = input.value === '' ? null : Number(input.value);
    else data[input.name] = input.value.trim();
  });
  return data;
}

function fieldFor(form, name) {
  const input = form.elements.namedItem(name);
  const node = input instanceof RadioNodeList ? input[0] : input;
  return node ? { input: node, field: node.closest('.field') } : null;
}

/**
 * Mark fields invalid from a list of { field, message } (the API's
 * `error.details`). Returns the details that matched no input, so the
 * caller can show them elsewhere.
 */
export function showFieldErrors(form, details = []) {
  const unmatched = [];
  let first = null;
  details.forEach(({ field, message }) => {
    const found = field ? fieldFor(form, field) : null;
    if (!found?.field) {
      unmatched.push({ field, message });
      return;
    }
    found.field.classList.add('is-invalid');
    found.input.setAttribute('aria-invalid', 'true');
    let errorEl = found.field.querySelector('.field__error');
    if (!errorEl) {
      errorEl = document.createElement('p');
      errorEl.className = 'field__error';
      found.field.append(errorEl);
    }
    if (!errorEl.id) errorEl.id = `${found.input.id || field}-error`;
    errorEl.textContent = message;
    found.input.setAttribute('aria-describedby', errorEl.id);
    first = first || found.input;
  });
  first?.focus();
  return unmatched;
}

export function clearFieldErrors(form) {
  form.querySelectorAll('.field.is-invalid').forEach((field) => field.classList.remove('is-invalid'));
  form.querySelectorAll('[aria-invalid]').forEach((input) => input.removeAttribute('aria-invalid'));
  form.querySelectorAll('.field__error').forEach((p) => {
    p.textContent = '';
  });
}

/** Clear a field's error as soon as the user edits it. Call once per form. */
export function clearErrorOnInput(form) {
  form.addEventListener('input', (event) => {
    const field = event.target.closest('.field.is-invalid');
    if (!field) return;
    field.classList.remove('is-invalid');
    event.target.removeAttribute('aria-invalid');
    const errorEl = field.querySelector('.field__error');
    if (errorEl) errorEl.textContent = '';
  });
}

/** Spinner + disabled on a button while a request runs. */
export function setLoading(button, loading) {
  if (!button) return;
  button.classList.toggle('is-loading', loading);
  button.toggleAttribute('aria-busy', loading);
  button.disabled = loading;
}
