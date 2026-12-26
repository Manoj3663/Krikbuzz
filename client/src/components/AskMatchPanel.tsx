import { useRef, useState, type FormEvent } from 'react';
import { Sparkles, Send, Mic, MicOff, ShieldCheck, AlertTriangle } from 'lucide-react';
import { api, ApiError } from '../api';
import type { AskMessage } from '../types';

interface AskMatchPanelProps {
  matchId: string;
}

const SUGGESTED_QUESTIONS = [
  'Who is the top scorer?',
  'Who is the leading wicket taker?',
  'What is the current score and run rate?',
  'How many fours and sixes so far?',
  'What happened on the last ball?',
  'What is the weather forecast?',
];

export function AskMatchPanel({ matchId }: AskMatchPanelProps) {
  const [messages, setMessages] = useState<AskMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Ask me anything about this live match — top scorer, wickets, boundaries, extras, overs, or any player. I answer strictly from stored ball-by-ball data and never invent stats.',
      grounded: true,
    },
  ]);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const recognitionRef = useRef<any>(null);

  async function submitQuestion(qText: string) {
    const clean = qText.trim();
    if (!clean || loading) return;

    const userMsg: AskMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: clean,
    };
    setMessages((prev) => [...prev, userMsg]);
    setQuestion('');
    setLoading(true);
    setVoiceError('');

    try {
      const res = await api.askMatch(matchId, clean);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.answer,
          grounded: res.grounded,
          refused: res.refused,
          asOfSeq: res.asOfSeq,
          provider: res.provider,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: err instanceof ApiError ? err.message : 'Unable to reach match AI right now.',
          refused: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleForm(e: FormEvent) {
    e.preventDefault();
    submitQuestion(question);
  }

  function toggleVoice() {
    setVoiceError('');
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const SpeechRecognitionCtor =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) {
      setVoiceError('Voice input is not supported in this browser. Try Chrome or Edge.');
      return;
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;

    recognition.onstart = () => setListening(true);
    recognition.onerror = () => {
      setListening(false);
      setVoiceError('Could not capture voice. Check microphone permission and try again.');
    };
    recognition.onend = () => setListening(false);
    recognition.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setQuestion(transcript);
        submitQuestion(transcript);
      }
    };
    recognition.start();
  }

  return (
    <section className="card-block ask-card" aria-label="Ask the Match AI">
      <div className="card-head">
        <div className="card-title-row">
          <Sparkles size={16} className="accent-icon" />
          <h3>Ask the Match</h3>
        </div>
        <span className="mod-badge">
          <ShieldCheck size={12} /> Grounded AI
        </span>
      </div>

      <div className="quick-chips" aria-label="Suggested match questions">
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            className="chip-btn"
            disabled={loading}
            onClick={() => submitQuestion(q)}
          >
            {q}
          </button>
        ))}
      </div>

      <div className="ask-thread" role="log" aria-live="polite">
        {messages.map((m) => (
          <div key={m.id} className={`ask-bubble ${m.role} ${m.refused ? 'refused' : ''}`}>
            <p>{m.text}</p>
            {m.role === 'assistant' && m.asOfSeq !== undefined && (
              <div className="ask-meta">
                {m.refused ? (
                  <span className="refusal-tag">
                    <AlertTriangle size={11} /> Guardrail refusal
                  </span>
                ) : (
                  <span className="grounded-tag">
                    <ShieldCheck size={11} /> Verified from DB (as of #{m.asOfSeq})
                  </span>
                )}
              </div>
            )}
          </div>
        ))}
        {loading && (
          <div className="ask-bubble assistant">
            <p className="muted italic">Checking live match database…</p>
          </div>
        )}
      </div>

      {voiceError && (
        <div className="inline-alert warning" role="alert">
          <AlertTriangle size={14} />
          <span>{voiceError}</span>
        </div>
      )}

      <form className="chat-form" onSubmit={handleForm}>
        <button
          type="button"
          className={`mic-btn ${listening ? 'listening' : ''}`}
          onClick={toggleVoice}
          aria-label={listening ? 'Stop voice input' : 'Ask with voice'}
          title={listening ? 'Listening… click to stop' : 'Voice Ask the Match'}
        >
          {listening ? <MicOff size={16} /> : <Mic size={16} />}
        </button>
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={listening ? 'Listening for your question…' : 'Ask: Who is the top scorer?'}
          maxLength={300}
          aria-label="Ask a question about the match"
        />
        <button type="submit" className="send-btn" disabled={loading || !question.trim()} aria-label="Ask question">
          <Send size={16} />
        </button>
      </form>
    </section>
  );
}
