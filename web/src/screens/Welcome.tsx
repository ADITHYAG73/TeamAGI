import { SpinePicture } from '../visuals';

export function Welcome({ onStart }: { onStart: () => void }) {
  return (
    <div className="screen welcome">
      <main className="welcome-body">
        <p className="brand">TeamAGI</p>
        <h1>Learn AI by doing it.</h1>
        <p className="lead">
          Five lessons on one tiny lemonade stand — from drawing a line of best fit to predicting the next word. About eight minutes.
        </p>
        <SpinePicture />
        <ul className="welcome-points">
          <li>
            <span className="dot dot-blue" /> Drag, slide and tap — every idea is a thing you move.
          </li>
          <li>
            <span className="dot dot-amber" /> A Coach reads what you write and answers it.
          </li>
          <li>
            <span className="dot dot-green" /> Works offline. No account — progress stays on this device.
          </li>
        </ul>
      </main>
      <footer className="action-bar">
        <button type="button" className="btn primary wide" onClick={onStart}>
          Start the spine
        </button>
      </footer>
    </div>
  );
}
