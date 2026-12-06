# Smart Farm Manager

A React farm-management client backed by an Express API and MySQL. The database stores users, customers, crops, dated harvests, produce balances, livestock care records, inventory movements, sales, expenses, and activity history.

## Requirements

- Node.js 18 or newer and npm
- MySQL 8 or compatible MySQL server reachable from Netlify Functions

## Setup

1. Install the JavaScript dependencies from the repository root with `npm install`.
2. Copy `.env.example` to `.env`. Set the MySQL connection values and replace `JWT_SECRET` with a unique random value of at least 32 characters.
3. Keep `DB_NAME=smart_farm`, then create the tables by running `database/schema.sql` against your MySQL server, for example in MySQL Workbench. If you choose another database name, change the `CREATE DATABASE` and `USE` statements in the schema to match.
4. Set `ADMIN_USERNAME` and `ADMIN_PASSWORD` in `.env`. Use a unique password with at least 12 characters, then run `npm run admin:create` once to create the first administrator. The application stores only a bcrypt password hash. Remove `ADMIN_PASSWORD` from `.env` after the account is created.
5. Start the site and local serverless function with `npm run dev`, then open `http://localhost:8888`.

Never commit `.env`; it is excluded by `.gitignore`. There are no embedded demo accounts or public user-registration endpoint. Administrators can create, deactivate, change the role of, and reset the passwords of users from User management.

## Deploy to Netlify

The repository includes `netlify.toml`. Connect the repository in Netlify and it will use `npm run build`, publish `frontend/dist`, and deploy the API as a Netlify Function. Configure these environment variables in the Netlify site settings before deploying:

- `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` for a hosted MySQL database
- `JWT_SECRET` as a unique random value of at least 32 characters
- `FRONTEND_ORIGIN` as the exact deployed site origin, such as `https://your-site.netlify.app`

Run `database/schema.sql` against that hosted database, then create the initial administrator once from a trusted machine with the database credentials and `ADMIN_USERNAME`/`ADMIN_PASSWORD` in its local `.env`, using `npm run admin:create`. Remove the bootstrap password from `.env` afterwards. Netlify hosts the app and API function; it does not provide the MySQL database, so use a managed MySQL provider whose network access allows the function to connect.

Netlify CLI can also run the configured frontend and function locally with `npm run dev`.

## Structure

- `frontend/` - React application and Vite development server
- `backend/` - Express API, authentication, user provisioning, and MySQL access
- `netlify/functions/` - serverless API adapter
- `netlify.toml` - build, local development, and API routing configuration
- `database/schema.sql` - relational table definitions and indexes

Administrator-only operations, including user management, deletions, and expense creation, are checked by the API. Farm workers can create and update operational records. The previous browser-local prototype data is not automatically imported into MySQL.
