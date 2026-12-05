// File helpers for the CLI: size-capped reads and config loading. Node-only.
import { readFileSync, statSync, existsSync } from 'node:fs';

/** Refuse files larger than this (bytes). */
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
/** Default config file name looked up in the working directory. */
export const CONFIG_NAME = '.meetingreceiptrc.json';

/**
 * Read a UTF-8 text file with a size cap.
 * @param {string} path
 */
export function readText(path) {
  const st = statSync(path);
  if (!st.isFile()) throw new Error(`${path} is not a file`);
  if (st.size > MAX_FILE_BYTES) throw new Error(`${path} is ${st.size} bytes; the limit is ${MAX_FILE_BYTES}`);
  return readFileSync(path, 'utf8');
}

/**
 * Read stdin fully with a size cap.
 * @returns {Promise<string>}
 */
export async function readStdin() {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > MAX_FILE_BYTES) throw new Error(`stdin exceeds ${MAX_FILE_BYTES} bytes`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * Validate a parsed config object. Unknown keys are ignored; a known key with the wrong
 * type is an error, because a silently ignored rate would quietly change every cost.
 * @param {unknown} raw
 * @param {string} [where]
 */
export function validateConfig(raw, where = 'config') {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`${where} must be a JSON object`);
  const r = /** @type {Record<string, unknown>} */ (raw);
  /** @type {Record<string, any>} */
  const cfg = {};
  const bad = (/** @type {string} */ key, /** @type {string} */ want) => new Error(`${where}: "${key}" must be ${want}`);
  const obj = (/** @type {unknown} */ v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  if (r.rates !== undefined) {
    if (!obj(r.rates)) throw bad('rates', 'an object of role: hourly rate');
    cfg.rates = {};
    for (const [k, v] of Object.entries(/** @type {object} */ (r.rates))) {
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 100000) throw bad(`rates.${k}`, 'a number from 0 to 100000');
      cfg.rates[k] = v;
    }
  }
  if (r.people !== undefined) {
    if (!obj(r.people)) throw bad('people', 'an object of email or name: role');
    cfg.people = {};
    for (const [k, v] of Object.entries(/** @type {object} */ (r.people))) {
      if (typeof v !== 'string') throw bad(`people.${k}`, 'a role name');
      cfg.people[k] = v;
    }
  }
  for (const k of ['defaultRole', 'currency', 'me', 'tz']) {
    if (r[k] === undefined) continue;
    if (typeof r[k] !== 'string') throw bad(k, 'a string');
    cfg[k] = r[k];
  }
  for (const k of ['dayStart', 'dayEnd']) {
    if (r[k] === undefined) continue;
    if (typeof r[k] !== 'string' && typeof r[k] !== 'number') throw bad(k, 'a time like "09:00" or an hour');
    cfg[k] = r[k];
  }
  for (const k of ['domains', 'ignore', 'redactNames']) {
    if (r[k] === undefined) continue;
    if (!Array.isArray(r[k]) || !(/** @type {unknown[]} */ (r[k])).every((x) => typeof x === 'string')) throw bad(k, 'a list of strings');
    cfg[k] = r[k];
  }
  if (r.guessRoles !== undefined) {
    if (typeof r.guessRoles !== 'boolean') throw bad('guessRoles', 'true or false');
    cfg.guessRoles = r.guessRoles;
  }
  for (const k of ['largeMeeting', 'maxCost', 'minYield']) {
    if (r[k] === undefined) continue;
    if (typeof r[k] !== 'number' || !Number.isFinite(r[k]) || /** @type {number} */ (r[k]) < 0) throw bad(k, 'a positive number');
    cfg[k] = r[k];
  }
  return cfg;
}

/**
 * Load a JSON config: explicit path, else ./.meetingreceiptrc.json if present, else {}.
 * @param {string|undefined} path
 */
export function loadConfig(path) {
  const p = path ?? (existsSync(CONFIG_NAME) ? CONFIG_NAME : undefined);
  if (!p) return {};
  let raw;
  try {
    raw = JSON.parse(readText(p));
  } catch (e) {
    throw new Error(`Could not read config ${p}: ${/** @type {Error} */ (e).message}`);
  }
  return validateConfig(raw, `Config ${p}`);
}
