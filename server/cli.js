#!/usr/bin/env node
/**
 * Small admin CLI.
 *   node server/cli.js set-password <password>
 *   node server/cli.js reset-2fa
 *   node server/cli.js clear-throttle
 *   node server/cli.js info
 */
import { db, getSetting, setSetting, delSetting } from './db.js';
import * as auth from './auth.js';
import * as fsvc from './fs-service.js';

const [, , cmd, arg] = process.argv;

if (cmd === 'set-password') {
  if (!arg) { console.error('Usage: cli.js set-password <password>'); process.exit(1); }
  auth.validatePasswordStrength(arg);
  setSetting('password_hash', auth.hashPassword(arg));
  setSetting('password_changed_at', String(Date.now()));
  auth.destroyAllSessions();
  console.log('Password updated. All sessions revoked.');
} else if (cmd === 'reset-2fa') {
  delSetting('totp_enabled');
  delSetting('totp_secret');
  delSetting('totp_last_step');
  delSetting('recovery_codes');
  delSetting('totp_pending');
  console.log('2FA disabled.');
} else if (cmd === 'clear-throttle') {
  const r = db.prepare('DELETE FROM login_failures').run();
  console.log(`Login throttle cleared (${r.changes} catatan kegagalan dihapus).`);
} else if (cmd === 'info') {
  auth.ensureInitialPassword();
  fsvc.storageStats().then((s) => {
    console.log(JSON.stringify({
      passwordSet: !!getSetting('password_hash'),
      totpEnabled: auth.isTotpEnabled(),
      ...s,
    }, null, 2));
  });
} else {
  console.log('Commands: set-password <pw>, reset-2fa, clear-throttle, info');
}
