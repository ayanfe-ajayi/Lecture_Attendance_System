import { percentageLabel } from '../lib/report-utils.js';

export function ReportStats({ totals }) {
  return <div className="report-stats" aria-label="Completed attendance totals">
    {[['Eligible sessions', totals.eligible_sessions], ['Present', totals.present], ['Absent', totals.absent], ['Attendance', percentageLabel(totals.percentage)]].map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}
  </div>;
}
