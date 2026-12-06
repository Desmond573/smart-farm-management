const jwt = require('jsonwebtoken');
const pool = require('./db');

const asyncRoute = handler => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

const authenticate = asyncRoute(async (req, res, next) => {
  const token = req.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Sign in to continue.' });
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const [users] = await pool.execute(
      'SELECT id, username, role, active FROM users WHERE id = ?',
      [payload.sub]
    );
    if (!users[0]?.active) return res.status(401).json({ error: 'This account is unavailable.' });
    req.user = users[0];
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Your session has expired. Sign in again.' });
    }
    next(error);
  }
});

const administratorOnly = (req, res, next) => {
  if (req.user?.role !== 'Administrator') return res.status(403).json({ error: 'Administrator access required.' });
  next();
};

module.exports = { asyncRoute, authenticate, administratorOnly };