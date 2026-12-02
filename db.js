// db.js — base de données SQLite (intégrée à Node 22, aucune installation).
// Données gardées : comptes, empreintes de tickets + montants, répartitions, cagnottes.
// Jamais gardés : photo du ticket, numéro de ticket en clair, mot de passe en clair.
'use strict';
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'merci-sos.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL UNIQUE,
  pass_hash  TEXT NOT NULL,
  avatar     TEXT NOT NULL DEFAULT 'stylo',
  lang       TEXT NOT NULL DEFAULT 'fr',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS groups (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  code       TEXT NOT NULL UNIQUE,
  owner_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS group_members (
  group_id  INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (group_id, user_id)
);
CREATE TABLE IF NOT EXISTS donations (
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ticket_hash TEXT NOT NULL UNIQUE,          -- empreinte HMAC : un ticket = un seul scan, pour tout le site
  amount      REAL NOT NULL,
  group_id    INTEGER REFERENCES groups(id) ON DELETE SET NULL,
  allocated   INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS allocations (
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  donation_id INTEGER REFERENCES donations(id) ON DELETE CASCADE,
  group_id    INTEGER REFERENCES groups(id) ON DELETE CASCADE,
  stylo INTEGER NOT NULL DEFAULT 0, cahier INTEGER NOT NULL DEFAULT 0, crayons INTEGER NOT NULL DEFAULT 0,
  livre INTEGER NOT NULL DEFAULT 0, cartable INTEGER NOT NULL DEFAULT 0,
  bus  REAL NOT NULL DEFAULT 0,
  free REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_don_user ON donations(user_id);
CREATE INDEX IF NOT EXISTS idx_don_group ON donations(group_id);
CREATE INDEX IF NOT EXISTS idx_alloc_group ON allocations(group_id);
`);

module.exports = db;
