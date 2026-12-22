// A question in the app's own window. Answers true or false.
export function ask(text, yes = 'Yes', no = 'Cancel') {
  const box = document.createElement('dialog'), p = document.createElement('p'), form = document.createElement('form');
  form.method = 'dialog'; form.className = 'acts'; p.textContent = text;
  for (const [label, value, cls] of [[no, '', 'btn quiet'], [yes, 'yes', 'btn']]) form.append(Object.assign(document.createElement('button'), { textContent: label, value, className: cls }));
  box.append(p, form); document.body.append(box); box.showModal();
  return new Promise((ok) => box.addEventListener('close', () => { box.remove(); ok(box.returnValue === 'yes'); }));
}
