import {
  Activity,
  ArrowUpRight,
  MessageCircle,
  Radio,
  Sparkles,
  Target,
} from 'lucide-react';

const features = [
  {
    icon: Radio,
    title: 'Ball-by-ball centre',
    description: 'A focused live feed, match scorecard, and over-by-over view.',
  },
  {
    icon: Sparkles,
    title: 'Grounded AI',
    description: 'Commentary and match Q&A designed around verified match facts.',
  },
  {
    icon: Target,
    title: 'Fan predictions',
    description: 'Over-run predictions, scoring, and a live leaderboard.',
  },
  {
    icon: MessageCircle,
    title: 'Matchday community',
    description: 'Moderated fan chat and real-time match conversation.',
  },
];

export function StaticShowcase() {
  return (
    <main className="showcase-page">
      <header className="showcase-header">
        <a className="showcase-brand" href="#top" aria-label="Krikbuzz home">
          <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" />
          <span>Krikbuzz</span>
          <span className="showcase-brand-tag">LIVE</span>
        </a>
        <a
          className="showcase-github"
          href="https://github.com/Manoj3663/Krikbuzz"
          target="_blank"
          rel="noreferrer"
        >
          View source <ArrowUpRight size={16} aria-hidden="true" />
        </a>
      </header>

      <section className="showcase-hero" id="top">
        <div className="showcase-eyebrow"><Activity size={15} /> CRICKET, IN REAL TIME</div>
        <h1>Every ball.<br /><span>Every moment.</span></h1>
        <p className="showcase-lede">
          A modern cricket match centre bringing live scorecards, AI-powered insights,
          predictions, and fans together.
        </p>
        <div className="showcase-status" role="note">
          <span className="showcase-status-dot" />
          Static GitHub Pages showcase
          <span className="showcase-status-divider">|</span>
          Live match data and interactive features require the app server.
        </div>
      </section>

      <section className="showcase-features" aria-label="Krikbuzz features">
        {features.map(({ icon: Icon, title, description }) => (
          <article className="showcase-feature" key={title}>
            <span className="showcase-feature-icon"><Icon size={20} aria-hidden="true" /></span>
            <h2>{title}</h2>
            <p>{description}</p>
          </article>
        ))}
      </section>

      <footer className="showcase-footer">
        <span>Krikbuzz Live · React + TypeScript</span>
        <a href="https://github.com/Manoj3663/Krikbuzz" target="_blank" rel="noreferrer">
          Explore the project <ArrowUpRight size={14} aria-hidden="true" />
        </a>
      </footer>
    </main>
  );
}
