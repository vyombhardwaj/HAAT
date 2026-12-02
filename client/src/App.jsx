import { useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { api } from './api.js';
import { useAuth } from './context/AuthContext.jsx';
import { useCart } from './context/CartContext.jsx';
import Home from './pages/Home.jsx';
import Product from './pages/Product.jsx';
import Cart from './pages/Cart.jsx';
import { Login, Register } from './pages/Auth.jsx';
import Orders from './pages/Orders.jsx';
import Admin from './pages/Admin.jsx';

function Guard({ children, admin }) {
  const { user, ready } = useAuth();
  if (!ready) return <p className="empty">Checking your sign-in...</p>;
  if (!user) return <Navigate to="/login" replace />;
  if (admin && !user.isAdmin) return <Navigate to="/" replace />;
  return children;
}

function Header() {
  const { user, logout } = useAuth();
  const { count } = useCart();
  const nav = useNavigate();
  const [cats, setCats] = useState([]);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');

  useEffect(() => { api('/products/categories').then(setCats).catch(() => {}); }, []);
  const search = (e) => { e.preventDefault(); nav('/?' + new URLSearchParams({ q, category: cat })); };

  return (
    <>
      <header className="top">
        <Link to="/" className="logo">haat<span>.in</span></Link>
        <form className="search" onSubmit={search}>
          <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Search category">
            <option value="">All</option>
            {cats.map((c) => <option key={c}>{c}</option>)}
          </select>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search Haat" aria-label="Search products" />
          <button aria-label="Search">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#131921" strokeWidth="2.4" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5 21 21" /></svg>
          </button>
        </form>
        <div className="acct">
          {user ? (
            <button className="hbtn" onClick={async () => { await logout(); nav('/'); }}><small>Hello, {user.name.split(' ')[0]}</small><b>Sign out</b></button>
          ) : (
            <Link to="/login"><small>Hello, sign in</small><b>Account</b></Link>
          )}
          <Link to="/orders"><small>Returns</small><b>& Orders</b></Link>
          <Link to="/cart" className="cartlink" aria-label={`Cart, ${count} items`}>
            <svg width="34" height="30" viewBox="0 0 34 30" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 3h4l3 15h15l3-11H8" /><circle cx="12" cy="24" r="2" /><circle cx="22" cy="24" r="2" /></svg>
            <span className="cnt">{count}</span><b>Cart</b>
          </Link>
        </div>
      </header>
      <nav className="sub">
        <Link to="/">All products</Link>
        {cats.map((c) => <Link key={c} to={`/?category=${encodeURIComponent(c)}`}>{c}</Link>)}
        {user?.isAdmin && <Link to="/admin" className="adm">Admin panel</Link>}
      </nav>
    </>
  );
}

export default function App() {
  return (
    <>
      <Header />
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/product/:id" element={<Product />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/owner" element={<Navigate to="/login" replace />} />
          <Route path="/orders" element={<Guard><Orders /></Guard>} />
          <Route path="/admin" element={<Guard admin><Admin /></Guard>} />
          <Route path="*" element={<p className="empty">This page does not exist. <Link to="/">Go to the home page</Link></p>} />
        </Routes>
      </main>
      <button className="totop" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>Back to top</button>
      <footer className="foot">Thoughtful finds for everyday life · Cash on delivery and secure online payments</footer>
    </>
  );
}
