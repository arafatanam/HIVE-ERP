'use client';

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // Messages meant for people (permissions, missing records) come through; anything else stays generic.
  const friendly = /permission|access|not found|no longer exists|belongs to a project/i.test(error.message);
  return (
    <div className="page">
      <div className="sheet pad stack" style={{ maxWidth: 560 }}>
        <h2>{friendly ? 'Not available' : 'Something went wrong'}</h2>
        <p>{friendly ? error.message : 'The page could not load. Try again; if it keeps happening, tell the administrator.'}</p>
        <div className="row"><button className="btn pri" onClick={reset}>Try again</button><a className="btn ghost" href="/">Dashboard</a></div>
      </div>
    </div>
  );
}
