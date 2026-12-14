// Building blocks for input forms in the host view.
//
// Meant for games in which the host types in content (e.g. points per team,
// or answers written on paper cards). The core only provides general building
// blocks here, no finished form.
//
//   import { textField, numberField, rowsEditor } from '@core/forms.js';
//
// Rules these building blocks follow (and that a game should follow too):
//  - The game builds the form ONCE in mountHost() and only updates it in
//    update() via `set()`. Fields that are being typed into are never
//    overwritten by `set()`, so a state change never costs any input.
//  - Space, Z etc. do nothing while an input field has the focus (the core
//    handles that). Ctrl+Z also stays the field's normal undo.
//  - Typed drafts that have not been submitted are kept in the browser
//    (localStorage). A reload or a window crash does not lose them.
//    The draft stays until the game calls `clear()`, ideally only once the
//    state shows that the server accepted the input. If the server rejects
//    it (api.fail), nothing is lost.
//  - What the host submits goes to the server as a normal action. There it is
//    checked with api.cleanText / api.cleanInt and saved, so saving, restoring
//    and undo work like for everything else.
import { h } from './dom.js';

const DRAFT_PREFIX = 'qn-draft:';

function readDraft(key) {
  if (!key) return null;
  try {
    return JSON.parse(localStorage.getItem(DRAFT_PREFIX + key));
  } catch {
    return null;
  }
}
function writeDraft(key, value) {
  if (!key) return;
  try {
    if (value == null) localStorage.removeItem(DRAFT_PREFIX + key);
    else localStorage.setItem(DRAFT_PREFIX + key, JSON.stringify(value));
  } catch {
    // Storage blocked → carry on without a draft
  }
}

/** Labelled input field. type: 'text' | 'number' */
export function field({ label, type = 'text', value = '', placeholder = '', maxlength, min, max, onInput, onEnter, className = '' }) {
  const input = h('input', {
    type: type === 'number' ? 'number' : 'text',
    value: String(value ?? ''),
    placeholder,
    maxlength: type === 'text' ? (maxlength ?? 200) : null,
    min: type === 'number' ? (min ?? 0) : null,
    max: type === 'number' ? max : null,
    inputmode: type === 'number' ? 'numeric' : null,
    autocomplete: 'off',
    spellcheck: 'false',
    class: 'form-input',
  });
  if (onInput) input.addEventListener('input', () => onInput(input.value));
  if (onEnter) {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        onEnter(input.value);
      }
    });
  }
  const el = h('label', { class: `form-field ${className}`.trim() }, label ? h('span', { class: 'label form-label' }, label) : null, input);
  return {
    el,
    input,
    get: () => input.value,
    /** Set the value, but not while it is being typed into. */
    set(v) {
      if (document.activeElement === input) return;
      const text = String(v ?? '');
      if (input.value !== text) input.value = text;
    },
    focus: () => input.focus(),
  };
}

export const textField = (opts) => field({ ...opts, type: 'text' });
export const numberField = (opts) => field({ ...opts, type: 'number' });

/**
 * Table for typing in rows (one row per paper card).
 *
 *   const editor = rowsEditor({
 *     draftKey: `${ctx.formatId}:answers`,          // optional, saves the draft
 *     columns: [
 *       { key: 'name', label: 'Name / No.', type: 'text', placeholder: 'e.g. 3' },
 *       { key: 'text', label: 'Answer', type: 'text', wide: true },
 *     ],
 *     minRows: 5,
 *     submitLabel: 'Save',
 *     onSubmit(rows) { ctx.send('saveAnswers', { rows }); },   // rows: [{ name, text }, …]
 *   });
 *   root.append(editor.el);
 *
 * Enter jumps to the next field; in the last column of the last row, Enter
 * adds a new row. Completely empty rows are ignored on submit. Number columns
 * return numbers (empty = null).
 */
export function rowsEditor({ columns, draftKey, minRows = 3, submitLabel = 'Save', onSubmit }) {
  const body = h('div', { class: 'rows-body' });
  const rows = []; // [{ el, inputs: { key: input } }]

  const head = h('div', { class: 'rows-row rows-head' }, columns.map((c) => h('span', { class: `label${c.wide ? ' is-wide' : ''}` }, c.label)), h('span'));

  function snapshot() {
    return rows.map((r) => Object.fromEntries(columns.map((c) => [c.key, r.inputs[c.key].value])));
  }
  function save() {
    const data = snapshot();
    const empty = data.every((r) => Object.values(r).every((v) => v === ''));
    writeDraft(draftKey, empty ? null : data);
  }

  function addRow(values = {}) {
    const inputs = {};
    const cells = columns.map((c) => {
      const input = h('input', {
        type: c.type === 'number' ? 'number' : 'text',
        class: `form-input${c.wide ? ' is-wide' : ''}`,
        placeholder: c.placeholder ?? '',
        maxlength: c.type === 'number' ? null : (c.maxlength ?? 200),
        min: c.type === 'number' ? (c.min ?? 0) : null,
        max: c.type === 'number' ? c.max : null,
        inputmode: c.type === 'number' ? 'numeric' : null,
        autocomplete: 'off',
        spellcheck: 'false',
        'aria-label': c.label,
        value: String(values[c.key] ?? ''),
      });
      inputs[c.key] = input;
      input.addEventListener('input', save);
      input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || e.isComposing) return;
        e.preventDefault();
        const flat = rows.flatMap((r) => columns.map((col) => r.inputs[col.key]));
        const next = flat[flat.indexOf(input) + 1];
        if (next) next.focus();
        else {
          addRow();
          rows.at(-1).inputs[columns[0].key].focus();
        }
      });
      return input;
    });
    const remove = h('button', { class: 'btn btn-small', type: 'button', title: 'Remove row', onClick: () => removeRow(row) }, '×');
    const el = h('div', { class: 'rows-row' }, cells, remove);
    const row = { el, inputs };
    rows.push(row);
    body.append(el);
    return row;
  }

  function removeRow(row) {
    if (rows.length <= 1) {
      for (const input of Object.values(row.inputs)) input.value = '';
    } else {
      rows.splice(rows.indexOf(row), 1);
      row.el.remove();
    }
    save();
  }

  function fill(data) {
    rows.length = 0;
    body.replaceChildren();
    for (const values of data) addRow(values);
    while (rows.length < minRows) addRow();
  }

  function submit() {
    const out = [];
    for (const r of rows) {
      const item = {};
      let any = false;
      for (const c of columns) {
        const raw = r.inputs[c.key].value.trim();
        if (raw !== '') any = true;
        item[c.key] = c.type === 'number' ? (raw === '' ? null : Number(raw)) : raw;
      }
      if (any) out.push(item);
    }
    if (out.length === 0) return false;
    onSubmit(out);
    return true;
  }

  const addBtn = h('button', { class: 'btn btn-small', type: 'button', onClick: () => addRow() }, 'Add row');
  const submitBtn = h('button', { class: 'btn btn-primary', type: 'button', onClick: submit }, submitLabel);
  const el = h('div', { class: 'rows-editor' }, head, body, h('div', { class: 'rows-actions' }, addBtn, submitBtn));

  fill(readDraft(draftKey) ?? []);

  return {
    el,
    /** Submit the rows (like the button). Returns false if everything is empty. */
    submit,
    /** Clear the inputs and the saved draft (e.g. after saving successfully). */
    clear() {
      fill([]);
      writeDraft(draftKey, null);
    },
    /** Set rows from outside (e.g. to correct input that was already saved). */
    setRows: (data) => {
      fill(data);
      save();
    },
    get: snapshot,
  };
}
