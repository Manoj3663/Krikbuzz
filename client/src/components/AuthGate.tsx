import { useState, useEffect, useRef, type FormEvent } from 'react';
import {
  Activity,
  AlertCircle,
  MessageSquare,
  Shield,
  Sparkles,
  Target,
  UserCheck,
} from 'lucide-react';
import { api, ApiError } from '../api';
import type { User } from '../types';

interface AuthGateProps {
  onSuccess: (token: string, user: User) => void;
}

export function AuthGate({ onSuccess }: AuthGateProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);

  // Focus once on initial mount only
  useEffect(() => {
    const t = window.setTimeout(() => emailRef.current?.focus(), 60);
    return () => window.clearTimeout(t);
  }, []);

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
    <div className="auth-gate">
      <div className="auth-gate-shell">
        {/* Left Pitch Showcase */}
        <section className="gate-hero" aria-label="About Krikbuzz Live">
          <div className="brand gate-brand">
            <img src="/icon.svg" alt="" className="brand-icon lg" />
            <div>
              <span className="brand-name lg">Krikbuzz</span>
              <span className="brand-live">LIVE</span>
            </div>
          </div>

          <h1 className="gate-title">Real-time cricket match centre with AI.</h1>
          <p className="gate-subtitle">
            Sign in to enter the live India vs Australia match room with zero-miss ball replay, real-time analytics, over predictions, and grounded AI answers.
          </p>

          <ul className="gate-features">
            <li>
              <Activity size={16} />
              <span>Live scoreboard, Run Worm &amp; Manhattan analysis charts</span>
            </li>
            <li>
              <Target size={16} />
              <span>Predict runs per over &amp; compete on the live leaderboard</span>
            </li>
            <li>
              <MessageSquare size={16} />
              <span>AI-moderated real-time fan chat</span>
            </li>
            <li>
              <Sparkles size={16} />
              <span>Grounded &ldquo;Ask the Match&rdquo; AI with voice support</span>
            </li>
          </ul>
        </section>

        {/* Right Auth Card */}
        <section className="gate-card" aria-label="Sign in or sign up">
          <div className="gate-card-head">
            <h2>{mode === 'login' ? 'Sign in to watch live' : 'Create your fan account'}</h2>
            <p className="muted small">
              {mode === 'login'
                ? 'Enter your credentials to open the live match.'
                : 'New accounts are created with the Fan role.'}
            </p>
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
              {loading
                ? 'Please wait...'
                : mode === 'login'
                ? 'Sign In & Open Live Match'
                : 'Create Account & Watch Live'}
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
        </section>
      </div>
    </div>
  );
}
