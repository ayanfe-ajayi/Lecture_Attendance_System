// Preserve published Roman numerals and remove stray trailing separators.
export function formatCourseTitle(title = '') {
  return title.replace(/\s*\|+\s*$/, '').trim();
}

export function formatTeachingPeriod(period = '') {
  return (period ?? '').replace(/\b(?:Rain|Harmattan)\b/gi, '').replace(/^[\s·|,-]+|[\s·|,-]+$/g, '').trim();
}
