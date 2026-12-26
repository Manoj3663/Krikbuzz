import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageSquare, Send, ShieldAlert, ShieldCheck } from 'lucide-react';
import { api, ApiError } from '../api';
import type { ChatMessage, User } from '../types';

interface ChatPanelProps {
  matchId: string;
  messages: ChatMessage[];
  user: User | null;
  onRequireAuth: () => void;
  onSent: (msg: ChatMessage) => void;
}

export function ChatPanel({ matchId, messages, user, onRequireAuth, onSent }: ChatPanelProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [alert, setAlert] = useState<{ kind: 'error' | 'warn'; msg: string } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    const clean = text.trim();
    if (!clean) return;

    setSending(true);
    setAlert(null);
    try {
      const res = await api.sendChat(matchId, clean);
      onSent(res.message);
      setText('');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422) {
          setAlert({
            kind: 'error',
            msg: `Blocked by AI moderation (422): ${err.data?.reason || err.message}`,
          });
        } else if (err.status === 429) {
          setAlert({
            kind: 'warn',
            msg: err.message,
          });
        } else {
          setAlert({ kind: 'error', msg: err.message });
        }
      } else {
        setAlert({ kind: 'error', msg: 'Could not send message.' });
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="card-block chat-card" aria-label="Live fan chat">
      <div className="card-head">
        <div className="card-title-row">
          <MessageSquare size={16} className="accent-icon" />
          <h3>Fan Chat</h3>
        </div>
        <span className="mod-badge" title="AI moderation and 5 msgs/10s rate limit active">
          <ShieldCheck size={12} /> Moderated
        </span>
      </div>

      <div className="chat-messages" role="log" aria-live="polite" aria-label="Chat messages">
        {messages.length === 0 ? (
          <div className="empty-chat">
            <p className="muted small">Stadium chat is quiet. Drop the first reaction!</p>
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={`chat-bubble ${user?.id === m.userId ? 'mine' : ''}`}>
              <div className="chat-meta">
                <span className="chat-author">
                  {m.userName}
                  {m.userRole === 'admin' && <span className="role-tag">ADMIN</span>}
                </span>
                <time className="muted tiny">
                  {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </time>
              </div>
              <p className="chat-text">{m.text}</p>
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      {alert && (
        <div className={`inline-alert ${alert.kind === 'warn' ? 'warning' : 'error'}`} role="alert">
          <ShieldAlert size={14} />
          <span>{alert.msg}</span>
        </div>
      )}

      <form className="chat-form" onSubmit={handleSubmit}>
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={user ? 'React to the match… (max 5 msgs / 10s)' : 'Sign in to join fan chat…'}
          maxLength={300}
          aria-label="Chat message"
          onFocus={() => {
            if (!user) onRequireAuth();
          }}
        />
        <button type="submit" className="send-btn" disabled={sending || (user ? !text.trim() : false)} aria-label="Send message">
          <Send size={16} />
        </button>
      </form>
    </section>
  );
}
