import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';

function PasswordField({ value, onChange, placeholder, autoComplete, minLength, maxLength, visible, onToggle, label }) {
  return (
    <div className="password-field">
      <input
        required
        type={visible ? 'text' : 'password'}
        autoComplete={autoComplete}
        aria-label={placeholder}
        placeholder={placeholder}
        minLength={minLength}
        maxLength={maxLength}
        value={value}
        onChange={onChange}
      />
      <button
        type="button"
        className="password-toggle"
        aria-label={`${visible ? 'Hide' : 'Show'} ${label}`}
        aria-pressed={visible}
        onClick={onToggle}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {visible ? (
            <>
              <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
              <circle cx="12" cy="12" r="3" />
            </>
          ) : (
            <>
              <path d="m3 3 18 18" />
              <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
              <path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a14.8 14.8 0 0 1-3.1 3.9" />
              <path d="M6.6 6.6C3.6 8.2 2 12 2 12s3.6 7 10 7c1.2 0 2.3-.2 3.3-.6" />
            </>
          )}
        </svg>
      </button>
    </div>
  );
}

function AuthForm({ mode }) {
  const { login } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [view, setView] = useState(
    mode === 'register' ? 'register' : mode === 'owner' ? 'admin' : 'login'
  );
  const [recoveryAction, setRecoveryAction] = useState('reset');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [accessCodeVisible, setAccessCodeVisible] = useState(false);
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
        setPasswordVisible(false);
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
      if (view === 'admin') {
        const result = await api('/auth/admin/login', {
          method: 'POST',
          body: { email: form.email, password: form.password, accessCode: form.accessCode },
        });
        setView('admin-verify');
        setForm((current) => ({ ...current, password: '', accessCode: '', code: '' }));
        setPasswordVisible(false);
        setAccessCodeVisible(false);
        setMessage(`${result.message} In local demo mode, check the backend terminal.`);
        return;
      }
      if (view === 'admin-verify') {
        const user = await api('/auth/admin/verify', {
          method: 'POST',
          body: { email: form.email, code: form.code, rememberMe: form.rememberMe },
        });
        login(user);
        nav('/admin');
        return;
      }

      const path = view === 'register' ? '/auth/register' : '/auth/login';
      const body = {
        email: form.email,
        password: form.password,
        rememberMe: form.rememberMe,
        ...(view === 'register' ? { name: form.name } : {}),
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
    'admin-verify': 'Verify owner email',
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
      {['login', 'register', 'admin', 'admin-verify', 'otp-verify', 'forgot', 'reset'].includes(view) && (
        <input
          required
          type="email"
          autoComplete="email"
          placeholder="Email"
          value={form.email}
          onChange={set('email')}
          readOnly={view === 'admin-verify' || view === 'otp-verify' || view === 'reset'}
        />
      )}
      {['login', 'register', 'admin', 'reset'].includes(view) && (
        <PasswordField
          autoComplete={view === 'login' || view === 'admin' ? 'current-password' : 'new-password'}
          placeholder={view === 'login' || view === 'admin' ? 'Password' : 'New password (at least 12 characters)'}
          minLength={view === 'login' || view === 'admin' ? undefined : 12}
          maxLength={72}
          value={form.password}
          onChange={set('password')}
          visible={passwordVisible}
          onToggle={() => setPasswordVisible((visible) => !visible)}
          label="password"
        />
      )}
      {view === 'admin' && (
        <PasswordField
          autoComplete="one-time-code"
          placeholder="Private owner access code"
          value={form.accessCode}
          onChange={set('accessCode')}
          visible={accessCodeVisible}
          onToggle={() => setAccessCodeVisible((visible) => !visible)}
          label="owner access code"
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
      {['admin-verify', 'otp-verify', 'reset'].includes(view) && (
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
      {['login', 'register', 'admin', 'admin-verify', 'otp-verify'].includes(view) && (
        <label className="remember-me">
          <input type="checkbox" checked={form.rememberMe} onChange={setRememberMe} />
          <span>Remember me on this device for 30 days</span>
        </label>
      )}
      {message && <p className="notice">{message}</p>}
      {error && <p className="error">{error}</p>}
      <button className="btn" disabled={busy}>
        {busy ? 'Please wait...' : view === 'otp-verify' ? 'Verify code and sign in' :
          view === 'admin-verify' ? 'Verify code and open admin panel' :
          view === 'forgot' ? recoveryAction === 'signin' ? 'Send sign-in code' : 'Send reset code' :
          view === 'reset' ? 'Reset password' :
          view === 'admin' ? 'Send owner verification code' :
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
        {view === 'admin-verify' && (
          <button type="button" className="link" onClick={() => { setError(''); setMessage(''); setForm((current) => ({ ...current, code: '' })); setView('admin'); }}>Back to owner sign-in</button>
        )}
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
