require('dotenv').config();
const bcrypt = require('bcryptjs');
const pool = require('../src/db');

async function createAdministrator() {
  const username = process.env.ADMIN_USERNAME?.trim();
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !password || password.length < 12) {
    throw new Error('Set ADMIN_USERNAME and an ADMIN_PASSWORD of at least 12 characters in .env.');
  }
  const hash = await bcrypt.hash(password, 12);
  await pool.execute(
    'INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)',
    [username, hash, 'Administrator']
  );
  console.log(`Administrator ${username} created.`);
}

createAdministrator().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(() => pool.end());