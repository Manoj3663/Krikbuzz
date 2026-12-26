import { useEffect, useRef, useState } from 'react';
import type { BallEvent, ChatMessage, InningsSummary, LeaderboardEntry, WsStatus } from '../types';

interface UseMatchSocketOptions {
  matchId: string;
  initialSeq: number;
  enabled: boolean;
  onBall: (ball: BallEvent) => void;
  onCommentary: (seq: number, commentary: string) => void;
  onChat: (msg: ChatMessage) => void;
  onInningsSummary: (summary: InningsSummary) => void;
  onPredictionScored: (payload: {
    innings: number;
    over: number;
    actualRuns: number;
    leaderboard: LeaderboardEntry[];
  }) => void;
  onRoundStarted: (round: number) => void;
  onSimulatorState: (paused: boolean) => void;
  onNextBallIn?: (payload: { nextBallAt: number; delayMs: number; reason: string }) => void;
}

export function useMatchSocket(options: UseMatchSocketOptions) {
  const [status, setStatus] = useState<WsStatus>('connecting');
  const [lastSeq, setLastSeq] = useState<number>(options.initialSeq);
  const [replayedCount, setReplayedCount] = useState<number>(0);

  const lastSeqRef = useRef<number>(options.initialSeq);
  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  useEffect(() => {
    if (options.initialSeq > lastSeqRef.current) {
      lastSeqRef.current = options.initialSeq;
      setLastSeq(options.initialSeq);
    }
  }, [options.initialSeq]);

  useEffect(() => {
    if (!options.enabled) return;

    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let disposed = false;
    let attempts = 0;
    let pollTimer: number | null = null;
    let polling = false;

    async function pollBallHistory() {
      if (disposed || !polling) return;
      try {
        const response = await fetch(
          `/api/matches/${encodeURIComponent(options.matchId)}/balls?since=${lastSeqRef.current}`
        );
        if (!response.ok) return;
        const data = await response.json();
        for (const ball of data.balls || []) {
          if (ball.seq <= lastSeqRef.current) continue;
          lastSeqRef.current = ball.seq;
          setLastSeq(ball.seq);
          callbacksRef.current.onBall(ball);
        }
        if (typeof data.lastSeq === 'number') {
          lastSeqRef.current = Math.max(lastSeqRef.current, data.lastSeq);
          setLastSeq(lastSeqRef.current);
          setStatus('live');
        }
      } catch {
        setStatus('reconnecting');
      }
    }

    function startPolling() {
      if (polling) return;
      polling = true;
      setStatus('reconnecting');
      void pollBallHistory();
      pollTimer = window.setInterval(() => void pollBallHistory(), 2500);
    }

    function connect() {
      if (disposed) return;

      if (!navigator.onLine) {
        setStatus('offline');
        reconnectTimer = window.setTimeout(connect, 2500);
        return;
      }

      setStatus(attempts === 0 ? 'connecting' : 'reconnecting');
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const since = lastSeqRef.current;
      const wsUrl = `${proto}//${window.location.host}/ws?matchId=${encodeURIComponent(
        options.matchId
      )}&since=${since}`;

      socket = new WebSocket(wsUrl);

      socket.onopen = () => {
        attempts = 0;
        setStatus('replaying');
      };

      socket.onmessage = (event) => {
        let data: any;
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }

        if (data.type === 'ball') {
          const ball = data as BallEvent;
          if (ball.seq > lastSeqRef.current) {
            lastSeqRef.current = ball.seq;
            setLastSeq(ball.seq);
          }
          callbacksRef.current.onBall(ball);
        } else if (data.type === 'synced') {
          setStatus('live');
          if (typeof data.replayedCount === 'number' && data.replayedCount > 0) {
            setReplayedCount(data.replayedCount);
            window.setTimeout(() => setReplayedCount(0), 4000);
          }
          if (typeof data.lastSeq === 'number' && data.lastSeq > lastSeqRef.current) {
            lastSeqRef.current = data.lastSeq;
            setLastSeq(data.lastSeq);
          }
        } else if (data.type === 'commentary') {
          callbacksRef.current.onCommentary(Number(data.seq), String(data.commentary));
        } else if (data.type === 'chat' && data.message) {
          callbacksRef.current.onChat(data.message as ChatMessage);
        } else if (data.type === 'innings_summary') {
          callbacksRef.current.onInningsSummary(data as InningsSummary);
        } else if (data.type === 'prediction_scored') {
          callbacksRef.current.onPredictionScored({
            innings: Number(data.innings),
            over: Number(data.over),
            actualRuns: Number(data.actualRuns),
            leaderboard: (data.leaderboard || []) as LeaderboardEntry[],
          });
        } else if (data.type === 'round_started') {
          callbacksRef.current.onRoundStarted(Number(data.round));
        } else if (data.type === 'simulator_state') {
          callbacksRef.current.onSimulatorState(Boolean(data.paused));
        } else if (data.type === 'next_ball_in') {
          callbacksRef.current.onNextBallIn?.({
            nextBallAt: Number(data.nextBallAt),
            delayMs: Number(data.delayMs),
            reason: String(data.reason || 'normal'),
          });
        }
      };

      socket.onclose = () => {
        if (disposed) return;
        attempts += 1;
        if (attempts >= 3) {
          socket = null;
          startPolling();
          return;
        }
        setStatus(navigator.onLine ? 'reconnecting' : 'offline');
        const delay = Math.min(8000, 600 * Math.pow(1.6, Math.min(attempts, 6)));
        reconnectTimer = window.setTimeout(connect, delay);
      };

      socket.onerror = () => {
        socket?.close();
      };
    }

    const handleOnline = () => {
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (!socket || socket.readyState > WebSocket.OPEN) {
        connect();
      }
    };
    const handleOffline = () => {
      setStatus('offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connect();

    return () => {
      disposed = true;
      polling = false;
      if (pollTimer) window.clearInterval(pollTimer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [options.matchId, options.enabled]);

  return { status, lastSeq, replayedCount };
}
