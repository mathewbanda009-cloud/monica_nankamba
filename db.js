const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');

const projectRoot = __dirname;
const defaultDatabaseUrl = 'file:./data/records.db';

function resolveDatabaseUrl(url) {
  if (typeof url !== 'string' || !url.trim()) {
    throw new Error('DATABASE_URL must be a non-empty string.');
  }

  if (!url.startsWith('file:') || url === 'file::memory:') return url;

  // Resolve a relative SQLite filename against this project, even when Node is
  // launched from another directory. A remote libsql:// URL is passed through.
  const filename = url.startsWith('file://')
    ? fileURLToPath(url)
    : decodeURIComponent(url.slice('file:'.length));
  const absoluteFilename = path.resolve(projectRoot, filename);
  fs.mkdirSync(path.dirname(absoluteFilename), { recursive: true });
  return pathToFileURL(absoluteFilename).href;
}

function createDatabase({
  url = process.env.DATABASE_URL || defaultDatabaseUrl,
  authToken = process.env.DATABASE_AUTH_TOKEN,
} = {}) {
  let client;
  let closed = false;
  let initialization;

  function getClient() {
    if (closed) {
      const error = new Error('The database connection is closed.');
      error.code = 'CLIENT_CLOSED';
      throw error;
    }
    if (client) return client;

    const databaseUrl = resolveDatabaseUrl(url);
    if (databaseUrl.startsWith('file:')) {
      // Node 24/26 already includes SQLite. Local development therefore does
      // not load a separate native addon or the remote client's dependencies.
      const { DatabaseSync } = require('node:sqlite');
      const filename = databaseUrl === 'file::memory:' ? ':memory:' : fileURLToPath(databaseUrl);
      const database = new DatabaseSync(filename);
      database.exec('PRAGMA busy_timeout = 5000');
      if (filename !== ':memory:') {
        // WAL appends commits instead of repeatedly creating/removing a rollback
        // journal. FULL retains per-commit synchronization and crash durability.
        database.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL');
      }

      const execute = (statement) => {
        const sql = typeof statement === 'string' ? statement : statement.sql;
        const args = typeof statement === 'string' ? [] : statement.args || [];
        const prepared = database.prepare(sql);
        const columns = prepared.columns().map((column) => column.name);
        if (columns.length > 0) {
          const before = database.prepare('SELECT total_changes() AS count').get().count;
          const rows = prepared.all(...args);
          const after = database.prepare('SELECT total_changes() AS count').get().count;
          return { columns, rows, rowsAffected: Number(after - before) };
        }
        const result = prepared.run(...args);
        return { columns, rows: [], rowsAffected: Number(result.changes) };
      };

      client = {
        execute,
        transaction() {
          database.exec('BEGIN IMMEDIATE');
          let active = true;
          return {
            execute,
            executeMultiple(sql) { database.exec(sql); },
            commit() {
              database.exec('COMMIT');
              active = false;
            },
            close() {
              if (!active) return;
              try { database.exec('ROLLBACK'); }
              finally { active = false; }
            },
          };
        },
        close() { database.close(); },
      };
    } else {
      // Only hosted libSQL connections need the external client. Requiring
      // db.js alone neither opens a database nor loads that client's addon.
      const { createClient } = require('@libsql/client');
      client = createClient({
        url: databaseUrl,
        ...(authToken ? { authToken } : {}),
        intMode: 'number',
      });
    }
    return client;
  }

  async function initializeOnce() {
    const schema = fs.readFileSync(path.join(projectRoot, 'schema.sql'), 'utf8');
    const seed = fs.readFileSync(path.join(projectRoot, 'seed.sql'), 'utf8');
    const transaction = await getClient().transaction('write');

    try {
      await transaction.executeMultiple(schema);
      const marker = await transaction.execute({
        sql: 'SELECT value FROM app_meta WHERE key = ?',
        args: ['initial_seed_v1'],
      });

      if (marker.rows.length === 0) {
        const existing = await transaction.execute('SELECT COUNT(*) AS count FROM records');
        // Preserve an existing database as well as a new, intentionally emptied
        // one. The marker and examples commit together, or both roll back.
        if (Number(existing.rows[0].count) === 0) {
          await transaction.execute(seed);
        }
        await transaction.execute({
          sql: 'INSERT INTO app_meta (key, value) VALUES (?, ?)',
          args: ['initial_seed_v1', 'complete'],
        });
      }

      await transaction.commit();
    } finally {
      // Closing an uncommitted transaction rolls back after any failed setup.
      transaction.close();
    }
  }

  return {
    async initialize() {
      if (closed) getClient();
      if (!initialization) {
        initialization = initializeOnce().catch((error) => {
          initialization = undefined;
          throw error;
        });
      }
      return initialization;
    },
    async execute(sql, args = []) {
      const result = await getClient().execute({ sql, args });
      return {
        // Plain objects make the JSON API independent of driver row objects.
        rows: result.rows.map((row) => Object.fromEntries(
          result.columns.map((column) => [column, row[column]])
        )),
        rowsAffected: result.rowsAffected,
      };
    },
    close() {
      if (closed) return;
      closed = true;
      if (client) client.close();
    },
  };
}

module.exports = createDatabase();
module.exports.createDatabase = createDatabase;
