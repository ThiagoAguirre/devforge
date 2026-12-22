import { DatabaseSync } from 'node:sqlite'

// Cada item é uma versão do esquema. Para mudar o banco, acrescente um item no fim;
// nunca edite um que já foi publicado.
const MIGRATIONS = [
  `CREATE TABLE projects (
     id TEXT PRIMARY KEY,
     name TEXT NOT NULL,
     path TEXT NOT NULL UNIQUE,
     description TEXT NOT NULL,
     agent TEXT,
     created_at TEXT NOT NULL,
     last_opened_at TEXT NOT NULL
   )`,
  `CREATE TABLE connections (
     id TEXT PRIMARY KEY,
     project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
     fields TEXT NOT NULL,
     password BLOB
   );
   CREATE TABLE project_settings (
     project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
     key TEXT NOT NULL,
     value TEXT NOT NULL,
     PRIMARY KEY (project_id, key)
   )`,
  // Conexões e preferências passam a existir também fora de um projeto
  `CREATE TABLE connections_new (
     id TEXT PRIMARY KEY,
     project_id TEXT REFERENCES projects (id) ON DELETE CASCADE,
     fields TEXT NOT NULL,
     password BLOB
   );
   INSERT INTO connections_new SELECT id, project_id, fields, password FROM connections ORDER BY rowid;
   DROP TABLE connections;
   ALTER TABLE connections_new RENAME TO connections;
   CREATE TABLE settings (
     scope TEXT NOT NULL,
     key TEXT NOT NULL,
     value TEXT NOT NULL,
     PRIMARY KEY (scope, key)
   );
   INSERT INTO settings SELECT project_id, key, value FROM project_settings;
   DROP TABLE project_settings`
]

export function openAppDatabase(file: string): DatabaseSync {
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON')
  const { user_version: version } = db.prepare('PRAGMA user_version').get() as {
    user_version: number
  }
  for (let i = version; i < MIGRATIONS.length; i++) {
    db.exec(`BEGIN; ${MIGRATIONS[i]}; PRAGMA user_version = ${i + 1}; COMMIT`)
  }
  return db
}
