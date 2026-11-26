export function StudentRoster({ rows }) {
  return <div className="table-scroll"><table className="roster-table"><caption className="sr-only">Course students</caption><thead><tr><th scope="col">Student</th><th scope="col">Added</th></tr></thead><tbody>{rows.map(row => <tr key={row.id}><td><strong>{row.student?.full_name ?? 'Student'}</strong><span>{row.student?.matric_number ?? '—'}</span></td><td><time dateTime={row.approved_at}>{new Date(row.approved_at).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })}</time></td></tr>)}</tbody></table></div>;
}
