/* MediCore HMS — dashboard page logic. Shared helpers (switchTab, initials, theme, sidebar) come from js/shared.js */
(function () {
  // "Mark all read" — dims the system alerts and clears the bell badge
  const markAll = Array.from(document.querySelectorAll('.card-link'))
    .find((el) => el.textContent.trim().toLowerCase() === 'mark all read');
  const bellBadge = document.querySelector('.tbtn .ti-bell')?.parentElement.querySelector('span');

  if (markAll) {
    markAll.addEventListener('click', function () {
      document.querySelectorAll('.alert-item').forEach((el) => { el.style.opacity = '.45'; });
      if (bellBadge) bellBadge.style.display = 'none';
      markAll.textContent = 'All read';
      markAll.style.cursor = 'default';
    });
  }

  // "Export" — downloads the Recent Admissions table as CSV
  const exportBtn = Array.from(document.querySelectorAll('.tbtn'))
    .find((b) => b.querySelector('.ti-download'));
  if (exportBtn) {
    exportBtn.addEventListener('click', function () {
      const table = document.querySelector('.bottom-grid table');
      if (!table) return;
      const csv = Array.from(table.rows)
        .map((tr) => Array.from(tr.cells).map((c) => '"' + c.textContent.trim().replace(/"/g, '""') + '"').join(','))
        .join('\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = 'recent-admissions.csv';
      a.click();
      URL.revokeObjectURL(a.href);
    });
  }
})();
