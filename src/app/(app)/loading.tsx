// Shown the moment a menu link is clicked (Next prefetches it), while the page's data loads.
export default function Loading() {
  return (
    <div className="page" aria-busy="true" aria-label="Loading">
      <div className="skel" style={{ width: 260, height: 34, marginBottom: 22 }} />
      <div className="cards">{[0, 1, 2, 3].map(i => <div key={i} className="card skel" style={{ height: 84 }} />)}</div>
      <div className="skel" style={{ height: 320, marginTop: 18 }} />
    </div>
  );
}
