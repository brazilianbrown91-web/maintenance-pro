'use strict';
// Wipes ALL data and starts fresh with only the default admin account.
// NOTE: does not require ./db on purpose — opening the DB would lock the file on Windows.
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'maintenance.db');

if (!process.argv.includes('--yes')) {
  console.log('⚠ هذا الأمر يحذف جميع بيانات النظام نهائياً.');
  console.log('  أوقف الخادم أولاً، ثم للتأكيد شغّل:  npm run reset -- --yes');
  process.exit(0);
}
try {
  for (const f of [DB_FILE, DB_FILE + '-wal', DB_FILE + '-shm']) {
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
} catch (err) {
  console.error('✖ تعذر حذف قاعدة البيانات — تأكد من إيقاف الخادم أولاً.', err.code || '');
  process.exit(1);
}
const up = process.env.UPLOAD_DIR || (process.env.DATA_DIR ? path.join(DATA_DIR, 'uploads') : path.join(__dirname, '..', 'uploads'));
for (const f of fs.existsSync(up) ? fs.readdirSync(up) : []) {
  if (f !== '.gitkeep') fs.unlinkSync(path.join(up, f));
}
console.log('✔ تم مسح البيانات. شغّل npm start لإنشاء حساب المدير الافتراضي (admin / admin123).');
