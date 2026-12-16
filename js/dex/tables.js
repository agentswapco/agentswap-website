/* Column sorting and row expansion for the dashboard tables.
 * Exports: bindTables. Dependencies: DOM. */
// @ts-check

/** Numbers sort by their raw value, names by their text. @param {HTMLTableRowElement} row @param {number} column */
function key(row, column) {
  const cell = row.cells[column];
  return cell.dataset.value === undefined ? cell.textContent ?? '' : Number(cell.dataset.value);
}

/** Numbers start with the largest, names with A. @param {HTMLTableCellElement} header */
function sortBy(header) {
  const table = /** @type {HTMLTableElement} */ (header.closest('table'));
  const body = table.tBodies[0];
  const column = header.cellIndex;
  const rows = [...body.rows];
  const numeric = rows[0]?.cells[column].dataset.value !== undefined;
  const current = header.getAttribute('aria-sort');
  const descending = current ? current === 'ascending' : numeric;
  for (const other of header.parentElement?.children ?? []) other.removeAttribute('aria-sort');
  header.setAttribute('aria-sort', descending ? 'descending' : 'ascending');
  rows.sort((left, right) => {
    const [a, b] = [key(left, column), key(right, column)];
    const order = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b));
    return descending ? -order : order;
  });
  body.append(...rows);
}

export function bindTables() {
  for (const button of document.querySelectorAll('button[data-sort]')) {
    button.addEventListener('click', () => sortBy(/** @type {HTMLTableCellElement} */ (button.closest('th'))));
  }
  for (const button of document.querySelectorAll('button.more')) {
    const table = document.getElementById(button.getAttribute('aria-controls') ?? '');
    const closed = button.textContent;
    button.addEventListener('click', () => {
      const collapsed = table?.classList.toggle('collapsed') ?? true;
      button.setAttribute('aria-expanded', String(!collapsed));
      button.textContent = collapsed ? closed : button.getAttribute('data-less');
    });
  }
}
