export function attendanceTotals(summaries) {
  const totals = summaries.reduce((sum, row) => ({
    eligible_sessions: sum.eligible_sessions + Number(row.eligible_sessions),
    present: sum.present + Number(row.present), absent: sum.absent + Number(row.absent),
  }), { eligible_sessions: 0, present: 0, absent: 0 });
  return { ...totals, percentage: totals.eligible_sessions ? Math.round(totals.present / totals.eligible_sessions * 1000) / 10 : null };
}
export const percentageLabel = value => value === null || value === undefined ? '—' : `${Number(value).toFixed(1).replace(/\.0$/, '')}%`;
export const reportTime = value => new Date(value).toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const utcTimestamp = value => value ? new Date(value).toISOString() : '';

// Quote every cell, escape quotes/newlines, and neutralize spreadsheet formulas,
// including formulas hidden behind leading whitespace or control characters.
export function csvContent(headers, rows) {
  const cell = value => {
    let text = String(value ?? '');
    if (/^[\s\u0000-\u001f]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  return '\uFEFF' + [headers, ...rows].map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
}
export function downloadCsv(filename, headers, rows) {
  const url = URL.createObjectURL(new Blob([csvContent(headers, rows)], { type: 'text/csv;charset=utf-8;' }));
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = filename.replace(/[^a-z0-9._-]/gi, '_') + '.csv';
  document.body.appendChild(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
