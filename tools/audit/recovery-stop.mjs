// Loaded with --import by the disposable recovery child and its SQLite
// writer only. No fault injection hook is present in the production process.
import { DatabaseSync } from 'node:sqlite';
import { isMainThread } from 'node:worker_threads';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const options = process.env.NODEUO_RECOVERY_CHILD;
if (options) {
  const { dir, boundary, main } = JSON.parse(options);
  if (main === isMainThread) {
    const execute = DatabaseSync.prototype.exec;
    const stop = (db) => {
      writeFileSync(
        join(dir, 'stopped.json'),
        JSON.stringify({
          boundary,
          main: isMainThread,
          inTransaction: db.isTransaction,
        }),
        { flag: 'wx' },
      );
      // The parent terminates this process while the production writer is
      // suspended here. A timeout is a failed drill, never a successful exit.
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30000);
      throw new Error('Parent did not stop the recovery child');
    };
    DatabaseSync.prototype.exec = function (sql) {
      if (!existsSync(join(dir, 'armed'))) return execute.call(this, sql);
      if (sql === 'BEGIN IMMEDIATE') execute.call(this, 'PRAGMA wal_autocheckpoint=0; PRAGMA cache_size=8');
      if (sql === 'COMMIT' && boundary === 'before') stop(this);
      const result = execute.call(this, sql);
      if (sql === 'COMMIT' && boundary === 'after') stop(this);
      return result;
    };
  }
}
