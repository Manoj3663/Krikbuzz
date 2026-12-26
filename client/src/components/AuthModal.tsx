import { useState, useEffect, useRef, type FormEvent } from 'react';
import { X, Shield, UserCheck, AlertCircle } from 'lucide-react';
import { api, ApiError } from '../api';
import type { User } from '../types';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'signup';
  onClose: () => void;
  onSuccess: (token: string, user: User) => void;
}

export function AuthModal({ open, initialMode = 'login', onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    setMode(initialMode);
    setError('');
  }, [initialMode, open]);

  // Focus the email input only once when the modal opens (never steal focus on live match re-renders)
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => emailRef.current?.focus(), 60);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await api.login({ email, password })
          : await api.signup({ name, email, password });
      onSuccess(res.token, res.user);
      setName('');
      setEmail('');
      setPassword('');
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  function fillDemo(type: 'fan' | 'admin') {
    setMode('login');
    setError('');
    if (type === 'fan') {
      setEmail('fan@krikbuzz.live');
      setPassword('Fan@123');
    } else {
      setEmail('admin@krikbuzz.live');
      setPassword('Admin@123');
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <h2 id="auth-modal-title">{mode === 'login' ? 'Sign in to Krikbuzz Live' : 'Create your fan account'}</h2>
            <p className="muted small">
              {mode === 'login'
                ? 'Predict overs, climb the leaderboard, and join live chat.'
                : 'New accounts start as Fan role — server enforced.'}
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close sign in dialog">
            <X size={18} />
          </button>
        </div>

        <div className="segmented" role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={mode === 'login' ? 'active' : ''}
            onClick={() => {
              setMode('login');
              setError('');
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            className={mode === 'signup' ? 'active' : ''}
            onClick={() => {
              setMode('signup');
              setError('');
            }}
          >
            Sign Up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">
          {mode === 'signup' && (
            <label className="field">
              <span>Display name</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Priya Verma"
                required
                minLength={2}
                maxLength={60}
                autoComplete="name"
              />
            </label>
          )}

          <label className="field">
            <span>Email address</span>
            <input
              ref={emailRef}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
              autoComplete="email"
            />
          </label>

          <label className="field">
            <span>Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'signup' ? 'Minimum 6 characters' : 'Your password'}
              required
              minLength={6}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            />
          </label>

          {error && (
            <div className="inline-alert error" role="alert">
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
          )}

          <button type="submit" className="btn-primary full" disabled={loading}>
            {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Fan Account'}
          </button>
        </form>

        <div className="demo-accounts">
          <span className="muted tiny">Quick fill demo credentials:</span>
          <div className="demo-account-btns">
            <button type="button" className="chip-btn" onClick={() => fillDemo('fan')}>
              <UserCheck size={13} /> Fan Demo
            </button>
            <button type="button" className="chip-btn admin" onClick={() => fillDemo('admin')}>
              <Shield size={13} /> Admin Demo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
