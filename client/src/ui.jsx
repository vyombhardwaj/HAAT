export function Stars({ rating = 0, count = 0 }) {
  const full = Math.round(rating);
  return (
    <span className="stars" aria-label={`${rating} out of 5 stars`}>
      <span className="st">{'★'.repeat(full)}<span className="off">{'★'.repeat(5 - full)}</span></span>
      <small>{Number(count).toLocaleString('en-IN')}</small>
    </span>
  );
}

export function Price({ value, big }) {
  return (
    <span className={big ? 'price big' : 'price'}>
      <sup>₹</sup>{Number(value).toLocaleString('en-IN')}
    </span>
  );
}
