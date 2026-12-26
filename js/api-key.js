/* Sends the API key request form and shows the outcome. The typed text stays in place when sending fails.
 * Exports: none; binds the form on load. Dependencies: POST /api/key-request, DOM. */
// @ts-check
const form = /** @type {HTMLFormElement} */ (document.getElementById('key-form'));
const button = /** @type {HTMLButtonElement} */ (form.querySelector('button[type="submit"]'));
const error = /** @type {HTMLElement} */ (document.getElementById('key-error'));
const done = /** @type {HTMLElement} */ (document.getElementById('key-done'));

/** @param {unknown} body @param {string} name @returns {string} */
function textOf(body, name) {
  const value = typeof body === 'object' && body !== null ? /** @type {Record<string, unknown>} */ (body)[name] : null;
  return typeof value === 'string' ? value : '';
}

async function send() {
  const response = await fetch('/api/key-request', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(Object.fromEntries(new FormData(form))),
    signal: AbortSignal.timeout(20_000),
  });
  const body = await response.json().catch(() => null);
  const reference = textOf(body, 'reference');
  if (!response.ok || !reference) throw new Error(textOf(body, 'error') || 'Your request was not sent. Try again in a few minutes.');
  return reference;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  error.textContent = '';
  button.disabled = true;
  button.textContent = 'Sending…';
  try {
    const reference = await send();
    /** @type {HTMLElement} */ (document.getElementById('key-reference')).textContent = reference;
    form.hidden = true;
    done.hidden = false;
    done.focus();
  } catch (reason) {
    const known = reason instanceof Error && reason.constructor === Error;
    error.textContent = known ? reason.message : 'Could not reach the server. Check your connection and try again.';
  } finally {
    button.disabled = false;
    button.textContent = 'Send request';
  }
});
