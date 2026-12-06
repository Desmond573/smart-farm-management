require('dotenv').config();
const pool = require('./db');
const app = require('./app');

const port = Number(process.env.PORT || 4000);
pool.query('SELECT 1').then(() => {
  app.listen(port, () => console.log(`Farm API listening on http://localhost:${port}`));
}).catch(error => {
  console.error('Cannot connect to MySQL. Check your environment settings and schema.', error.message);
  process.exit(1);
});