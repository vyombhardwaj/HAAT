const rupees = (amount) => `₹${Number(amount).toLocaleString('en-IN')}`;

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);

export async function sendOrderConfirmation(order, email) {
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM) {
    console.error('Order confirmation email not sent: set RESEND_API_KEY and RESEND_FROM on the server.');
    return false;
  }

  const orderNumber = order.id.slice(-6);
  const itemRows = order.items.map((item) =>
    `<tr><td>${escapeHtml(item.qty)} × ${escapeHtml(item.name)}</td><td>${escapeHtml(rupees(item.price * item.qty))}</td></tr>`
  ).join('');
  const textItems = order.items.map((item) => `${item.qty} x ${item.name} — ${rupees(item.price * item.qty)}`).join('\n');
  const html = `
    <h1>Thanks for your order, ${escapeHtml(order.address.fullName)}!</h1>
    <p>We received order #${escapeHtml(orderNumber)}.</p>
    <table><tbody>${itemRows}</tbody></table>
    <p><strong>Total: ${escapeHtml(rupees(order.total))}</strong></p>
    <p>Delivering to: ${escapeHtml(order.address.line)}, ${escapeHtml(order.address.city)} ${escapeHtml(order.address.pincode)}</p>
    <p>Payment: ${escapeHtml(order.paymentMethod === 'Razorpay' ? 'Paid online' : 'Cash on delivery')}</p>
  `;
  const text = [
    `Thanks for your order, ${order.address.fullName}!`,
    `We received order #${orderNumber}.`,
    textItems,
    `Total: ${rupees(order.total)}`,
    `Delivering to: ${order.address.line}, ${order.address.city} ${order.address.pincode}`,
    `Payment: ${order.paymentMethod === 'Razorpay' ? 'Paid online' : 'Cash on delivery'}`,
  ].join('\n\n');

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM,
      to: [email],
      subject: `Haat order #${orderNumber} confirmed`,
      html,
      text,
    }),
  });
  if (!response.ok) {
    const detail = await response.text();
    console.error(`Order confirmation email failed (${response.status}): ${detail}`);
    return false;
  }
  return true;
}

export async function sendSecurityCode(email, code, purpose) {
  const subject = purpose === 'password-reset'
    ? 'Reset your Haat password'
    : purpose === 'admin-login'
      ? 'Your Haat owner sign-in code'
      : 'Your Haat sign-in code';
  const explanation = purpose === 'password-reset'
    ? 'Use this one-time code to reset your Haat password.'
    : purpose === 'admin-login'
      ? 'Use this one-time code to finish signing in to the Haat store owner account.'
      : 'Use this one-time code to sign in to your Haat account.';
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM) {
    if (process.env.NODE_ENV !== 'production' && process.env.AUTH_DEMO_OTP === 'true') {
      console.info(`[development OTP] ${purpose} code for ${email}: ${code}`);
      return true;
    }
    console.error('Authentication email not sent: configure Resend, or enable AUTH_DEMO_OTP in local development.');
    return false;
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM,
      to: [email],
      subject,
      html: `<p>${explanation}</p><p style="font-size:28px;font-weight:bold;letter-spacing:8px">${code}</p><p>This code expires in 10 minutes. If you did not request it, you can ignore this email.</p>`,
      text: `${explanation}\n\nYour code is ${code}\n\nThis code expires in 10 minutes. If you did not request it, you can ignore this email.`,
    }),
  });
  if (!response.ok) {
    console.error(`Authentication email failed (${response.status}): ${await response.text()}`);
    return false;
  }
  return true;
}
