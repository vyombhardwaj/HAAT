import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, discount, onImgError, rupees } from '../api.js';
import { Price, Stars } from '../ui.jsx';

export default function Home() {
  const [sp] = useSearchParams();
  const q = sp.get('q') || '';
  const category = sp.get('category') || '';
  const [sort, setSort] = useState('new');
  const [products, setProducts] = useState([]);
  const [state, setState] = useState('loading');
  const filtered = q || category;

  useEffect(() => {
    setState('loading');
    api('/products?' + new URLSearchParams({ q, category, sort }))
      .then((d) => { setProducts(d); setState('ready'); })
      .catch(() => setState('error'));
  }, [q, category, sort]);

  const tiles = [];
  if (!filtered) for (const p of products) if (!tiles.find((t) => t.category === p.category)) tiles.push(p);

  return (
    <>
      {!filtered && (
        <section className="banner">
          <span className="eyebrow">A little something for every day</span>
          <h1>Good things, picked for everyday living.</h1>
          <p>Find your next favourite across clothing, home, tech and more.</p>
          <a className="banner-link" href="#shop">Explore the collection <span aria-hidden="true">↓</span></a>
        </section>
      )}

      {!filtered && state === 'ready' && (
        <section className="tiles">
          {tiles.slice(0, 4).map((p) => (
            <Link key={p.category} to={`/?category=${encodeURIComponent(p.category)}`} className="tile">
              <h2>Shop {p.category}</h2>
              <img src={p.image} alt="" onError={onImgError} />
              <span>See more</span>
            </Link>
          ))}
        </section>
      )}

      <div className="resbar">
        <span>
          {state === 'ready' ? `${products.length} results` : ' '}
          {q && <> for <b>"{q}"</b></>}{category && <> in <b>{category}</b></>}
        </span>
        <label>Sort by: <select value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="new">Newest arrivals</option>
          <option value="low">Price: low to high</option>
          <option value="high">Price: high to low</option>
        </select></label>
      </div>

      {state === 'error' && <p className="empty">Could not load products. Check that the server is running.</p>}
      {state === 'loading' && <p className="empty">Loading...</p>}
      {state === 'ready' && products.length === 0 && <p className="empty">No results found. Try a different word or category.</p>}

      <div className="grid" id="shop">
        {state === 'ready' && products.map((p) => (
          <Link to={`/product/${p._id}`} className="card" key={p._id}>
            <div className="imgbox"><img src={p.image} alt={p.name} loading="lazy" onError={onImgError} /></div>
            <h3>{p.name}</h3>
            <Stars rating={p.rating} count={p.numReviews} />
            <div>
              <Price value={p.price} big />
              {p.mrp > p.price && <> <small className="mrp">M.R.P.: <s>{rupees(p.mrp)}</s></small> <small className="off">({discount(p)}% off)</small></>}
            </div>
            <small className="del">FREE delivery by Haat</small>
            {p.stock === 0 && <small className="oos">Currently unavailable</small>}
          </Link>
        ))}
      </div>
    </>
  );
}
