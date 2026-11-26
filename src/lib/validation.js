export function validateRegistration({ fullName, email, matricNumber = '', lecturerCode = '', password, confirmPassword }, lecturer = false) {
  if (fullName.trim().length < 2 || fullName.trim().length > 100) return 'Enter your full name (2–100 characters).';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return 'Enter a valid email address.';
  if (lecturer) {
    if (!/^\d{6}$/.test(lecturerCode.trim())) return 'Enter your six-digit lecturer access code.';
  } else if (!/^[A-Za-z0-9/._-]{5,30}$/.test(matricNumber.trim())) return 'Enter a matriculation number of 5–30 letters, numbers, slashes, dots, underscores, or hyphens.';
  if (password.length < 12) return 'Use a password with at least 12 characters.';
  if (password !== confirmPassword) return 'Your passwords do not match.';
  return null;
}

export function validateCourse({ courseCode, courseTitle, description = '', semester = '' }) {
  const code = courseCode.trim().replace(/\s+/g, ' ');
  if (code.length < 2 || code.length > 30) return 'Enter a course code of 2–30 characters.';
  if (courseTitle.trim().length < 2 || courseTitle.trim().length > 200) return 'Enter a course title of 2–200 characters.';
  if (description.trim().length > 2000) return 'Keep the description within 2,000 characters.';
  if (semester.trim().length > 100) return 'Keep the semester within 100 characters.';
  return null;
}

export function friendlyError(error) {
  const message = error?.message ?? '';
  if (/schema cache|could not find.*(?:function|table)/i.test(message)) return 'This feature is not available yet. Please try again after setup is complete.';
  if (/invalid login credentials/i.test(message)) return 'The email or password is incorrect. Please try again.';
  if (/email not confirmed/i.test(message)) return 'Check your email and confirm your account before signing in.';
  if (/fetch|network/i.test(message)) return 'We could not connect. Check your internet connection and try again.';
  if (/rate limit|too many/i.test(message)) return 'Too many attempts. Please wait a moment and try again.';
  if (/database error saving new user|duplicate key|23505/i.test(message)) return 'We could not create your account. Check your details; your matriculation number may already be registered.';
  return message || 'Something went wrong. Please try again.';
}
