import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, onImgError, rupees } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Could not load Razorpay checkout. Check your internet connection and try again.'));
    document.body.appendChild(script);
  });
}

export default function Cart() {
  const { items, setQty, remove, clear, total, count } = useCart();
  const { user } = useAuth();
  const nav = useNavigate();
  const [addr, setAddr] = useState({ fullName: user?.name || '', phone: '', line: '', city: '', pincode: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('cod');
  const [paymentConfig, setPaymentConfig] = useState(null);
  const set = (k) => (e) => setAddr({ ...addr, [k]: e.target.value });

  useEffect(() => {
    api('/orders/payment-config')
      .then(setPaymentConfig)
      .catch((error) => setPaymentConfig({ razorpayEnabled: false, error: error.message }));
  }, []);

  if (items.length === 0)
    return (
      <div className="box empty-cart">
        <h1>Your Haat Cart is empty</h1>
        <Link to="/">Continue shopping</Link>
      </div>
    );

  const place = async (e) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const body = {
        items: items.map(({ product, qty }) => ({ product, qty })),
        address: addr,
        paymentMethod,
      };
      if (paymentMethod === 'cod') {
        const order = await api('/orders', { method: 'POST', token: user.token, body });
        clear();
        nav('/orders', { state: { emailSent: order.confirmationEmailSent, email: user.email } });
        return;
      }

      await loadRazorpay();
      const payment = await api('/orders', { method: 'POST', token: user.token, body });
      let cleanupStarted = false;
      let paymentCompleted = false;
      const cancelPendingPayment = async (message) => {
        if (cleanupStarted) return;
        cleanupStarted = true;
        try {
          await api(`/orders/${payment.orderId}/pending-payment`, { method: 'DELETE', token: user.token });
          setErr(message);
        } catch (error) {
          setErr(error.message);
        } finally {
          setBusy(false);
        }
      };
      const checkout = new window.Razorpay({
        key: payment.keyId,
        amount: payment.amount,
        currency: payment.currency,
        name: 'Haat',
        description: 'Complete your order',
        order_id: payment.razorpayOrderId,
        prefill: { name: addr.fullName, email: user.email, contact: addr.phone },
        theme: { color: '#131921' },
        handler: async (result) => {
          paymentCompleted = true;
          setBusy(true);
          try {
            const order = await api(`/orders/${payment.orderId}/verify-payment`, {
              method: 'POST',
              token: user.token,
              body: result,
            });
            clear();
            nav('/orders', { state: { emailSent: order.confirmationEmailSent, email: user.email } });
          } catch (error) {
            setErr(error.message);
            setBusy(false);
          }
        },
        modal: {
          ondismiss: () => {
            if (!paymentCompleted) cancelPendingPayment('Payment was cancelled. You can try again.');
          },
        },
      });
      checkout.on('payment.failed', (failure) => {
        cancelPendingPayment(failure.error?.description || 'Payment was not completed. You can try again.');
      });
      checkout.open();
    } catch (e2) {
      setErr(e2.message);
      setBusy(false);
    }
  };

  return (
    <div className="cartpage">
      <section className="box">
        <div className="row"><h1>Shopping Cart</h1><span className="muted">Price</span></div>
        {items.map((i) => (
          <div className="line" key={i.product}>
            <Link to={`/product/${i.product}`}><img src={i.image} alt="" onError={onImgError} /></Link>
            <div className="grow">
              <Link to={`/product/${i.product}`} className="ttl">{i.name}</Link>
              <p className="instock">In stock</p>
              <p className="muted small">Eligible for FREE delivery</p>
              <div className="ctl">
                <select value={i.qty} onChange={(e) => setQty(i.product, Number(e.target.value))} aria-label={`Quantity of ${i.name}`}>
                  {Array.from({ length: Math.min(i.stock, 10) }, (_, k) => <option key={k + 1}>{k + 1}</option>)}
                </select>
                <button className="link" onClick={() => remove(i.product)}>Delete</button>
              </div>
            </div>
            <b>{rupees(i.price * i.qty)}</b>
          </div>
        ))}
        <p className="subtotal">Subtotal ({count} {count === 1 ? 'item' : 'items'}): <b>{rupees(total)}</b></p>
      </section>

      <aside className="box">
        <p className="subtotal left">Subtotal ({count} {count === 1 ? 'item' : 'items'}): <b>{rupees(total)}</b></p>
        <p className="del">Your order qualifies for FREE delivery.</p>
        {!user ? (
          <>
            <p>Sign in to place your order.</p>
            <Link to="/login" state={{ from: '/cart' }} className="btn-cart block">Sign in to continue</Link>
          </>
        ) : (
          <form onSubmit={place} className="form">
            <h3>Delivery address</h3>
            <input required placeholder="Full name" value={addr.fullName} onChange={set('fullName')} />
            <input required placeholder="Mobile number" pattern="[0-9]{10}" title="10-digit mobile number" value={addr.phone} onChange={set('phone')} />
            <input required placeholder="Flat, house no., street, area" value={addr.line} onChange={set('line')} />
            <input required placeholder="Town / city" value={addr.city} onChange={set('city')} />
            <input required placeholder="Pincode (6 digits)" pattern="[0-9]{6}" title="6-digit pincode" value={addr.pincode} onChange={set('pincode')} />
            <fieldset className="payment-methods">
              <legend>Choose payment method</legend>
              <label>
                <input type="radio" name="paymentMethod" value="cod" checked={paymentMethod === 'cod'} onChange={() => setPaymentMethod('cod')} />
                <span><b>Cash on delivery</b><small>Pay when your order arrives</small></span>
              </label>
              <label className={!paymentConfig?.razorpayEnabled ? 'disabled' : ''}>
                <input
                  type="radio"
                  name="paymentMethod"
                  value="razorpay"
                  checked={paymentMethod === 'razorpay'}
                  disabled={!paymentConfig?.razorpayEnabled}
                  onChange={() => setPaymentMethod('razorpay')}
                />
                <span>
                  <b>Pay online</b>
                  <small>{paymentConfig?.razorpayEnabled ? 'UPI, cards, net banking and more' : 'Online payments are not configured yet'}</small>
                </span>
              </label>
              {paymentConfig?.error && <small className="error">Could not check online payment availability: {paymentConfig.error}</small>}
            </fieldset>
            {err && <p className="error">{err}</p>}
            <button className="btn-cart" disabled={busy || (paymentMethod === 'razorpay' && !paymentConfig?.razorpayEnabled)}>
              {busy ? 'Processing...' : paymentMethod === 'cod' ? 'Place your order' : `Pay ${rupees(total)} securely`}
            </button>
          </form>
        )}
      </aside>
    </div>
  );
}
