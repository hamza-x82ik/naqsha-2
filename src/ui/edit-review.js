/* Review step for AI edits: lists every proposed change. Nothing is applied until the
   user chooses "Apply changes". */

import { TYPE_LABELS } from '../config';
import { sizeText } from '../rules/compare-layouts';
import { dom } from './dom';

function addGroup(title, kind, entries) {
  if (!entries.length) return;
  const heading = document.createElement('h3');
  heading.textContent = `${title} (${entries.length})`;
  const list = document.createElement('ul');
  list.className = `review-list review-${kind}`;
  entries.forEach(([name, details]) => {
    const item = document.createElement('li');
    const strong = document.createElement('strong');
    strong.textContent = name;
    item.append(strong);
    details.forEach((text) => {
      const line = document.createElement('span');
      line.textContent = text;
      item.append(line);
    });
    list.append(item);
  });
  dom.reviewChanges.append(heading, list);
}

const summary = (r) => [`${TYPE_LABELS[r.type]} · ${sizeText(r)}`];

/** Shows the proposal. Resolves to true only if the user chooses "Apply changes". */
export function reviewEdit(changes, issues, note) {
  dom.reviewChanges.replaceChildren();
  addGroup('Removed', 'removed', changes.removed.map((r) => [r.name, summary(r)]));
  addGroup('Added', 'added', changes.added.map((r) => [r.name, summary(r)]));
  addGroup('Changed', 'changed', changes.changed.map((c) => [c.after.name, c.details]));
  addGroup('Problems in the proposed layout', 'issues', issues.map((text) => [text, []]));
  dom.reviewUnchanged.textContent = `${changes.unchanged} room(s) stay exactly the same.${note}`;

  const dialog = dom.reviewDialog;
  dialog.returnValue = '';
  if (document.pointerLockElement) document.exitPointerLock();
  dialog.showModal();
  dialog.querySelector('.modal-card').scrollTop = 0;
  dom.reviewKeepBtn.focus(); // the safe choice is the default
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'apply'), { once: true });
  });
}
