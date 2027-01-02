// Passes on at most one progress update every `ms` while emails are being
// read, so that a long mailbox search does not redraw the page once per email.
// Updates of another phase and the last one of a run always go through.
export const throttleProgress = (report, ms = 150, now = () => Date.now()) => {
  let last = -Infinity;
  return (update) => {
    const reading = update && update.phase === 'processing';
    const finished = reading && update.currentEmail >= update.totalEmails;
    if (reading && !finished && now() - last < ms) return;
    last = now();
    report(update);
  };
};
