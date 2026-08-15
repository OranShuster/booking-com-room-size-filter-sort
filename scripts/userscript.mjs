#!/usr/bin/env node
// Userscript maintenance helper.
//
//   node scripts/userscript.mjs version          -> print the current @version
//   node scripts/userscript.mjs check            -> validate the metadata block + syntax
//   node scripts/userscript.mjs bump [previous]  -> bump the patch version unless it already
//                                                   differs from `previous`; prints the version
//
// Greasy Fork only accepts a synced update when @version increases, so CI bumps it
// automatically whenever a push touched the script without changing the version.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = join(ROOT, 'booking-room-size-filter-sort.user.js');

// Metadata keys that must be present for the script to be usable and for the
// repo to be reachable from a Greasy Fork / Tampermonkey install.
const REQUIRED = [
  'name', 'namespace', 'version', 'description',
  'homepageURL', 'supportURL', 'match', 'grant',
];

const read = () => readFileSync(FILE, 'utf8');

function metadata(src) {
  const block = src.match(/\/\/ ==UserScript==\r?\n([\s\S]*?)\/\/ ==\/UserScript==/);
  if (!block) throw new Error('No ==UserScript== metadata block found');
  const meta = {};
  for (const line of block[1].split(/\r?\n/)) {
    const m = line.match(/^\/\/\s*@(\S+)\s+(.*?)\s*$/);
    if (m) (meta[m[1]] ||= []).push(m[2]);
  }
  return meta;
}

function versionOf(src) {
  const meta = metadata(src);
  if (!meta.version) throw new Error('No @version in the metadata block');
  return meta.version[0];
}

function check() {
  const src = read();
  const meta = metadata(src);
  const errors = [];

  for (const key of REQUIRED) if (!meta[key]) errors.push(`missing @${key}`);

  const version = meta.version?.[0];
  if (version && !/^\d+(\.\d+)*$/.test(version)) {
    errors.push(`@version "${version}" is not a numeric dotted version`);
  }

  // The in-code VERSION constant is shown in the UI and console; keep it honest.
  const constant = src.match(/^\s*const VERSION = '([^']+)';/m)?.[1];
  if (!constant) {
    errors.push('no `const VERSION = ...` found in the script body');
  } else if (constant !== version) {
    errors.push(`@version (${version}) != const VERSION (${constant})`);
  }

  const repo = 'https://github.com/OranShuster/booking-com-room-size-filter-sort';
  if (meta.homepageURL?.[0] !== repo) errors.push(`@homepageURL should be ${repo}`);
  if (meta.supportURL?.[0] !== `${repo}/issues`) errors.push(`@supportURL should be ${repo}/issues`);

  if (errors.length) {
    console.error('Metadata check failed:');
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log(`Metadata OK (v${version})`);
}

function bump(previous) {
  const src = read();
  const current = versionOf(src);

  if (previous && previous !== current) {
    console.error(`Version already changed by hand: ${previous} -> ${current}; not bumping.`);
    console.log(current);
    return;
  }

  const parts = current.split('.').map(Number);
  while (parts.length < 3) parts.push(0);
  parts[parts.length - 1] += 1;
  const next = parts.join('.');

  const updated = src
    .replace(/^(\/\/ @version\s+).*$/m, `$1${next}`)
    .replace(/^(\s*const VERSION = ')[^']+(';)/m, `$1${next}$2`);

  if (updated === src) throw new Error('Failed to rewrite the version');
  writeFileSync(FILE, updated);
  console.error(`Bumped ${current} -> ${next}`);
  console.log(next);
}

const [cmd, arg] = process.argv.slice(2);
switch (cmd) {
  case 'version': console.log(versionOf(read())); break;
  case 'check': check(); break;
  case 'bump': bump(arg); break;
  default:
    console.error('Usage: userscript.mjs <version|check|bump [previous]>');
    process.exit(2);
}
