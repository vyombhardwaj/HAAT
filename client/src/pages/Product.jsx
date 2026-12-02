import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, discount, onImgError, rupees } from '../api.js';
import { useCart } from '../context/CartContext.jsx';
import { Price, Stars } from '../ui.jsx';

export default function Product() {
  const { id } = useParams();
  const { add } = useCart();
  const nav = useNavigate();
  const [p, setP] = useState(null);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => { setAdded(false); api(`/products/${id}`).then(setP).catch((e) => setErr(e.message)); }, [id]);

  if (err) return <p className="empty">{err}</p>;
  if (!p) return <p className="empty">Loading...</p>;
  const d = discount(p);

  return (
    <div className="pdp">
      <div className="pimg"><img src={p.image} alt={p.name} onError={onImgError} /></div>

      <div className="pinfo">
        <h1>{p.name}</h1>
        <Stars rating={p.rating} count={p.numReviews} />
        <hr />
        <div>
          {d > 0 && <span className="neg">-{d}%</span>} <Price value={p.price} big />
        </div>
        {p.mrp > p.price && <p className="mrp">M.R.P.: <s>{rupees(p.mrp)}</s></p>}
        <small className="muted">Inclusive of all taxes</small>
        <hr />
        <h3>About this item</h3>
        <p>{p.description}</p>
        <p className="muted">Category: {p.category}</p>
      </div>

      <aside className="buybox">
        <Price value={p.price} big />
        <p className="del">FREE delivery in 3 to 5 days</p>
        {p.stock > 0 ? <p className="instock">In stock</p> : <p className="oos">Currently unavailable</p>}
        {p.stock > 0 && (
          <>
            <label>Quantity: <select value={qty} onChange={(e) => setQty(Number(e.target.value))}>
              {Array.from({ length: Math.min(p.stock, 10) }, (_, i) => <option key={i + 1}>{i + 1}</option>)}
            </select></label>
            <button className="btn-cart" onClick={() => { add(p, qty); setAdded(true); }}>Add to Cart</button>
            <button className="btn-buy" onClick={() => { add(p, qty); nav('/cart'); }}>Buy Now</button>
            {added && <p className="ok">Added to your cart.</p>}
          </>
        )}
        <p className="muted small">Cash on delivery or secure online payment<br />Sold by: Haat</p>
      </aside>
    </div>
  );
}
