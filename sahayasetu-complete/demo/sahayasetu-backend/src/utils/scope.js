const db = require('../db');
// Institution-scoped admins only act on students from their own institution; admins with none are super-admins.
async function adminCanAccessStudent(admin, studentUserId) {
  if (!admin.institution) return true;
  const student = await db.getUserById(studentUserId), profile = await db.getProfileByUserId(studentUserId);
  return (student && student.institution === admin.institution) || (profile && profile.institution === admin.institution);
}
module.exports = { adminCanAccessStudent };
