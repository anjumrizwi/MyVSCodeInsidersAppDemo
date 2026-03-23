const express = require('express');
const path = require('path');
const crypto = require('crypto');
const { hashPassword, verifyPassword } = require('./auth');
const db = require('./database-sql-server');

const app = express();
const DEFAULT_PORT = 3000;

const VALID_MOODS = ['happy', 'sad', 'stressed', 'energetic', 'cozy', 'adventurous'];
const adminSessions = new Map();
const SESSION_TTL_MS = 1000 * 60 * 60 * 8;
const SESSION_COOKIE_NAME = 'admin_session';

function isSecureRequest(req) {
  return req.secure || req.headers['x-forwarded-proto'] === 'https';
}

function buildSessionCookie(req, token, maxAgeMs = SESSION_TTL_MS) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${Math.floor(maxAgeMs / 1000)}`,
  ];

  if (isSecureRequest(req)) {
    parts.push('Secure');
  }

  return parts.join('; ');
}

function buildExpiredSessionCookie(req) {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    'Max-Age=0',
  ];

  if (isSecureRequest(req)) {
    parts.push('Secure');
  }

  return parts.join('; ');
}

function pruneExpiredSessions() {
  const now = Date.now();

  for (const [token, session] of adminSessions.entries()) {
    if (session.expiresAt <= now) {
      adminSessions.delete(token);
    }
  }
}

function createAdminSession(username) {
  const token = crypto.randomBytes(24).toString('hex');
  const createdAt = Date.now();
  adminSessions.set(token, {
    username,
    createdAt,
    expiresAt: createdAt + SESSION_TTL_MS,
  });
  return token;
}

function getAdminSessionFromRequest(req) {
  const cookies = parseCookies(req.headers.cookie || '');
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return null;

  const session = adminSessions.get(token) || null;
  if (!session) {
    return { token, session: null, expired: false };
  }

  if (session.expiresAt <= Date.now()) {
    adminSessions.delete(token);
    return { token, session: null, expired: true };
  }

  return { token, session, expired: false };
}

function parseCookies(cookieHeader = '') {
  return cookieHeader
    .split(';')
    .map(part => part.trim())
    .filter(Boolean)
    .reduce((acc, pair) => {
      const idx = pair.indexOf('=');
      if (idx === -1) return acc;
      const key = pair.slice(0, idx).trim();
      const value = decodeURIComponent(pair.slice(idx + 1).trim());
      acc[key] = value;
      return acc;
    }, {});
}

function requireAdmin(req, res, next) {
  const sessionInfo = getAdminSessionFromRequest(req);
  if (!sessionInfo || !sessionInfo.session) {
    if (sessionInfo?.expired) {
      res.setHeader('Set-Cookie', buildExpiredSessionCookie(req));
    }
    return res.status(401).json({ error: 'Unauthorized' });
  }
  req.adminUser = sessionInfo.session.username;
  req.adminToken = sessionInfo.token;
  return next();
}

setInterval(pruneExpiredSessions, 1000 * 60 * 15).unref();

let activeServer = null;

app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, 'public')));

// Admin login - validate against User table
app.post('/api/admin/login', async (req, res) => {
  try {
    const { username, password } = req.body || {};
    
    if (!username || !password) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const user = await db.queryOne(
      'SELECT username, password FROM [User] WHERE username = @username',
      { username: username.trim() }
    );

    if (!user || !(await verifyPassword(password, user.password))) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const token = createAdminSession(user.username);
    res.setHeader('Set-Cookie', buildSessionCookie(req, token));
    return res.json({ ok: true, username: user.username });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/admin/logout', requireAdmin, (req, res) => {
  adminSessions.delete(req.adminToken);
  res.setHeader('Set-Cookie', buildExpiredSessionCookie(req));
  return res.json({ ok: true });
});

app.get('/api/admin/me', requireAdmin, (req, res) => {
  return res.json({ username: req.adminUser });
});

// Change password - update User table
app.post('/api/admin/change-password', requireAdmin, async (req, res) => {
  try {
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (newPassword.trim().length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters' });
    }

    // Verify current password
    const user = await db.queryOne(
      'SELECT password FROM [User] WHERE username = @username',
      { username: req.adminUser }
    );

    if (!user || !(await verifyPassword(currentPassword, user.password))) {
      return res.status(400).json({ error: 'Current password is incorrect' });
    }

    // Update password
    const passwordHash = await hashPassword(newPassword);
    await db.executeQuery(
      'UPDATE [User] SET password = @password WHERE username = @username',
      { password: passwordHash, username: req.adminUser }
    );

    return res.json({ ok: true });
  } catch (error) {
    console.error('Change password error:', error);
    return res.status(500).json({ error: 'Server error' });
  }
});

// Get all recipes (admin)
app.get('/api/admin/recipes', requireAdmin, async (req, res) => {
  try {
    const rows = await db.queryAll(
      'SELECT id, mood, name, time FROM Recipe ORDER BY mood ASC, name ASC'
    );
    return res.json(rows);
  } catch (error) {
    console.error('Get recipes error:', error);
    return res.status(500).json({ error: 'Server error' });
  }
});

// Update recipe time (admin)
app.patch('/api/admin/recipes/:id/time', requireAdmin, async (req, res) => {
  try {
    const recipeId = parseInt(req.params.id, 10);
    const time = typeof req.body?.time === 'string' ? req.body.time.trim() : '';

    if (Number.isNaN(recipeId) || recipeId <= 0) {
      return res.status(400).json({ error: 'Invalid recipe id' });
    }

    if (!time || time.length > 30) {
      return res.status(400).json({ error: 'Invalid time value' });
    }

    const recipe = await db.queryOne(
      'SELECT id, mood, name, time FROM Recipe WHERE id = @id',
      { id: recipeId }
    );

    if (!recipe) {
      return res.status(404).json({ error: 'Recipe not found' });
    }

    await db.executeQuery(
      'UPDATE Recipe SET time = @time WHERE id = @id',
      { time, id: recipeId }
    );

    const updated = await db.queryOne(
      'SELECT id, mood, name, time FROM Recipe WHERE id = @id',
      { id: recipeId }
    );

    return res.json(updated);
  } catch (error) {
    console.error('Update recipe error:', error);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/recipe/:mood - get random recipe for mood
app.get('/api/recipe/:mood', async (req, res) => {
  try {
    const mood = req.params.mood.toLowerCase();

    if (!VALID_MOODS.includes(mood)) {
      return res.status(400).json({ error: 'Invalid mood.' });
    }

    const excludeId = req.query.exclude ? parseInt(req.query.exclude, 10) : null;
    let recipe;

    if (excludeId && !Number.isNaN(excludeId)) {
      recipe = await db.queryOne(
        'SELECT TOP 1 * FROM Recipe WHERE mood = @mood AND id != @excludeId ORDER BY NEWID()',
        { mood, excludeId }
      );
      // Fall back to any recipe for this mood if only one exists
      if (!recipe) {
        recipe = await db.queryOne(
          'SELECT TOP 1 * FROM Recipe WHERE mood = @mood ORDER BY NEWID()',
          { mood }
        );
      }
    } else {
      recipe = await db.queryOne(
        'SELECT TOP 1 * FROM Recipe WHERE mood = @mood ORDER BY NEWID()',
        { mood }
      );
    }

    if (!recipe) {
      return res.status(404).json({ error: 'No recipe found for this mood.' });
    }

    recipe.ingredients = JSON.parse(recipe.ingredients);
    recipe.instructions = JSON.parse(recipe.instructions);

    res.json(recipe);
  } catch (error) {
    console.error('Get recipe error:', error);
    return res.status(500).json({ error: 'Server error' });
  }
});

async function startServer(port = DEFAULT_PORT) {
  if (activeServer) {
    return activeServer;
  }

  await db.initializeDatabase();

  activeServer = await new Promise((resolve, reject) => {
    const server = app.listen(port, () => resolve(server));
    server.on('error', reject);
  });

  return activeServer;
}

async function stopServer() {
  if (activeServer) {
    await new Promise((resolve, reject) => {
      activeServer.close(error => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });
    activeServer = null;
  }

  adminSessions.clear();
  await db.close();
}

if (require.main === module) {
  startServer(process.env.PORT ? Number(process.env.PORT) : DEFAULT_PORT)
    .then(server => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : DEFAULT_PORT;
      console.log(`Mood Bites running at http://localhost:${port}`);
    })
    .catch(err => {
      console.error('Failed to initialize database:', err);
      process.exit(1);
    });

  process.on('SIGINT', async () => {
    console.log('Shutting down...');
    await stopServer();
    process.exit(0);
  });
}

module.exports = {
  app,
  startServer,
  stopServer,
};
