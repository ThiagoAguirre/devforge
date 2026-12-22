import { LOCAL } from '../../shared/workspace'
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
   DROP TABLE project_settings`,
  // A outra versão do esquema 3 usava um projeto reservado para os dados avulsos.
  `UPDATE connections SET project_id = NULL WHERE project_id = '${LOCAL}';
   UPDATE settings SET scope = 'home' WHERE scope = '${LOCAL}';
   DELETE FROM projects WHERE id = '${LOCAL}' AND path = 'devforge:local'`
]

export function openAppDatabase(file: string): DatabaseSync {
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON')
  const { user_version: version } = db.prepare('PRAGMA user_version').get() as {
    user_version: number
  }
  // A versão 3 com project_settings ainda precisa da conversão para settings.
  const legacy =
    version === 3 &&
    db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='project_settings'").get()
  for (let i = legacy ? 2 : version; i < MIGRATIONS.length; i++) {
    db.exec(`BEGIN; ${MIGRATIONS[i]}; PRAGMA user_version = ${i + 1}; COMMIT`)
  }
  return db
}
