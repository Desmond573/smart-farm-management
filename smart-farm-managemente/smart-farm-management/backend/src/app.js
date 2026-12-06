require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const routes = require('./routes');

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32 || process.env.JWT_SECRET === 'set-a-random-secret-here') {
  throw new Error('Set JWT_SECRET to a unique random value of at least 32 characters.');
}

const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173' }));
app.use(express.json({ limit: '1mb' }));

for (const base of ['/api', '/.netlify/functions/api']) {
  app.get(`${base}/health`, (req, res) => res.json({ status: 'ok' }));
  app.use(base, routes);
}

app.use((error, req, res, next) => {
  console.error(error);
  if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'That record already exists.' });
  if (error.code === 'ER_ROW_IS_REFERENCED_2') return res.status(409).json({ error: 'This record has related history and cannot be deleted.' });
  if (error.code === 'ER_NO_REFERENCED_ROW_2') return res.status(400).json({ error: 'The selected related record no longer exists.' });
  res.status(500).json({ error: 'The server could not complete the request.' });
});

module.exports = app;