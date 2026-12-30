/** Plain-language notice for emails that were queued instead of sent. Empty when none were. */
export function queuedEmailNotice(results) {
  const queued = (results || []).filter((r) => r?.queued);
  if (!queued.length) return '';
  const what = queued.length === 1 ? 'The email' : `${queued.length} emails`;
  const verb = queued.length === 1 ? 'is' : 'are';
  const why = queued.some((r) => r.reason === 'daily_limit_reached')
    ? "Today's email limit has been reached."
    : 'There was a temporary problem sending email.';
  return `${why} ${what} ${verb} queued and will be sent automatically. You can follow progress in Email Logs.`;
}
