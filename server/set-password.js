'use strict';
// Emergency password reset from the server machine (e.g. if the admin forgets the password).
// Usage:  npm run set-password -- <username> <new-password>
const { get, run } = require('./db');
const { hashPassword } = require('./lib');

const [username, password] = process.argv.slice(2);
if (!username || !password) {
  console.log('الاستخدام:  npm run set-password -- <اسم_المستخدم> <كلمة_المرور_الجديدة>');
  console.log('مثال:      npm run set-password -- admin MyNewPass2026');
  process.exit(1);
}
if (password.length < 8) {
  console.error('✖ كلمة المرور يجب أن تكون 8 أحرف على الأقل');
  process.exit(1);
}
const user = get('SELECT id, name, role FROM users WHERE username = ?', username);
if (!user) {
  console.error(`✖ لا يوجد مستخدم باسم "${username}"`);
  process.exit(1);
}
run('UPDATE users SET password_hash = ?, must_change_password = 0, active = 1 WHERE id = ?', hashPassword(password), user.id);
run('DELETE FROM sessions WHERE user_id = ?', user.id);
console.log(`✔ تم تغيير كلمة مرور "${user.name}" (${username}) وتفعيل الحساب.`);
