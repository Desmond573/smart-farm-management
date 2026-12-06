const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('./db');
const { asyncRoute, authenticate, administratorOnly } = require('./auth');

const router = express.Router();
const positive = value => Number.isFinite(Number(value)) && Number(value) > 0;
const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));
const text = value => typeof value === 'string' && value.trim().length > 0;
const bad = (res, message) => res.status(400).json({ error: message });

router.post('/auth/login', asyncRoute(async (req, res) => {
  const username = String(req.body.username || '').trim();
  const [rows] = await pool.execute(
    'SELECT id, username, password_hash, role, active FROM users WHERE username = ?',
    [username]
  );
  if (!rows[0] || !rows[0].active || !(await bcrypt.compare(String(req.body.password || ''), rows[0].password_hash))) {
    return res.status(401).json({ error: 'Username or password is incorrect.' });
  }
  const user = { id: rows[0].id, username: rows[0].username, role: rows[0].role };
  const token = jwt.sign({ sub: user.id }, process.env.JWT_SECRET, { expiresIn: '8h' });
  res.json({ token, user });
}));

router.use(authenticate);
router.use((req, res, next) => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  res.once('finish', () => {
    if (res.statusCode < 400 && req.user) {
      const section = req.path.split('/').filter(Boolean).find(part => !/^\d+$/.test(part)) || 'record';
      const verb = req.method === 'DELETE' ? 'Deleted' : req.method === 'POST' ? 'Added' : 'Updated';
      pool.execute('INSERT INTO activity_log (user_id, description) VALUES (?, ?)', [req.user.id, `${verb} ${section.replace(/s$/, '')}`]).catch(console.error);
    }
  });
  next();
});
router.get('/auth/me', (req, res) => res.json({ user: req.user }));

router.get('/dashboard', asyncRoute(async (req, res) => {
  const [[sales]] = await pool.query('SELECT COALESCE(SUM(total), 0) AS sales_total, COUNT(*) AS sales_count FROM sales WHERE DATE_FORMAT(sale_date, \'%Y-%m\') = DATE_FORMAT(CURDATE(), \'%Y-%m\')');
  const [[cropCount]] = await pool.query('SELECT COUNT(*) AS total, COALESCE(SUM(status = \'Growing\'), 0) AS growing FROM crops');
  const [[produce]] = await pool.query('SELECT COALESCE(SUM(quantity), 0) AS quantity FROM produce_inventory');
  const [[livestock]] = await pool.query('SELECT COALESCE(SUM(quantity), 0) AS quantity FROM animals');
  const [[inventory]] = await pool.query('SELECT COUNT(*) AS items, COALESCE(SUM(quantity <= minimum_quantity), 0) AS low_stock FROM inventory_items');
  const [activity] = await pool.execute('SELECT description, created_at FROM activity_log ORDER BY id DESC LIMIT 8');
  res.json({ sales, crops: cropCount, produce, livestock, inventory, activity });
}));

router.get('/users', administratorOnly, asyncRoute(async (req, res) => {
  const [users] = await pool.query('SELECT id, username, role, active, created_at FROM users ORDER BY username');
  res.json(users);
}));

router.post('/users', administratorOnly, asyncRoute(async (req, res) => {
  const { username, password, role } = req.body;
  if (!text(username) || !text(password) || password.length < 12 || !['Administrator', 'Farm worker'].includes(role)) {
    return bad(res, 'Enter a username, a password of at least 12 characters, and a valid role.');
  }
  const hash = await bcrypt.hash(password, 12);
  const [result] = await pool.execute(
    'INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)',
    [username.trim(), hash, role]
  );
  res.status(201).json({ id: result.insertId, username: username.trim(), role, active: 1 });
}));

router.patch('/users/:id', administratorOnly, asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  const { active, role, password } = req.body;
  const [rows] = await pool.execute('SELECT id, role FROM users WHERE id = ?', [id]);
  if (!rows[0]) return res.status(404).json({ error: 'User not found.' });
  if (role && !['Administrator', 'Farm worker'].includes(role)) return bad(res, 'Choose a valid role.');
  if (password !== undefined && String(password).length < 12) return bad(res, 'Passwords must contain at least 12 characters.');
  if (Number(id) === Number(req.user.id) && (active === false || role === 'Farm worker')) return bad(res, 'You cannot deactivate or demote your own account.');
  if (rows[0].role === 'Administrator' && (active === false || role === 'Farm worker')) {
    const [[count]] = await pool.query('SELECT COUNT(*) AS total FROM users WHERE role = \'Administrator\' AND active = TRUE');
    if (count.total <= 1) return bad(res, 'At least one active administrator must remain.');
  }
  const fields = [];
  const values = [];
  if (typeof active === 'boolean') { fields.push('active = ?'); values.push(active); }
  if (role) { fields.push('role = ?'); values.push(role); }
  if (password) { fields.push('password_hash = ?'); values.push(await bcrypt.hash(password, 12)); }
  if (!fields.length) return bad(res, 'There are no user changes to save.');
  values.push(id);
  await pool.execute(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, values);
  res.json({ success: true });
}));

router.get('/customers', asyncRoute(async (req, res) => {
  const [rows] = await pool.query('SELECT * FROM customers ORDER BY name');
  res.json(rows);
}));

router.post('/customers', asyncRoute(async (req, res) => {
  const { name, phone, email, address } = req.body;
  if (!text(name)) return bad(res, 'Customer name is required.');
  const [result] = await pool.execute(
    'INSERT INTO customers (name, phone, email, address) VALUES (?, ?, ?, ?)',
    [name.trim(), phone || null, email || null, address || null]
  );
  res.status(201).json({ id: result.insertId, name: name.trim(), phone, email, address });
}));

router.put('/customers/:id', asyncRoute(async (req, res) => {
  const { name, phone, email, address } = req.body;
  if (!text(name)) return bad(res, 'Customer name is required.');
  const [result] = await pool.execute(
    'UPDATE customers SET name = ?, phone = ?, email = ?, address = ? WHERE id = ?',
    [name.trim(), phone || null, email || null, address || null, req.params.id]
  );
  if (!result.affectedRows) return res.status(404).json({ error: 'Customer not found.' });
  res.json({ success: true });
}));

router.delete('/customers/:id', administratorOnly, asyncRoute(async (req, res) => {
  const [result] = await pool.execute('DELETE FROM customers WHERE id = ?', [req.params.id]);
  if (!result.affectedRows) return res.status(404).json({ error: 'Customer not found.' });
  res.status(204).end();
}));

router.get('/crops', asyncRoute(async (req, res) => {
  const [rows] = await pool.query(`SELECT c.*,
    (SELECT COALESCE(SUM(h.quantity), 0) FROM harvests h WHERE h.crop_id = c.id) AS harvested,
    (SELECT COALESCE(pi.quantity, 0) FROM produce_inventory pi WHERE pi.crop_id = c.id) AS available
    FROM crops c ORDER BY c.name`);
  res.json(rows);
}));

router.post('/crops', asyncRoute(async (req, res) => {
  const { name, location, planting_date, expected_harvest_date, status = 'Planned' } = req.body;
  if (!text(name) || !text(location) || !validDate(planting_date) || !validDate(expected_harvest_date)) return bad(res, 'Enter the crop name, location, planting date, and expected harvest date.');
  if (!['Planned', 'Growing', 'Ready', 'Harvested'].includes(status)) return bad(res, 'Choose a valid crop status.');
  const [result] = await pool.execute(
    'INSERT INTO crops (name, location, planting_date, expected_harvest_date, status) VALUES (?, ?, ?, ?, ?)',
    [name.trim(), location.trim(), planting_date, expected_harvest_date, status]
  );
  res.status(201).json({ id: result.insertId });
}));

router.put('/crops/:id', asyncRoute(async (req, res) => {
  const { name, location, planting_date, expected_harvest_date, status } = req.body;
  if (!text(name) || !text(location) || !validDate(planting_date) || !validDate(expected_harvest_date) || !['Planned', 'Growing', 'Ready', 'Harvested'].includes(status)) return bad(res, 'Complete all crop fields with a valid status.');
  const [result] = await pool.execute(
    'UPDATE crops SET name = ?, location = ?, planting_date = ?, expected_harvest_date = ?, status = ? WHERE id = ?',
    [name.trim(), location.trim(), planting_date, expected_harvest_date, status, req.params.id]
  );
  if (!result.affectedRows) return res.status(404).json({ error: 'Crop not found.' });
  res.json({ success: true });
}));

router.delete('/crops/:id', administratorOnly, asyncRoute(async (req, res) => {
  const [result] = await pool.execute('DELETE FROM crops WHERE id = ?', [req.params.id]);
  if (!result.affectedRows) return res.status(404).json({ error: 'Crop not found.' });
  res.status(204).end();
}));

router.get('/crops/:id/harvests', asyncRoute(async (req, res) => {
  const [rows] = await pool.execute('SELECT * FROM harvests WHERE crop_id = ? ORDER BY harvest_date DESC, id DESC', [req.params.id]);
  res.json(rows);
}));

router.get('/harvests', asyncRoute(async (req, res) => {
  const [rows] = await pool.query(`SELECT h.*, c.name AS crop_name FROM harvests h
    JOIN crops c ON c.id = h.crop_id ORDER BY h.harvest_date DESC, h.id DESC`);
  res.json(rows);
}));

router.post('/crops/:id/harvests', asyncRoute(async (req, res) => {
  const { quantity, unit = 'bags', harvest_date, notes } = req.body;
  if (!positive(quantity) || !validDate(harvest_date) || !text(unit)) return bad(res, 'Enter a positive quantity, unit, and harvest date.');
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [crop] = await connection.execute('SELECT id FROM crops WHERE id = ? FOR UPDATE', [req.params.id]);
    if (!crop[0]) { await connection.rollback(); return res.status(404).json({ error: 'Crop not found.' }); }
    const [created] = await connection.execute(
      'INSERT INTO harvests (crop_id, quantity, unit, harvest_date, notes, created_by) VALUES (?, ?, ?, ?, ?, ?)',
      [req.params.id, quantity, unit, harvest_date, notes || null, req.user.id]
    );
    await connection.execute(
      'INSERT INTO produce_inventory (crop_id, quantity, unit) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE quantity = quantity + VALUES(quantity), unit = VALUES(unit)',
      [req.params.id, quantity, unit]
    );
    await connection.commit();
    res.status(201).json({ id: created.insertId });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}));

router.get('/inventory', asyncRoute(async (req, res) => {
  const [rows] = await pool.query('SELECT * FROM inventory_items ORDER BY name');
  res.json(rows);
}));

router.post('/inventory', asyncRoute(async (req, res) => {
  const { name, unit, quantity = 0, minimum_quantity = 0, transaction_date } = req.body;
  if (!text(name) || !text(unit) || !Number.isFinite(Number(quantity)) || Number(quantity) < 0 || !Number.isFinite(Number(minimum_quantity)) || Number(minimum_quantity) < 0) return bad(res, 'Enter a name, unit, and valid stock amounts.');
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [result] = await connection.execute(
      'INSERT INTO inventory_items (name, unit, quantity, minimum_quantity) VALUES (?, ?, ?, ?)',
      [name.trim(), unit.trim(), quantity, minimum_quantity]
    );
    if (Number(quantity) > 0) {
      await connection.execute(
        'INSERT INTO inventory_transactions (inventory_item_id, transaction_type, quantity, balance_after, transaction_date, notes, created_by) VALUES (?, \'purchase\', ?, ?, ?, \'Opening stock\', ?)',
        [result.insertId, quantity, quantity, validDate(transaction_date) ? transaction_date : new Date().toISOString().slice(0, 10), req.user.id]
      );
    }
    await connection.commit();
    res.status(201).json({ id: result.insertId });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}));

router.patch('/inventory/:id', asyncRoute(async (req, res) => {
  const { name, unit, minimum_quantity } = req.body;
  if (!text(name) || !text(unit) || !Number.isFinite(Number(minimum_quantity)) || Number(minimum_quantity) < 0) return bad(res, 'Enter a name, unit, and valid minimum quantity.');
  const [result] = await pool.execute('UPDATE inventory_items SET name = ?, unit = ?, minimum_quantity = ? WHERE id = ?', [name.trim(), unit.trim(), minimum_quantity, req.params.id]);
  if (!result.affectedRows) return res.status(404).json({ error: 'Inventory item not found.' });
  res.json({ success: true });
}));

router.delete('/inventory/:id', administratorOnly, asyncRoute(async (req, res) => {
  const [result] = await pool.execute('DELETE FROM inventory_items WHERE id = ?', [req.params.id]);
  if (!result.affectedRows) return res.status(404).json({ error: 'Inventory item not found.' });
  res.status(204).end();
}));

router.get('/inventory/transactions', asyncRoute(async (req, res) => {
  const [rows] = await pool.query(`SELECT t.*, i.name AS item_name, i.unit, u.username
    FROM inventory_transactions t JOIN inventory_items i ON i.id = t.inventory_item_id
    LEFT JOIN users u ON u.id = t.created_by ORDER BY t.transaction_date DESC, t.id DESC LIMIT 500`);
  res.json(rows);
}));

router.post('/inventory/:id/transactions', asyncRoute(async (req, res) => {
  const { transaction_type, quantity, transaction_date, notes } = req.body;
  if (!['purchase', 'use'].includes(transaction_type) || !positive(quantity) || !validDate(transaction_date)) return bad(res, 'Choose a transaction type and enter a positive quantity and date.');
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [items] = await connection.execute('SELECT id, quantity, unit FROM inventory_items WHERE id = ? FOR UPDATE', [req.params.id]);
    if (!items[0]) { await connection.rollback(); return res.status(404).json({ error: 'Inventory item not found.' }); }
    const delta = transaction_type === 'purchase' ? Number(quantity) : -Number(quantity);
    const balance = Number(items[0].quantity) + delta;
    if (balance < 0) { await connection.rollback(); return bad(res, `Only ${items[0].quantity} ${items[0].unit} are in stock.`); }
    await connection.execute('UPDATE inventory_items SET quantity = ? WHERE id = ?', [balance, req.params.id]);
    const [created] = await connection.execute(
      'INSERT INTO inventory_transactions (inventory_item_id, transaction_type, quantity, balance_after, transaction_date, notes, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [req.params.id, transaction_type, quantity, balance, transaction_date, notes || null, req.user.id]
    );
    await connection.commit();
    res.status(201).json({ id: created.insertId, balance });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}));

router.get('/animals', asyncRoute(async (req, res) => {
  const [animals] = await pool.query('SELECT * FROM animals ORDER BY type');
  const [notes] = await pool.query('SELECT * FROM animal_notes ORDER BY note_date DESC, id DESC');
  const [feedings] = await pool.query('SELECT * FROM feedings ORDER BY feeding_date DESC, id DESC');
  res.json(animals.map(animal => ({
    ...animal,
    notes: notes.filter(note => String(note.animal_id) === String(animal.id)),
    feedings: feedings.filter(feeding => String(feeding.animal_id) === String(animal.id))
  })));
}));

router.post('/animals', asyncRoute(async (req, res) => {
  const { type, quantity } = req.body;
  if (!text(type) || !Number.isInteger(Number(quantity)) || Number(quantity) < 1) return bad(res, 'Enter an animal type and a positive whole-number quantity.');
  const [result] = await pool.execute('INSERT INTO animals (type, quantity) VALUES (?, ?)', [type.trim(), quantity]);
  res.status(201).json({ id: result.insertId });
}));

router.patch('/animals/:id/quantity', asyncRoute(async (req, res) => {
  const { change } = req.body;
  if (!Number.isInteger(Number(change)) || Number(change) === 0) return bad(res, 'Enter a non-zero whole-number change.');
  const [result] = await pool.execute('UPDATE animals SET quantity = quantity + ? WHERE id = ? AND quantity + ? >= 0', [change, req.params.id, change]);
  if (!result.affectedRows) return res.status(400).json({ error: 'Animal group not found or quantity cannot become negative.' });
  res.json({ success: true });
}));

router.delete('/animals/:id', administratorOnly, asyncRoute(async (req, res) => {
  const [result] = await pool.execute('DELETE FROM animals WHERE id = ?', [req.params.id]);
  if (!result.affectedRows) return res.status(404).json({ error: 'Animal group not found.' });
  res.status(204).end();
}));

router.post('/animals/:id/notes', asyncRoute(async (req, res) => {
  const { note_type, note, note_date } = req.body;
  if (!['Health', 'Vaccination'].includes(note_type) || !text(note) || !validDate(note_date)) return bad(res, 'Choose a note type and enter a note and date.');
  const [result] = await pool.execute('INSERT INTO animal_notes (animal_id, note_type, note, note_date, created_by) VALUES (?, ?, ?, ?, ?)', [req.params.id, note_type, note.trim(), note_date, req.user.id]);
  res.status(201).json({ id: result.insertId });
}));

router.post('/animals/:id/feedings', asyncRoute(async (req, res) => {
  const { feeding_date, notes } = req.body;
  if (!validDate(feeding_date)) return bad(res, 'Enter a valid feeding date.');
  const [result] = await pool.execute('INSERT INTO feedings (animal_id, feeding_date, notes, created_by) VALUES (?, ?, ?, ?)', [req.params.id, feeding_date, notes || null, req.user.id]);
  res.status(201).json({ id: result.insertId });
}));

router.get('/sales', asyncRoute(async (req, res) => {
  const [rows] = await pool.query(`SELECT s.*, c.name AS customer_name, cr.name AS crop_name
    FROM sales s LEFT JOIN customers c ON c.id = s.customer_id LEFT JOIN crops cr ON cr.id = s.crop_id
    ORDER BY s.sale_date DESC, s.id DESC`);
  res.json(rows);
}));

router.post('/sales', asyncRoute(async (req, res) => {
  const { customer_id, crop_id, quantity, unit_price, sale_date, payment_status = 'Pending' } = req.body;
  if (!crop_id || !positive(quantity) || !positive(unit_price) || !validDate(sale_date) || !['Paid', 'Pending'].includes(payment_status)) return bad(res, 'Enter a crop, quantity, unit price, date, and valid payment status.');
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [stock] = await connection.execute('SELECT quantity FROM produce_inventory WHERE crop_id = ? FOR UPDATE', [crop_id]);
    if (!stock[0] || Number(stock[0].quantity) < Number(quantity)) {
      await connection.rollback();
      return bad(res, `Only ${stock[0]?.quantity || 0} units of this produce are available.`);
    }
    const total = Number(quantity) * Number(unit_price);
    await connection.execute('UPDATE produce_inventory SET quantity = quantity - ? WHERE crop_id = ?', [quantity, crop_id]);
    const [created] = await connection.execute(
      'INSERT INTO sales (customer_id, crop_id, quantity, unit_price, total, payment_status, sale_date) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [customer_id || null, crop_id, quantity, unit_price, total, payment_status, sale_date]
    );
    await connection.commit();
    res.status(201).json({ id: created.insertId, total });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}));

router.patch('/sales/:id/payment', asyncRoute(async (req, res) => {
  if (!['Paid', 'Pending'].includes(req.body.payment_status)) return bad(res, 'Choose Paid or Pending.');
  const [result] = await pool.execute('UPDATE sales SET payment_status = ? WHERE id = ?', [req.body.payment_status, req.params.id]);
  if (!result.affectedRows) return res.status(404).json({ error: 'Sale not found.' });
  res.json({ success: true });
}));

router.get('/expenses', asyncRoute(async (req, res) => {
  const [rows] = await pool.query('SELECT e.*, u.username FROM expenses e LEFT JOIN users u ON u.id = e.created_by ORDER BY expense_date DESC, id DESC');
  res.json(rows);
}));

router.post('/expenses', administratorOnly, asyncRoute(async (req, res) => {
  const { description, amount, expense_date } = req.body;
  if (!text(description) || !positive(amount) || !validDate(expense_date)) return bad(res, 'Enter a description, positive amount, and date.');
  const [result] = await pool.execute('INSERT INTO expenses (description, amount, expense_date, created_by) VALUES (?, ?, ?, ?)', [description.trim(), amount, expense_date, req.user.id]);
  res.status(201).json({ id: result.insertId });
}));

router.get('/reports', asyncRoute(async (req, res) => {
  const [sales] = await pool.query('SELECT COALESCE(SUM(total), 0) AS total, COALESCE(SUM(IF(payment_status = \'Paid\', total, 0)), 0) AS received FROM sales');
  const [[expenses]] = await pool.query('SELECT COALESCE(SUM(amount), 0) AS total FROM expenses');
  const [production] = await pool.query('SELECT c.id, c.name, c.status, COALESCE(SUM(h.quantity), 0) AS harvested FROM crops c LEFT JOIN harvests h ON h.crop_id = c.id GROUP BY c.id ORDER BY c.name');
  res.json({ sales: sales[0], expenses: expenses.total, production });
}));

module.exports = router;