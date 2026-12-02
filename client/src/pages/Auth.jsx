import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';

function AuthForm({ mode }) {
  const { login } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [view, setView] = useState(
    mode === 'register' ? 'register' : mode === 'owner' ? 'admin' : 'login'
  );
  const [recoveryAction, setRecoveryAction] = useState('reset');
  const [form, setForm] = useState({ name: '', email: '', password: '', code: '', accessCode: '', rememberMe: false });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));
  const setRememberMe = (event) => setForm((current) => ({ ...current, rememberMe: event.target.checked }));

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      if (view === 'forgot') {
        const signingIn = recoveryAction === 'signin';
        await api(signingIn ? '/auth/otp/request' : '/auth/password/forgot', {
          method: 'POST',
          body: { email: form.email },
        });
        setView(signingIn ? 'otp-verify' : 'reset');
        setMessage(signingIn
          ? 'If the account is eligible, a sign-in code was sent to its email. In local demo mode, check the backend terminal.'
          : 'If the account exists, a reset code was sent to its email. In local demo mode, check the backend terminal.');
        return;
      }
      if (view === 'reset') {
        const result = await api('/auth/password/reset', {
          method: 'POST',
          body: { email: form.email, code: form.code, password: form.password },
        });
        setView('login');
        setForm((current) => ({ ...current, password: '', code: '' }));
        setMessage(result.message);
        return;
      }
      if (view === 'otp-verify') {
        const user = await api('/auth/otp/verify', {
          method: 'POST',
          body: { email: form.email, code: form.code, rememberMe: form.rememberMe },
        });
        login(user);
        nav(loc.state?.from || '/');
        return;
      }

      const path = view === 'register' ? '/auth/register' : view === 'admin' ? '/auth/admin/login' : '/auth/login';
      const body = {
        email: form.email,
        password: form.password,
        rememberMe: form.rememberMe,
        ...(view === 'register' ? { name: form.name } : {}),
        ...(view === 'admin' ? { accessCode: form.accessCode } : {}),
      };
      const user = await api(path, { method: 'POST', body });
      login(user);
      nav(loc.state?.from || (user.isAdmin ? '/admin' : '/'));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const title = {
    login: 'Welcome back',
    register: 'Create your account',
    admin: 'Store owner sign-in',
    'otp-verify': 'Enter your sign-in code',
    forgot: 'Password assistance',
    reset: 'Choose a new password',
  }[view];

  return (
    <form onSubmit={submit} className="form narrow">
      <h2>{title}</h2>
      {view === 'register' && (
        <input required maxLength={100} placeholder="Full name" autoComplete="name" value={form.name} onChange={set('name')} />
      )}
      {['login', 'register', 'admin', 'otp-verify', 'forgot', 'reset'].includes(view) && (
        <input
          required
          type="email"
          autoComplete="email"
          placeholder="Email"
          value={form.email}
          onChange={set('email')}
          readOnly={view === 'otp-verify' || view === 'reset'}
        />
      )}
      {['login', 'register', 'admin', 'reset'].includes(view) && (
        <input
          required
          type="password"
          autoComplete={view === 'login' || view === 'admin' ? 'current-password' : 'new-password'}
          placeholder={view === 'login' || view === 'admin' ? 'Password' : 'New password (at least 12 characters)'}
          minLength={view === 'login' || view === 'admin' ? undefined : 12}
          maxLength={72}
          value={form.password}
          onChange={set('password')}
        />
      )}
      {view === 'admin' && (
        <input
          required
          type="password"
          autoComplete="one-time-code"
          placeholder="Private owner access code"
          value={form.accessCode}
          onChange={set('accessCode')}
        />
      )}
      {view === 'forgot' && (
        <fieldset className="recovery-options">
          <legend>Choose an option</legend>
          <label>
            <input type="radio" name="recovery-action" value="reset" checked={recoveryAction === 'reset'} onChange={() => setRecoveryAction('reset')} />
            <span>Reset my password</span>
          </label>
          <label>
            <input type="radio" name="recovery-action" value="signin" checked={recoveryAction === 'signin'} onChange={() => setRecoveryAction('signin')} />
            <span>Sign in with a one-time email code</span>
          </label>
        </fieldset>
      )}
      {['otp-verify', 'reset'].includes(view) && (
        <input
          required
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          placeholder="6-digit code"
          value={form.code}
          onChange={set('code')}
        />
      )}
      {['login', 'register', 'admin', 'otp-verify'].includes(view) && (
        <label className="remember-me">
          <input type="checkbox" checked={form.rememberMe} onChange={setRememberMe} />
          <span>Remember me on this device for 30 days</span>
        </label>
      )}
      {message && <p className="notice">{message}</p>}
      {error && <p className="error">{error}</p>}
      <button className="btn" disabled={busy}>
        {busy ? 'Please wait...' : view === 'otp-verify' ? 'Verify code and sign in' :
          view === 'forgot' ? recoveryAction === 'signin' ? 'Send sign-in code' : 'Send reset code' :
          view === 'reset' ? 'Reset password' :
          view === 'admin' ? 'Verify owner access' :
          view === 'register' ? 'Create account' : 'Sign in'}
      </button>
      <div className="auth-links">
        {view === 'login' && (
          <>
            <button type="button" className="link" onClick={() => { setError(''); setMessage(''); setView('forgot'); }}>Forgot password?</button>
            <p>New to Haat? <Link to="/register">Create an account</Link></p>
          </>
        )}
        {view === 'register' && <p>Already registered? <button type="button" className="link" onClick={() => setView('login')}>Sign in</button></p>}
        {view === 'admin' && <button type="button" className="link" onClick={() => setView('login')}>Back to customer sign-in</button>}
        {['otp-verify', 'forgot', 'reset'].includes(view) && (
          <button type="button" className="link" onClick={() => { setError(''); setMessage(''); setView('login'); }}>Back to sign-in</button>
        )}
      </div>
    </form>
  );
}

export const Login = () => <AuthForm mode="login" />;
export const Register = () => <AuthForm mode="register" />;
export const OwnerLogin = () => <AuthForm mode="owner" />;
