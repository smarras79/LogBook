// Helpers that build Gmail API message resources for tests.
export const b64url = (text) =>
  Buffer.from(text, 'utf-8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

let counter = 0;

export const makeMessage = ({
  id, from = 'Someone <someone@example.com>', subject = '', date = '2025-01-10T09:00:00Z',
  html, plain, labelIds = ['INBOX'], attachments = [],
} = {}) => {
  const headers = [
    { name: 'From', value: from },
    { name: 'Subject', value: subject },
    { name: 'Date', value: new Date(date).toUTCString() },
  ];
  const parts = [];
  if (plain != null) {
    parts.push({ mimeType: 'text/plain', headers: [{ name: 'Content-Type', value: 'text/plain; charset="UTF-8"' }], body: { data: b64url(plain) } });
  }
  if (html != null) {
    parts.push({ mimeType: 'text/html', headers: [{ name: 'Content-Type', value: 'text/html; charset="UTF-8"' }], body: { data: b64url(html) } });
  }
  attachments.forEach(a => parts.push({
    mimeType: a.mimeType || 'text/plain', filename: a.filename || 'file.txt',
    headers: [{ name: 'Content-Disposition', value: 'attachment' }], body: { data: b64url(a.text || '') },
  }));
  counter += 1;
  return {
    id: id || `m${counter}`,
    labelIds,
    internalDate: String(new Date(date).getTime()),
    payload: { mimeType: 'multipart/alternative', headers, parts },
  };
};

// Only the flight fields, for compact assertions.
export const brief = (flights) => (flights || []).map(f =>
  `${f.origin}-${f.destination} ${f.date} ${f.flightNumber || '-'}`);
