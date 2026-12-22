document.addEventListener('submit', (e) => {
  const m = e.submitter?.dataset.confirm;
  if (m && !confirm(m)) e.preventDefault();
});
document.addEventListener('change', (e) => {
  if (e.target.matches('[data-go]')) e.target.form.submit();
  if (e.target.name === 'all') document.querySelectorAll('input[name=q]').forEach((b) => { b.checked = e.target.checked; });
});
