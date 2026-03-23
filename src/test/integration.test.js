const test = require('node:test');
const assert = require('node:assert/strict');

const { hashPassword } = require('../auth');
const db = require('../database-sql-server');
const { startServer, stopServer } = require('../server');

let server;
let baseUrl;
const TEST_USERNAME = 'test-admin';
const TEST_PASSWORD = 'test-admin-123';

function getCookieValue(setCookieHeader) {
  const rawCookie = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  assert.ok(rawCookie, 'expected a Set-Cookie header');
  return rawCookie.split(';', 1)[0];
}

test.before(async () => {
  server = await startServer(0);
  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;

  const passwordHash = await hashPassword(TEST_PASSWORD);
  await db.executeQuery(`
    IF EXISTS (SELECT 1 FROM dbo.[User] WHERE username = @username)
    BEGIN
      UPDATE dbo.[User] SET password = @password WHERE username = @username
    END
    ELSE
    BEGIN
      INSERT INTO dbo.[User] (username, password) VALUES (@username, @password)
    END
  `, {
    username: TEST_USERNAME,
    password: passwordHash,
  });
});

test.after(async () => {
  await db.executeQuery('DELETE FROM dbo.[User] WHERE username = @username', {
    username: TEST_USERNAME,
  });
  await stopServer();
});

test('SQL bootstrap creates expected data set', async () => {
  const recipeCountRow = await db.queryOne('SELECT COUNT(*) AS count FROM dbo.Recipe');
  const userCountRow = await db.queryOne('SELECT COUNT(*) AS count FROM dbo.[User]');

  assert.ok(recipeCountRow.count >= 24);
  assert.ok(userCountRow.count >= 5);
});

test('admin auth flow supports login, me, and logout', async () => {
  const loginResponse = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: TEST_USERNAME, password: TEST_PASSWORD }),
  });

  assert.equal(loginResponse.status, 200);
  const loginBody = await loginResponse.json();
  assert.equal(loginBody.username, TEST_USERNAME);

  const cookieHeader = getCookieValue(loginResponse.headers.get('set-cookie'));

  const meResponse = await fetch(`${baseUrl}/api/admin/me`, {
    headers: { Cookie: cookieHeader },
  });

  assert.equal(meResponse.status, 200);
  const meBody = await meResponse.json();
  assert.equal(meBody.username, TEST_USERNAME);

  const logoutResponse = await fetch(`${baseUrl}/api/admin/logout`, {
    method: 'POST',
    headers: { Cookie: cookieHeader },
  });

  assert.equal(logoutResponse.status, 200);

  const unauthorizedResponse = await fetch(`${baseUrl}/api/admin/me`, {
    headers: { Cookie: cookieHeader },
  });

  assert.equal(unauthorizedResponse.status, 401);
});

test('public recipe API returns a structured recipe payload', async () => {
  const response = await fetch(`${baseUrl}/api/recipe/happy`);
  assert.equal(response.status, 200);

  const recipe = await response.json();
  assert.equal(recipe.mood, 'happy');
  assert.equal(typeof recipe.name, 'string');
  assert.ok(recipe.name.length > 0);
  assert.ok(Array.isArray(recipe.ingredients));
  assert.ok(recipe.ingredients.length > 0);
  assert.ok(Array.isArray(recipe.instructions));
  assert.ok(recipe.instructions.length > 0);
  assert.equal(typeof recipe.time, 'string');
});