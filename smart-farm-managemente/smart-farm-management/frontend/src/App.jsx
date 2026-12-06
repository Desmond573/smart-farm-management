import { useEffect, useState } from 'react';
import {
  Activity, ArrowDownToLine, ArrowUpFromLine, BarChart3, Boxes, ChevronDown,
  ClipboardList, Crop, DollarSign, LogOut, Menu, PawPrint, Plus, Receipt,
  ShieldCheck, Sprout, Trash2, Users, X
} from 'lucide-react';

const tokenKey = 'smart-farm-token';
const today = () => new Date().toISOString().slice(0, 10);
const money = value => `₦${Number(value || 0).toLocaleString()}`;
const readableDate = value => value ? new Date(`${String(value).slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB') : '—';
const blankData = { dashboard: {}, crops: [], harvests: [], customers: [], inventory: [], transactions: [], animals: [], sales: [], expenses: [], reports: {}, users: [] };
const navItems = [
  ['overview', 'Overview', Sprout], ['crops', 'Crops', Crop], ['customers', 'Customers', Users],
  ['livestock', 'Livestock', PawPrint], ['inventory', 'Inventory', Boxes],
  ['sales', 'Sales', Receipt], ['reports', 'Reports', BarChart3]
];

async function request(path, token, options = {}) {
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers
    }
  });
  if (response.status === 204) return null;
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'The request could not be completed.');
  return result;
}

function Field({ label, name, type = 'text', required = true, defaultValue, min, minLength, step, placeholder, autoComplete }) {
  return <label className="field">{label}<input name={name} type={type} required={required} defaultValue={defaultValue} min={min} minLength={minLength} step={step} placeholder={placeholder} autoComplete={autoComplete} /></label>;
}

function SelectField({ label, name, options, defaultValue }) {
  return <label className="field">{label}<select name={name} defaultValue={defaultValue}>{options.map(option => {
    const value = typeof option === 'object' ? option.value : option;
    const labelText = typeof option === 'object' ? option.label : option;
    return <option key={value || labelText} value={value}>{labelText}</option>;
  })}</select></label>;
}

function Empty({ children }) {
  return <div className="empty">{children}</div>;
}

function Login({ onLogin, error, busy }) {
  return <div className="login-page">
    <div className="login-aside">
      <div className="login-mark"><Sprout size={24} /></div>
      <div className="login-copy"><span className="eyebrow">FIELD NOTES / FARM OPERATIONS</span><h1>Smart Farm<br />Manager</h1><p>One place for what is growing, what is moving, and who is buying.</p></div>
      <div className="login-foot">Crops · Livestock · Inventory · Sales</div>
    </div>
    <main className="login-main">
      <form className="login-form" onSubmit={onLogin}>
        <span className="eyebrow">SECURE WORKSPACE</span><h2>Sign in</h2><p>Use an account provisioned by your farm administrator.</p>
        {error && <div className="notice error">{error}</div>}
        <Field label="Username" name="username" autoComplete="username" />
        <Field label="Password" name="password" type="password" autoComplete="current-password" />
        <button className="primary wide" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}<ChevronDown size={16} className="login-arrow" /></button>
      </form>
    </main>
  </div>;
}

function App() {
  const [token, setToken] = useState(() => localStorage.getItem(tokenKey));
  const [user, setUser] = useState(null);
  const [tab, setTab] = useState('overview');
  const [data, setData] = useState(blankData);
  const [notice, setNotice] = useState('');
  const [loginError, setLoginError] = useState('');
  const [busy, setBusy] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);

  async function loadData(activeToken, activeUser) {
    const paths = [
      '/dashboard', '/crops', '/harvests', '/customers', '/inventory',
      '/inventory/transactions', '/animals', '/sales', '/expenses', '/reports'
    ];
    const results = await Promise.all(paths.map(path => request(path, activeToken)));
    const users = activeUser?.role === 'Administrator' ? await request('/users', activeToken) : [];
    setData({ dashboard: results[0], crops: results[1], harvests: results[2], customers: results[3], inventory: results[4], transactions: results[5], animals: results[6], sales: results[7], expenses: results[8], reports: results[9], users });
  }

  useEffect(() => {
    if (!token) return undefined;
    let live = true;
    request('/auth/me', token).then(({ user: currentUser }) => {
      if (!live) return;
      setUser(currentUser);
      return loadData(token, currentUser);
    }).catch(error => {
      if (!live) return;
      localStorage.removeItem(tokenKey);
      setToken(null);
      setUser(null);
      setNotice(error.message);
    });
    return () => { live = false; };
  }, [token]);

  async function refresh() {
    if (token && user) await loadData(token, user);
  }

  async function mutate(path, method, payload, success) {
    try {
      await request(path, token, { method, ...(payload ? { body: JSON.stringify(payload) } : {}) });
      setNotice(success);
      await refresh();
      return true;
    } catch (error) {
      setNotice(error.message);
      return false;
    }
  }

  async function login(event) {
    event.preventDefault();
    setBusy(true);
    setLoginError('');
    const form = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const result = await request('/auth/login', null, { method: 'POST', body: JSON.stringify(form) });
      localStorage.setItem(tokenKey, result.token);
      setUser(result.user);
      setToken(result.token);
      setTab('overview');
    } catch (error) {
      setLoginError(error.message);
    } finally {
      setBusy(false);
    }
  }

  function logout() {
    localStorage.removeItem(tokenKey);
    setToken(null);
    setUser(null);
    setData(blankData);
    setTab('overview');
  }

  function submit(path, method, success) {
    return event => {
      event.preventDefault();
      const form = event.currentTarget;
      const payload = Object.fromEntries(new FormData(form));
      mutate(path, method, payload, success).then(saved => { if (saved) form.reset(); });
    };
  }

  function remove(path, label) {
    if (window.confirm(`Delete ${label}?`)) mutate(path, 'DELETE', null, `${label} deleted.`);
  }

  if (!token) return <Login onLogin={login} error={loginError || notice} busy={busy} />;
  if (!user) return <div className="boot-state"><span className="spinner" />Connecting to farm records…</div>;

  const isAdmin = user.role === 'Administrator';
  const visibleNav = isAdmin ? [...navItems, ['users', 'User management', ShieldCheck]] : navItems;
  const changeTab = value => { setTab(value); setMobileNav(false); setNotice(''); };
  const content = () => {
    if (tab === 'overview') return <Overview data={data} />;
    if (tab === 'crops') return <CropsPage data={data} submit={submit} mutate={mutate} remove={remove} isAdmin={isAdmin} />;
    if (tab === 'customers') return <CustomersPage data={data} submit={submit} remove={remove} isAdmin={isAdmin} />;
    if (tab === 'livestock') return <LivestockPage data={data} submit={submit} mutate={mutate} remove={remove} isAdmin={isAdmin} />;
    if (tab === 'inventory') return <InventoryPage data={data} submit={submit} mutate={mutate} remove={remove} isAdmin={isAdmin} />;
    if (tab === 'sales') return <SalesPage data={data} submit={submit} mutate={mutate} />;
    if (tab === 'reports') return <ReportsPage data={data} submit={submit} isAdmin={isAdmin} />;
    if (tab === 'users' && isAdmin) return <UsersPage data={data} submit={submit} mutate={mutate} currentUser={user} />;
    return <Overview data={data} />;
  };

  return <div className="app-shell">
    <aside className={`sidebar ${mobileNav ? 'mobile-open' : ''}`}>
      <div className="brand"><span className="brand-icon"><Sprout size={21} /></span><span>FIELDWORK<small>FARM MANAGER</small></span></div>
      <div className="nav-caption">WORKSPACE</div>
      <nav>{visibleNav.map(([id, label, Icon]) => <button key={id} className={`nav-item ${tab === id ? 'selected' : ''}`} onClick={() => changeTab(id)}><Icon size={18} /><span>{label}</span>{tab === id && <i />}</button>)}</nav>
      <div className="sidebar-bottom"><div className="profile"><span className="avatar">{user.username.slice(0, 1).toUpperCase()}</span><div><b>{user.username}</b><small>{user.role}</small></div><button className="icon-button" title="Sign out" onClick={logout}><LogOut size={17} /></button></div><div className="system-status"><span /> API workspace connected</div></div>
    </aside>
    {mobileNav && <button className="nav-scrim" aria-label="Close navigation" onClick={() => setMobileNav(false)} />}
    <main className="main-area">
      <header className="topbar"><button className="icon-button menu-button" onClick={() => setMobileNav(!mobileNav)} aria-label="Toggle navigation">{mobileNav ? <X size={20} /> : <Menu size={20} />}</button><div className="breadcrumbs">Farm operations <span>/</span> <b>{visibleNav.find(item => item[0] === tab)?.[1] || 'Overview'}</b></div><div className="top-actions"><span className="today-label">{new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</span><button className="icon-button mobile-logout" title="Sign out" onClick={logout}><LogOut size={17} /></button></div></header>
      <section className="page-content"><div className="page-heading"><div><span className="eyebrow">{tab === 'overview' ? 'FARM SNAPSHOT' : 'FARM RECORDS'}</span><h1>{visibleNav.find(item => item[0] === tab)?.[1] || 'Overview'}</h1></div>{tab !== 'overview' && <span className="page-date">Updated {new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>}</div>
        {notice && <div className={`notice ${notice.toLowerCase().includes('could not') || notice.toLowerCase().includes('only ') ? 'error' : ''}`} role="status">{notice}<button className="icon-button" onClick={() => setNotice('')} aria-label="Dismiss message"><X size={16} /></button></div>}
        {content()}
      </section>
    </main>
  </div>;
}

function Overview({ data }) {
  const dash = data.dashboard || {};
  const stats = [
    [Crop, 'Active crops', dash.crops?.total || 0, `${dash.crops?.growing || 0} growing`],
    [Boxes, 'Produce available', `${Number(dash.produce?.quantity || 0).toLocaleString()} bags`, 'Across all crops'],
    [PawPrint, 'Livestock', dash.livestock?.quantity || 0, 'Animals registered'],
    [DollarSign, 'Sales this month', money(dash.sales?.sales_total), `${dash.sales?.sales_count || 0} sales`]
  ];
  return <>
    <div className="stat-grid">{stats.map(([Icon, label, value, note]) => <article className="stat" key={label}><div className="stat-top"><span>{label}</span><Icon size={18} /></div><strong>{value}</strong><small>{note}</small></article>)}</div>
    <div className="overview-grid"><section className="panel"><div className="panel-heading"><div><span className="eyebrow">INVENTORY WATCH</span><h2>Reorder attention</h2></div><Boxes size={18} /></div>
      {data.inventory.filter(item => Number(item.quantity) <= Number(item.minimum_quantity)).length ? data.inventory.filter(item => Number(item.quantity) <= Number(item.minimum_quantity)).map(item => <div className="alert-row" key={item.id}><span className="alert-dot" /><div><b>{item.name}</b><small>{item.quantity} {item.unit} remaining · min {item.minimum_quantity}</small></div><span className="warning-label">LOW</span></div>) : <Empty>Stock levels are healthy.</Empty>}
    </section><section className="panel"><div className="panel-heading"><div><span className="eyebrow">LATEST CHANGES</span><h2>Activity</h2></div><Activity size={18} /></div>
      {dash.activity?.length ? dash.activity.map(item => <div className="activity-row" key={`${item.description}-${item.created_at}`}><span className="activity-mark"><ClipboardList size={15} /></span><div><b>{item.description}</b><small>{new Date(item.created_at).toLocaleString('en-GB')}</small></div></div>) : <Empty>No activity recorded yet.</Empty>}
    </section></div>
  </>;
}

function CropsPage({ data, submit, mutate, remove, isAdmin }) {
  return <>
    <details className="form-disclosure"><summary><Plus size={17} /> Add crop</summary><form className="form-grid" onSubmit={submit('/crops', 'POST', 'Crop added.')}>
      <Field label="Crop name" name="name" /><Field label="Farm location" name="location" /><Field label="Planting date" name="planting_date" type="date" defaultValue={today()} /><Field label="Expected harvest" name="expected_harvest_date" type="date" defaultValue={today()} /><SelectField label="Growth status" name="status" options={['Planned', 'Growing', 'Ready', 'Harvested']} /><button className="primary">Save crop</button>
    </form></details>
    {data.crops.length ? <div className="record-list">{data.crops.map(crop => <article className="record-card crop-card" key={crop.id}>
      <div className="record-head"><span className="record-icon green"><Crop size={19} /></span><div className="record-title"><h2>{crop.name}</h2><p>{crop.location} <span>·</span> {readableDate(crop.planting_date)} to {readableDate(crop.expected_harvest_date)}</p></div><span className={`status status-${crop.status.toLowerCase()}`}>{crop.status}</span>{isAdmin && <button className="icon-button danger" aria-label={`Delete ${crop.name}`} onClick={() => remove(`/crops/${crop.id}`, crop.name)}><Trash2 size={16} /></button>}</div>
      <div className="crop-numbers"><span><b>{Number(crop.harvested || 0).toLocaleString()}</b><small>Harvested</small></span><span><b>{Number(crop.available || 0).toLocaleString()}</b><small>Available</small></span></div>
      <details className="inline-disclosure"><summary>Edit crop details</summary><form className="form-grid compact" onSubmit={submit(`/crops/${crop.id}`, 'PUT', 'Crop details saved.')}>
        <Field label="Crop name" name="name" defaultValue={crop.name} /><Field label="Farm location" name="location" defaultValue={crop.location} /><Field label="Planting date" name="planting_date" type="date" defaultValue={String(crop.planting_date).slice(0, 10)} /><Field label="Expected harvest" name="expected_harvest_date" type="date" defaultValue={String(crop.expected_harvest_date).slice(0, 10)} /><SelectField label="Growth status" name="status" options={['Planned', 'Growing', 'Ready', 'Harvested']} defaultValue={crop.status} /><button className="secondary">Save changes</button>
      </form></details>
      <div className="history-block"><h3>Harvest history</h3>{data.harvests.filter(harvest => String(harvest.crop_id) === String(crop.id)).length ? data.harvests.filter(harvest => String(harvest.crop_id) === String(crop.id)).map(harvest => <div className="history-row" key={harvest.id}><span>{readableDate(harvest.harvest_date)} <small>{harvest.notes || ''}</small></span><b>{harvest.quantity} {harvest.unit}</b></div>) : <p className="muted">No harvests recorded.</p>}</div>
      <details className="inline-disclosure"><summary><Plus size={15} /> Record harvest</summary><form className="form-grid compact" onSubmit={submit(`/crops/${crop.id}/harvests`, 'POST', 'Harvest saved to crop and produce inventory.')}>
        <Field label="Quantity" name="quantity" type="number" min="0.01" step="0.01" /><Field label="Unit" name="unit" defaultValue="bags" /><Field label="Harvest date" name="harvest_date" type="date" defaultValue={today()} /><Field label="Notes" name="notes" required={false} /><button className="primary">Save harvest</button>
      </form></details>
    </article>)}</div> : <Empty>No crops yet. Add the first crop to begin a production record.</Empty>}
  </>;
}

function CustomersPage({ data, submit, remove, isAdmin }) {
  return <>
    <details className="form-disclosure"><summary><Plus size={17} /> Add customer</summary><form className="form-grid" onSubmit={submit('/customers', 'POST', 'Customer added.')}>
      <Field label="Customer name" name="name" /><Field label="Phone" name="phone" required={false} /><Field label="Email" name="email" type="email" required={false} /><Field label="Address" name="address" required={false} /><button className="primary">Save customer</button>
    </form></details>
    <section className="panel table-panel"><div className="panel-heading"><div><span className="eyebrow">CUSTOMER DIRECTORY</span><h2>{data.customers.length} customers</h2></div><Users size={18} /></div>
      {data.customers.length ? <div className="table-scroll"><table><thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>Address</th>{isAdmin && <th />}</tr></thead><tbody>{data.customers.map(customer => <tr key={customer.id}><td><b>{customer.name}</b></td><td>{customer.phone || '—'}</td><td>{customer.email || '—'}</td><td>{customer.address || '—'}</td>{isAdmin && <td className="actions-cell"><button className="icon-button danger" aria-label={`Delete ${customer.name}`} onClick={() => remove(`/customers/${customer.id}`, customer.name)}><Trash2 size={16} /></button></td>}</tr>)}</tbody></table></div> : <Empty>No customers added yet.</Empty>}
    </section>
  </>;
}

function LivestockPage({ data, submit, mutate, remove, isAdmin }) {
  return <>
    <details className="form-disclosure"><summary><Plus size={17} /> Register animals</summary><form className="form-grid" onSubmit={submit('/animals', 'POST', 'Animals registered.')}><Field label="Animal type" name="type" /><Field label="Quantity" name="quantity" type="number" min="1" step="1" /><button className="primary">Register animals</button></form></details>
    <div className="record-list">{data.animals.length ? data.animals.map(animal => <article className="record-card" key={animal.id}>
      <div className="record-head"><span className="record-icon amber"><PawPrint size={19} /></span><div className="record-title"><h2>{animal.type}</h2><p>{animal.quantity} animals · {animal.feedings?.length ? `Last fed ${readableDate(animal.feedings[0].feeding_date)}` : 'No feeding recorded'}</p></div>{isAdmin && <button className="icon-button danger" aria-label={`Delete ${animal.type}`} onClick={() => remove(`/animals/${animal.id}`, animal.type)}><Trash2 size={16} /></button>}</div>
      <div className="care-grid"><section><h3>Health and vaccination</h3>{animal.notes?.length ? animal.notes.map(note => <div className="history-row" key={note.id}><span>{readableDate(note.note_date)} · {note.note_type}<small>{note.note}</small></span></div>) : <p className="muted">No notes recorded.</p>}
        <details className="inline-disclosure"><summary>Add care note</summary><form className="form-grid compact" onSubmit={submit(`/animals/${animal.id}/notes`, 'POST', 'Care note saved.')}><SelectField label="Type" name="note_type" options={['Health', 'Vaccination']} /><Field label="Date" name="note_date" type="date" defaultValue={today()} /><Field label="Note" name="note" /><button className="secondary">Save note</button></form></details>
      </section><section><h3>Feeding history</h3>{animal.feedings?.length ? animal.feedings.map(feeding => <div className="history-row" key={feeding.id}><span>{readableDate(feeding.feeding_date)}</span><b>{feeding.notes || 'Fed'}</b></div>) : <p className="muted">No feeding recorded.</p>}
        <details className="inline-disclosure"><summary>Record feeding</summary><form className="form-grid compact" onSubmit={submit(`/animals/${animal.id}/feedings`, 'POST', 'Feeding recorded.')}><Field label="Feeding date" name="feeding_date" type="date" defaultValue={today()} /><Field label="Notes" name="notes" required={false} /><button className="secondary">Save feeding</button></form></details>
      </section></div>
      <div className="animal-actions"><span>Quantity adjustment</span><button className="secondary small" onClick={() => mutate(`/animals/${animal.id}/quantity`, 'PATCH', { change: 1 }, 'Birth recorded.')}>Record birth +1</button><button className="secondary small" onClick={() => mutate(`/animals/${animal.id}/quantity`, 'PATCH', { change: -1 }, 'One animal removed.')}>Record death/sale −1</button></div>
    </article>) : <Empty>No livestock registered.</Empty>}</div>
  </>;
}

function InventoryPage({ data, submit, mutate, remove, isAdmin }) {
  return <>
    <details className="form-disclosure"><summary><Plus size={17} /> Add inventory item</summary><form className="form-grid" onSubmit={submit('/inventory', 'POST', 'Inventory item added.')}>
      <Field label="Item name" name="name" /><Field label="Unit" name="unit" placeholder="bags, kg, litres" /><Field label="Opening quantity" name="quantity" type="number" min="0" step="0.01" defaultValue="0" /><Field label="Minimum quantity" name="minimum_quantity" type="number" min="0" step="0.01" defaultValue="0" /><Field label="Opening stock date" name="transaction_date" type="date" defaultValue={today()} /><button className="primary">Save item</button>
    </form></details>
    <div className="record-list">{data.inventory.length ? data.inventory.map(item => <article className="record-card" key={item.id}>
      <div className="record-head"><span className="record-icon blue"><Boxes size={19} /></span><div className="record-title"><h2>{item.name}</h2><p>Minimum {item.minimum_quantity} {item.unit}</p></div><div className="stock-quantity"><b>{item.quantity}</b><small>{item.unit}</small></div>{isAdmin && <button className="icon-button danger" aria-label={`Delete ${item.name}`} onClick={() => remove(`/inventory/${item.id}`, item.name)}><Trash2 size={16} /></button>}</div>
      <div className="movement-grid"><form className="movement-form" onSubmit={event => { event.preventDefault(); const f = event.currentTarget; const body = Object.fromEntries(new FormData(f)); mutate(`/inventory/${item.id}/transactions`, 'POST', { ...body, transaction_type: 'purchase' }, 'Purchase recorded.').then(saved => { if (saved) f.reset(); }); }}><strong><ArrowDownToLine size={15} /> Add stock</strong><Field label="Quantity" name="quantity" type="number" min="0.01" step="0.01" /><Field label="Date" name="transaction_date" type="date" defaultValue={today()} /><button className="secondary small">Save purchase</button></form>
        <form className="movement-form" onSubmit={event => { event.preventDefault(); const f = event.currentTarget; const body = Object.fromEntries(new FormData(f)); mutate(`/inventory/${item.id}/transactions`, 'POST', { ...body, transaction_type: 'use' }, 'Usage recorded.').then(saved => { if (saved) f.reset(); }); }}><strong><ArrowUpFromLine size={15} /> Record usage</strong><Field label="Quantity" name="quantity" type="number" min="0.01" step="0.01" /><Field label="Date" name="transaction_date" type="date" defaultValue={today()} /><button className="secondary small">Save usage</button></form></div>
      <div className="history-block"><h3>Movement history</h3>{data.transactions.filter(transaction => String(transaction.inventory_item_id) === String(item.id)).length ? data.transactions.filter(transaction => String(transaction.inventory_item_id) === String(item.id)).map(transaction => <div className="history-row" key={transaction.id}><span>{readableDate(transaction.transaction_date)} · {transaction.transaction_type === 'purchase' ? 'Purchased' : 'Used'} {transaction.quantity} {transaction.unit}<small>{transaction.notes || ''}</small></span><b>Balance {transaction.balance_after} {transaction.unit}</b></div>) : <p className="muted">No stock movements recorded.</p>}</div>
    </article>) : <Empty>No inventory items added.</Empty>}</div>
  </>;
}

function SalesPage({ data, submit, mutate }) {
  const availableCrops = data.crops.filter(crop => Number(crop.available) > 0);
  return <>
    {availableCrops.length ? <details className="form-disclosure" open><summary><Plus size={17} /> Record sale</summary><form className="form-grid" onSubmit={submit('/sales', 'POST', 'Sale recorded and produce balance updated.')}>
      <SelectField label="Produce" name="crop_id" options={availableCrops.map(crop => ({ value: crop.id, label: `${crop.name} · ${crop.available} bags available` }))} /><SelectField label="Customer" name="customer_id" options={[{ value: '', label: 'Walk-in customer' }, ...data.customers.map(customer => ({ value: customer.id, label: customer.name }))]} /><Field label="Quantity" name="quantity" type="number" min="0.01" step="0.01" /><Field label="Unit price (₦)" name="unit_price" type="number" min="0.01" step="0.01" /><Field label="Sale date" name="sale_date" type="date" defaultValue={today()} /><SelectField label="Payment" name="payment_status" options={['Paid', 'Pending']} /><button className="primary">Save sale</button>
    </form></details> : <Empty>Record a harvest before creating a sale.</Empty>}
    <section className="panel table-panel"><div className="panel-heading"><div><span className="eyebrow">SALES LEDGER</span><h2>Sales history</h2></div><Receipt size={18} /></div>
      {data.sales.length ? <div className="table-scroll"><table><thead><tr><th>Date</th><th>Customer</th><th>Produce</th><th className="numeric">Quantity</th><th className="numeric">Total</th><th>Payment</th></tr></thead><tbody>{data.sales.map(sale => <tr key={sale.id}><td>{readableDate(sale.sale_date)}</td><td>{sale.customer_name || 'Walk-in'}</td><td>{sale.crop_name || 'Removed crop'}</td><td className="numeric">{sale.quantity}</td><td className="numeric">{money(sale.total)}</td><td>{sale.payment_status === 'Pending' ? <button className="status status-pending" onClick={() => mutate(`/sales/${sale.id}/payment`, 'PATCH', { payment_status: 'Paid' }, 'Payment marked as received.')}>Pending · mark paid</button> : <span className="status status-paid">Paid</span>}</td></tr>)}</tbody></table></div> : <Empty>No sales recorded yet.</Empty>}
    </section>
  </>;
}

function ReportsPage({ data, submit, isAdmin }) {
  const report = data.reports || {};
  const sales = Number(report.sales?.total || 0);
  const expenses = Number(report.expenses || 0);
  return <>
    <div className="report-summary"><div><small>Gross sales</small><b>{money(sales)}</b></div><div><small>Received</small><b>{money(report.sales?.received)}</b></div><div><small>Expenses</small><b>{money(expenses)}</b></div><div><small>Profit / loss</small><b className={sales - expenses < 0 ? 'negative' : 'positive'}>{money(sales - expenses)}</b></div></div>
    <div className="reports-grid"><section className="panel"><div className="panel-heading"><div><span className="eyebrow">PRODUCTION</span><h2>Crop harvest totals</h2></div><Crop size={18} /></div>{report.production?.length ? report.production.map(crop => <div className="history-row" key={crop.id}><span>{crop.name}<small>{crop.status}</small></span><b>{crop.harvested} bags</b></div>) : <Empty>No production records yet.</Empty>}</section>
      <section className="panel"><div className="panel-heading"><div><span className="eyebrow">COST TRACKING</span><h2>Expenses</h2></div><DollarSign size={18} /></div>{isAdmin && <form className="form-grid compact" onSubmit={submit('/expenses', 'POST', 'Expense added.')}><Field label="Description" name="description" /><Field label="Amount (₦)" name="amount" type="number" min="0.01" step="0.01" /><Field label="Date" name="expense_date" type="date" defaultValue={today()} /><button className="primary">Add expense</button></form>}{!isAdmin && <p className="muted">Only administrators can add expenses.</p>}{data.expenses.map(expense => <div className="history-row" key={expense.id}><span>{expense.description}<small>{readableDate(expense.expense_date)}</small></span><b>{money(expense.amount)}</b></div>)}</section></div>
  </>;
}

function UsersPage({ data, submit, mutate, currentUser }) {
  return <>
    <details className="form-disclosure"><summary><Plus size={17} /> Create user account</summary><form className="form-grid" onSubmit={submit('/users', 'POST', 'User account created.')}><Field label="Username" name="username" /><Field label="Temporary password" name="password" type="password" minLength="12" autoComplete="new-password" /><SelectField label="Role" name="role" options={['Farm worker', 'Administrator']} /><button className="primary">Create account</button></form><p className="form-footnote">Passwords must be at least 12 characters. They are stored as hashes.</p></details>
    <section className="panel table-panel"><div className="panel-heading"><div><span className="eyebrow">ACCESS CONTROL</span><h2>User accounts</h2></div><ShieldCheck size={18} /></div>
      <div className="table-scroll"><table><thead><tr><th>Username</th><th>Role</th><th>Status</th><th>Reset password</th><th /></tr></thead><tbody>{data.users.map(account => <tr key={account.id}><td><b>{account.username}</b>{Number(account.id) === Number(currentUser.id) && <small className="self-label">You</small>}</td><td><select value={account.role} disabled={Number(account.id) === Number(currentUser.id)} onChange={event => mutate(`/users/${account.id}`, 'PATCH', { role: event.target.value }, 'User role updated.')}><option>Farm worker</option><option>Administrator</option></select></td><td><button className={`status ${account.active ? 'status-paid' : 'status-pending'}`} disabled={Number(account.id) === Number(currentUser.id)} onClick={() => mutate(`/users/${account.id}`, 'PATCH', { active: !account.active }, account.active ? 'User deactivated.' : 'User activated.')}>{account.active ? 'Active' : 'Inactive'}</button></td><td><form className="reset-form" onSubmit={event => { event.preventDefault(); const f = event.currentTarget; const password = new FormData(f).get('password'); mutate(`/users/${account.id}`, 'PATCH', { password }, 'Password reset.').then(saved => { if (saved) f.reset(); }); }}><input name="password" type="password" minLength="12" placeholder="New password" required autoComplete="new-password" /><button className="secondary small">Reset</button></form></td><td>{Number(account.id) !== Number(currentUser.id) && account.active && <button className="icon-button danger" aria-label={`Deactivate ${account.username}`} onClick={() => mutate(`/users/${account.id}`, 'PATCH', { active: false }, 'User deactivated.')}><Trash2 size={16} /></button>}</td></tr>)}</tbody></table></div>
    </section>
  </>;
}

export default App;
