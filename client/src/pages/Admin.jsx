import { useEffect, useState } from 'react';
import { api, rupees } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';

const blank = { name: '', description: '', price: '', mrp: '', category: '', stock: '', image: '' };

export default function Admin() {
  const { user } = useAuth();
  const token = user.token;
  const [tab, setTab] = useState('products');
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState(null);
  const [err, setErr] = useState('');

  const load = () => {
    api('/products').then(setProducts).catch((e) => setErr(e.message));
    api('/orders', { token }).then(setOrders).catch((e) => setErr(e.message));
  };
  useEffect(load, []);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const save = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      const body = { ...form, price: Number(form.price), mrp: Number(form.mrp) || 0, stock: Number(form.stock) };
      await api(editing ? `/products/${editing}` : '/products', { method: editing ? 'PUT' : 'POST', token, body });
      setForm(blank);
      setEditing(null);
      load();
    } catch (e2) { setErr(e2.message); }
  };

  const del = async (id) => {
    if (!confirm('Delete this product?')) return;
    await api(`/products/${id}`, { method: 'DELETE', token });
    load();
  };

  const setStatus = async (id, status) => {
    await api(`/orders/${id}/status`, { method: 'PUT', token, body: { status } });
    load();
  };

  return (
    <>
      <h2>Admin</h2>
      <div className="tabs">
        <button className={tab === 'products' ? 'on' : ''} onClick={() => setTab('products')}>Products ({products.length})</button>
        <button className={tab === 'orders' ? 'on' : ''} onClick={() => setTab('orders')}>Orders ({orders.length})</button>
      </div>
      {err && <p className="error">{err}</p>}

      {tab === 'products' && (
        <>
          <form onSubmit={save} className="form admin-form">
            <input required placeholder="Name" value={form.name} onChange={set('name')} />
            <input required type="number" min="0" placeholder="Price (₹)" value={form.price} onChange={set('price')} />
            <input type="number" min="0" placeholder="M.R.P. (₹), optional" value={form.mrp} onChange={set('mrp')} />
            <input required placeholder="Category" value={form.category} onChange={set('category')} />
            <input required type="number" min="0" placeholder="Stock" value={form.stock} onChange={set('stock')} />
            <input placeholder="Image URL" value={form.image} onChange={set('image')} />
            <input placeholder="Description" value={form.description} onChange={set('description')} />
            <div className="row gap">
              <button className="btn">{editing ? 'Save changes' : 'Add product'}</button>
              {editing && <button type="button" className="link" onClick={() => { setEditing(null); setForm(blank); }}>Cancel</button>}
            </div>
          </form>
          <div className="scroll">
            <table>
              <thead><tr><th>Name</th><th>Category</th><th>Price</th><th>Stock</th><th></th></tr></thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p._id}>
                    <td>{p.name}</td><td>{p.category}</td><td>{rupees(p.price)}</td><td>{p.stock}</td>
                    <td>
                      <button className="link" onClick={() => { setEditing(p._id); setForm({ name: p.name, description: p.description, price: p.price, mrp: p.mrp || '', category: p.category, stock: p.stock, image: p.image }); window.scrollTo(0, 0); }}>Edit</button>{' '}
                      <button className="link danger" onClick={() => del(p._id)}>Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'orders' && (
        orders.length === 0 ? <p className="empty">No orders yet.</p> :
        orders.map((o) => (
          <div className="order" key={o._id}>
            <div className="row">
              <strong>#{o._id.slice(-6)} · {o.user?.name} ({o.user?.email})</strong>
              <select value={o.status} onChange={(e) => setStatus(o._id, e.target.value)} aria-label="Order status">
                {['Awaiting payment', 'Placed', 'Shipped', 'Delivered', 'Cancelled', 'Payment issue'].map((s) => <option key={s}>{s}</option>)}
              </select>
            </div>
            {o.items.map((i, k) => <p key={k}>{i.qty} × {i.name}</p>)}
            <p><strong>{rupees(o.total)}</strong> · {o.paymentMethod} ({o.paymentStatus}) · {o.address.fullName}, {o.address.phone}, {o.address.line}, {o.address.city} {o.address.pincode}</p>
          </div>
        ))
      )}
    </>
  );
}
