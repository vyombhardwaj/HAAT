import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, rupees } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function Orders() {
  const { user } = useAuth();
  const location = useLocation();
  const [orders, setOrders] = useState(null);
  const [err, setErr] = useState('');
  const [trackingOrder, setTrackingOrder] = useState(null);

  useEffect(() => { api('/orders/mine', { token: user.token }).then(setOrders).catch((e) => setErr(e.message)); }, []);

  if (err) return <p className="empty">{err}</p>;
  if (!orders) return <p className="empty">Loading your orders...</p>;
  if (orders.length === 0) return <p className="empty">You have not placed any orders yet. <Link to="/">Start shopping</Link></p>;

  return (
    <>
      <h2>My orders</h2>
      {location.state?.emailSent === true && <p className="notice">Order confirmation sent to {location.state.email}.</p>}
      {location.state?.emailSent === false && <p className="notice warning">Your order was placed, but the confirmation email could not be sent. Please check the email service configuration.</p>}
      {orders.map((o) => (
        <div className="order" key={o._id}>
          <div className="row">
            <strong>Order #{o._id.slice(-6)}</strong>
            <span className={`status ${o.status}`}>{o.status}</span>
          </div>
          <small>{new Date(o.createdAt).toLocaleString('en-IN')}</small>
          {o.items.map((i, k) => <p key={k}>{i.qty} × {i.name} <span className="muted">({rupees(i.price)})</span></p>)}
          <p>
            <strong>Total {rupees(o.total)}</strong> · {
              o.paymentMethod === 'Razorpay'
                ? (o.paymentStatus === 'Paid' ? 'Paid online' : 'Online payment pending')
                : 'Cash on delivery'
            } · Deliver to {o.address.city} {o.address.pincode}
          </p>
          <button
            className="link track-toggle"
            aria-expanded={trackingOrder === o._id}
            onClick={() => setTrackingOrder(trackingOrder === o._id ? null : o._id)}
          >
            {trackingOrder === o._id ? 'Hide tracking' : 'Track order'}
          </button>
          {trackingOrder === o._id && (
            <ol className="tracking">
              {(o.statusHistory?.length ? o.statusHistory : [{ status: o.status, at: o.createdAt }]).map((step, index, history) => (
                <li className={index === history.length - 1 ? 'current' : 'complete'} key={`${step.status}-${step.at}`}>
                  <span className="track-dot" aria-hidden="true" />
                  <div>
                    <strong>{step.status}</strong>
                    <small>{new Date(step.at).toLocaleString('en-IN')}</small>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      ))}
    </>
  );
}
