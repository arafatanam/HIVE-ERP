export default function NotFound() {
  return (
    <main className="signin">
      <div className="signin-card">
        <h1>Not found</h1>
        <p className="mute" style={{ margin: '10px 0 18px' }}>That page or document doesn’t exist, or it was deleted.</p>
        <a className="btn pri" href="/">Go to the dashboard</a>
      </div>
    </main>
  );
}
