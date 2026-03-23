const sql = require('mssql/msnodesqlv8');
const { hashPassword, isPasswordHash } = require('./auth');
const recipeSeedData = require('./recipe-seed-data');

const DATABASE_NAME = 'Recipe';
const LEGACY_DATABASE_NAME = 'Recepie';
const SERVER_NAME = '.\\SQLEXPRESS';

let pool = null;

function buildConfig(databaseName) {
  return {
    connectionString: `Driver={ODBC Driver 17 for SQL Server};Server=${SERVER_NAME};Database=${databaseName};Trusted_Connection=Yes;TrustServerCertificate=Yes;`,
    options: {
      trustedConnection: true,
      trustServerCertificate: true,
    },
  };
}

function inferType(value) {
  if (typeof value === 'number' && Number.isInteger(value)) {
    return sql.Int;
  }

  return sql.NVarChar(sql.MAX);
}

async function getSeedUsers() {
  const users = [
    {
      username: 'admin',
      passwordHash: 'scrypt$8c70f939a716e590cca2dd08b5ae7322$25d4103b4c98787e559bb245afe58adf0841f37d58e7e580ba96b21ca7ff0d16ec43fb1dc7ccf2f8c45374ddb3ac1991d5b7a70a16eefcf6c86328c18b652c7d',
    },
    {
      username: 'manager',
      passwordHash: 'scrypt$3f215c441313e0c0b2fa0f8f1943c900$4c5df8a862860e154107a88c63b70311df2987d14a8b6c9077ad13369f0df9a5d7b43a2c97d4c20fcefb15710f4daddf23625bb598af43f7c4de0e63e018ec5e',
    },
    {
      username: 'editor1',
      passwordHash: 'scrypt$6399097285f972996a1ab811006ff172$1fc4fc8eeda2d4164a966ece16aeba21b8de474f419677fd044c9dc71bf4af6c0d705b3bb198c6c369503d0977da07771128dd5864460f25805cedc942b67c93',
    },
    {
      username: 'editor2',
      passwordHash: 'scrypt$fd104954c2548c1f35c23716389f7056$89249509dbf54add66a0b175344b008a9fe632e60146531a82c475be5262fb272a9fe2056ea42e5f84c415750365d44c71dbd251e793f04c72c6932513401ff7',
    },
    {
      username: 'support',
      passwordHash: 'scrypt$fd52017cc23a0c050107e9593b908184$3c2c18f8a3fcddf91368bd57acf9df4d53f53b7992c55892d589cd2735715aa0cd48144f99f1d7ab60817e5db632f5333c39b66494ec8a9d6684691f05765db8',
    },
  ];

  if (process.env.ADMIN_USERNAME || process.env.ADMIN_PASSWORD) {
    users[0] = {
      username: process.env.ADMIN_USERNAME || 'admin',
      passwordHash: process.env.ADMIN_PASSWORD
        ? await hashPassword(process.env.ADMIN_PASSWORD)
        : users[0].passwordHash,
    };
  }

  return users;
}

async function ensureDatabase() {
  const masterPool = new sql.ConnectionPool(buildConfig('master'));
  await masterPool.connect();

  try {
    await masterPool.request().query(`
      IF DB_ID(N'${DATABASE_NAME}') IS NULL
      BEGIN
        IF DB_ID(N'${LEGACY_DATABASE_NAME}') IS NOT NULL
        BEGIN
          ALTER DATABASE [${LEGACY_DATABASE_NAME}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
          ALTER DATABASE [${LEGACY_DATABASE_NAME}] MODIFY NAME = [${DATABASE_NAME}];
          ALTER DATABASE [${DATABASE_NAME}] SET MULTI_USER;
        END
        ELSE
        BEGIN
          CREATE DATABASE [${DATABASE_NAME}]
        END
      END
    `);
  } finally {
    await masterPool.close();
  }
}

async function ensureSchema() {
  await pool.request().query(`
    IF OBJECT_ID(N'dbo.Recipe', N'U') IS NULL
    BEGIN
      CREATE TABLE dbo.Recipe (
        id INT IDENTITY(1,1) PRIMARY KEY,
        mood NVARCHAR(50) NOT NULL,
        name NVARCHAR(255) NOT NULL,
        description NVARCHAR(MAX) NOT NULL,
        ingredients NVARCHAR(MAX) NOT NULL,
        instructions NVARCHAR(MAX) NOT NULL,
        emoji NVARCHAR(20) NOT NULL,
        time NVARCHAR(50) NOT NULL
      )
    END
  `);

  await pool.request().query(`
    IF OBJECT_ID(N'dbo.[User]', N'U') IS NULL
    BEGIN
      CREATE TABLE dbo.[User] (
        id INT IDENTITY(1,1) PRIMARY KEY,
        username NVARCHAR(100) NOT NULL UNIQUE,
        password NVARCHAR(255) NOT NULL
      )
    END
  `);
}

async function seedRecipes() {
  for (const recipe of recipeSeedData) {
    await pool.request()
      .input('mood', sql.NVarChar(50), recipe[0])
      .input('name', sql.NVarChar(255), recipe[1])
      .input('description', sql.NVarChar(sql.MAX), recipe[2])
      .input('ingredients', sql.NVarChar(sql.MAX), recipe[3])
      .input('instructions', sql.NVarChar(sql.MAX), recipe[4])
      .input('emoji', sql.NVarChar(20), recipe[5])
      .input('time', sql.NVarChar(50), recipe[6])
      .query(`
        INSERT INTO dbo.Recipe (mood, name, description, ingredients, instructions, emoji, time)
        VALUES (@mood, @name, @description, @ingredients, @instructions, @emoji, @time)
      `);
  }
}

async function seedUsers() {
  const users = await getSeedUsers();

  for (const user of users) {
    await pool.request()
      .input('username', sql.NVarChar(100), user.username)
      .input('password', sql.NVarChar(255), user.passwordHash)
      .query(`
        IF NOT EXISTS (SELECT 1 FROM dbo.[User] WHERE username = @username)
        BEGIN
          INSERT INTO dbo.[User] (username, password)
          VALUES (@username, @password)
        END
      `);
  }
}

async function migrateLegacyPlainTextPasswords() {
  const users = await pool.request().query('SELECT id, password FROM dbo.[User]');

  for (const user of users.recordset) {
    if (isPasswordHash(user.password)) {
      continue;
    }

    const passwordHash = await hashPassword(user.password);
    await pool.request()
      .input('id', sql.Int, user.id)
      .input('password', sql.NVarChar(255), passwordHash)
      .query('UPDATE dbo.[User] SET password = @password WHERE id = @id');
  }
}

async function initializeDatabase() {
  await ensureDatabase();

  pool = new sql.ConnectionPool(buildConfig(DATABASE_NAME));
  await pool.connect();
  await ensureSchema();

  const recipeCountResult = await pool.request().query('SELECT COUNT(*) AS count FROM dbo.Recipe');
  const recipeCount = recipeCountResult.recordset[0].count;

  if (recipeCount === 0) {
    await seedRecipes();
  }

  const userCountResult = await pool.request().query('SELECT COUNT(*) AS count FROM dbo.[User]');
  const userCount = userCountResult.recordset[0].count;

  if (userCount === 0) {
    await seedUsers();
  } else {
    await migrateLegacyPlainTextPasswords();
  }
}

async function queryAll(query, params = {}) {
  const request = pool.request();

  for (const [key, value] of Object.entries(params)) {
    request.input(key, inferType(value), value);
  }

  const result = await request.query(query);
  return result.recordset;
}

async function queryOne(query, params = {}) {
  const rows = await queryAll(query, params);
  return rows[0] || null;
}

async function executeQuery(query, params = {}) {
  const request = pool.request();

  for (const [key, value] of Object.entries(params)) {
    request.input(key, inferType(value), value);
  }

  return request.query(query);
}

async function close() {
  if (pool) {
    await pool.close();
    pool = null;
  }
}

module.exports = {
  initializeDatabase,
  queryAll,
  queryOne,
  executeQuery,
  close,
};
