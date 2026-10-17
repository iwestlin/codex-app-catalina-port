#!/usr/bin/env node
/*
 * In-place, same-length byte patch of the official app.asar.
 *
 * Replaces the Owl-shell guard in .vite/build/bootstrap-*.js:
 *
 *   OLD: if(process.versions.electron!=null&&typeof y.app.showTaskManager!==`function`)throw Error(`Codex requires the Owl app shell; stock Electron is no longer supported.`);
 *   NEW: y.app.showTaskManager||(y.app.showTaskManager=()=>{});  (padded with a comment)
 *
 * Same length => no need to repack the ~580 MB asar.
 *
 * NOTE: this patch is OPTIONAL when you use owl-shim.js, because the shim already
 * defines app.showTaskManager (so the original guard evaluates to false anyway).
 *
 * Usage: node patch-asar.js <path/app.asar> [old.bin] [new.bin]
 */
const fs = require('fs');
const path = require('path');

const asarPath = process.argv[2];
if (!asarPath) {
  console.error('usage: node patch-asar.js <app.asar> [old.bin] [new.bin]');
  process.exit(2);
}
const dir = path.join(__dirname, '..', 'patches');
const oldB = fs.readFileSync(process.argv[3] || path.join(dir, 'bootstrap.old.bin'));
const newB = fs.readFileSync(process.argv[4] || path.join(dir, 'bootstrap.new.bin'));

if (oldB.length !== newB.length) {
  throw new Error(`patch length mismatch: ${oldB.length} != ${newB.length}`);
}

const buf = fs.readFileSync(asarPath);
const at = buf.indexOf(oldB);
if (at < 0) {
  console.error('target not found — already patched, or wrong app.asar version.');
  process.exit(1);
}
newB.copy(buf, at);
fs.writeFileSync(asarPath, buf);
console.log(`patched ${asarPath} at offset ${at}`);
