// Run with: node nodejs/dbdemo/test/tutorial-delete.test.js
// No database, instrumentation or installed dependencies required.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function load(relativePath, dependencies) {
  const module = { exports: {} };
  const filename = path.join(__dirname, '..', relativePath);
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    module,
    exports: module.exports,
    console: { log() {} },
    require(name) {
      assert(Object.prototype.hasOwnProperty.call(dependencies, name));
      return dependencies[name];
    }
  }, { filename });
  return module.exports;
}

let queryCalls = 0;
let queryError = null;
let queryResult = { rowCount: 1 };
const Tutorial = load('app/models/tutorial.model.js', {
  './db.js': {
    query(text, values, callback) {
      queryCalls++;
      assert.strictEqual(text, 'DELETE FROM tutorials WHERE id = $1');
      assert(Array.isArray(values));
      assert.deepStrictEqual(Array.from(values), ['42']);
      callback(queryError, queryResult);
    }
  }
});
const controller = load('app/controllers/tutorial.controller.js', {
  '../models/tutorial.model.js': Tutorial
});

function remove(id) {
  let sends = 0;
  const response = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    send(body) { sends++; this.body = body; return this; }
  };
  controller.delete({ params: { id } }, response);
  assert.strictEqual(sends, 1);
  return response;
}

for (const id of ['undefined', 'null', '', 'abc', '1 OR 1=1', '1.5', '-1', '0', '9007199254740992', undefined]) {
  assert.strictEqual(remove(id).statusCode, 400);
}
assert.strictEqual(queryCalls, 0, 'invalid IDs must not reach PostgreSQL');

assert.strictEqual(remove('42').statusCode, 200);
assert.strictEqual(queryCalls, 1);

// PostgreSQL uses rowCount, not MySQL affectedRows.
queryResult = { rowCount: 0 };
assert.strictEqual(remove('42').statusCode, 404);
assert.strictEqual(queryCalls, 2);

queryError = new Error('database unavailable');
queryResult = undefined;
assert.strictEqual(remove('42').statusCode, 500);
assert.strictEqual(queryCalls, 3);
let callbacks = 0;
Tutorial.remove('42', (err, data) => {
  callbacks++;
  assert.strictEqual(err, queryError);
  assert.strictEqual(data, null);
});
assert.strictEqual(callbacks, 1);
console.log('Tutorial DELETE regression checks passed');
