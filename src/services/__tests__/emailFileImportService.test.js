import {
  importFlightsFromEmails, pastedTextToMessage, emailFileToMessage, rejectReason, MAX_EMAIL_FILES,
} from '../emailFileImportService';
import { brief } from '../../testUtils/gmailFixtures';

const bytes = (s) => new TextEncoder().encode(s);
const latin1 = (s) => Uint8Array.from(s, c => c.charCodeAt(0));
const crlf = (s) => s.replace(/\n/g, '\r\n');

const PASTED_OUTLOOK = `Your booking is confirmed

Booking reference: K7PQ2M
Passenger: Jane Doe

Lufthansa flight LH 325
Venice (VCE) to Frankfurt (FRA)
Sunday, 27 December 2026  Departs 06:45  Arrives 08:10
Aircraft: Airbus A320   Class: Economy

Total paid: EUR 512.30  Visa ending 4242`;

const EML_QP = crlf(`Return-Path: <bounce@mailer.lufthansa.com>
From: =?UTF-8?Q?Lufthansa_=E2=9C=88?= <booking@lufthansa.com>
To: jane@example.com
Subject: =?UTF-8?B?QnVjaHVuZ3NiZXN0w6R0aWd1bmcgTcO8bmNoZW4=?=
Date: Tue, 01 Dec 2026 10:00:00 +0100
MIME-Version: 1.0
Content-Type: multipart/alternative; boundary="b1"

--b1
Content-Type: text/plain; charset="iso-8859-1"
Content-Transfer-Encoding: quoted-printable

Buchungsbest=E4tigung. Flug LH 2040 M=FCnchen (MUC) nach Hamburg (HAM) am=
 27 Dezember, Abflug 09:15.
--b1
Content-Type: text/html; charset="utf-8"
Content-Transfer-Encoding: quoted-printable

<html><body><table><tr><td>Flug LH 2040</td><td>M=C3=BCnchen (MUC)</td>=
<td>Hamburg (HAM)</td><td>27 Dezember</td></tr></table></body></html>
--b1--
`);

const htmlB64 = btoa('<html><body><p>Your flight AC 845</p><p>Frankfurt (FRA) to Montreal (YUL)</p><p>March 3, 2026</p></body></html>');
const EML_BASE64_WITH_ATTACHMENT = crlf(`From: Air Canada <confirmation@aircanada.ca>
Subject: Booking confirmation
Date: Mon, 2 Feb 2026 08:00:00 -0500
Content-Type: multipart/mixed; boundary=outer

--outer
Content-Type: text/html; charset=utf-8
Content-Transfer-Encoding: base64

${htmlB64.replace(/(.{60})/g, '$1\n')}
--outer
Content-Type: text/plain; name="notes.txt"
Content-Disposition: attachment; filename="notes.txt"

Other trip: flight BA 117 London (LHR) to New York (JFK) 4 March 2026
--outer--
`);

const EML_FORWARDED_AS_ATTACHMENT = crlf(`From: Jane <jane@outlook.com>
Subject: Fwd: your trip
Date: Mon, 2 Feb 2026 09:00:00 +0000
Content-Type: multipart/mixed; boundary=fw

--fw
Content-Type: text/plain

see attached
--fw
Content-Type: message/rfc822
Content-Disposition: attachment; filename="trip.eml"

From: United Airlines <receipts@united.com>
Subject: eTicket Itinerary and Receipt
Date: Sun, 1 Feb 2026 09:00:00 +0000
Content-Type: text/plain; charset=utf-8

Flight UA 900 San Francisco (SFO) to London (LHR) Tue, Feb 10, 2026
--fw--
`);

describe('pasted email text', () => {
  test('finds the flight in text copied from any mail program', () => {
    const { suggestions, stats } = importFlightsFromEmails({ text: PASTED_OUTLOOK });
    expect(brief(suggestions)).toEqual(['VCE-FRA 2026-12-27 LH325']);
    expect(stats).toMatchObject({ source: 'paste', emailsMatched: 1, emailsOpened: 1, failedEmails: 0 });
  });

  test('keeps nothing but flight fields', () => {
    const { suggestions } = importFlightsFromEmails({ text: PASTED_OUTLOOK });
    const dump = JSON.stringify(suggestions);
    expect(dump).not.toMatch(/4242|512\.30|Jane|Visa|Total paid/);
  });

  test('text pasted with its header lines uses the email date for the year', () => {
    const text = `From: Iberia <reservas@iberia.com>\nSubject: Confirmación de reserva\nDate: Mon, 3 Nov 2025 10:00:00 +0100\n\nVuelo IB 3170 Madrid (MAD) a Barcelona (BCN) el 12 de enero, salida 07:30`;
    expect(brief(importFlightsFromEmails({ text }).suggestions)).toEqual(['MAD-BCN 2026-01-12 IB3170']);
  });

  test('pasted HTML source is read as HTML', () => {
    const msg = pastedTextToMessage('<html><body><td>JFK</td><td>LAX</td></body></html>');
    expect(msg.payload.mimeType).toBe('text/html');
  });

  test('non-ASCII text survives', () => {
    const text = 'Vol AF 1234 Paris (CDG) → Montréal (YUL) le 5 août 2026, départ 10:30';
    expect(brief(importFlightsFromEmails({ text }).suggestions)).toEqual(['CDG-YUL 2026-08-05 AF1234']);
  });

  test('text without a flight gives nothing and does not throw', () => {
    expect(importFlightsFromEmails({ text: 'Hi Jane, lunch on Friday? Your bank statement is ready. Card 4242.' }).suggestions).toEqual([]);
    expect(importFlightsFromEmails({ text: '   ' })).toMatchObject({ suggestions: [], stats: { emailsMatched: 0 } });
    expect(importFlightsFromEmails()).toMatchObject({ suggestions: [] });
  });
});

describe('.eml files', () => {
  test('multipart, quoted-printable, two character sets, encoded headers', () => {
    const msg = emailFileToMessage(latin1(EML_QP), 'f');
    const subject = msg.payload.headers.find(h => h.name === 'Subject').value;
    expect(subject).toBe('Buchungsbestätigung München');
    expect(msg.payload.headers.find(h => h.name === 'From').value).toContain('booking@lufthansa.com');
    expect(msg.payload.parts.map(p => p.mimeType)).toEqual(['text/plain', 'text/html']);
    const { suggestions } = importFlightsFromEmails({ files: [{ name: 'a.eml', bytes: latin1(EML_QP) }] });
    expect(brief(suggestions)).toEqual(['MUC-HAM 2026-12-27 LH2040']);
  });

  test('base64 body is read, attachments are not', () => {
    const { suggestions } = importFlightsFromEmails({ files: [{ name: 'b.eml', bytes: bytes(EML_BASE64_WITH_ATTACHMENT) }] });
    expect(brief(suggestions)).toEqual(['FRA-YUL 2026-03-03 AC845']);
  });

  test('an email forwarded as an attachment is read', () => {
    const { suggestions } = importFlightsFromEmails({ files: [{ name: 'c.eml', bytes: bytes(EML_FORWARDED_AS_ATTACHMENT) }] });
    expect(brief(suggestions)).toEqual(['SFO-LHR 2026-02-10 UA900']);
  });

  test('several files at once, duplicates merged, logged flights flagged', () => {
    const files = [
      { name: 'a.eml', bytes: latin1(EML_QP) },
      { name: 'a-copy.eml', bytes: latin1(EML_QP) },
      { name: 'b.eml', bytes: bytes(EML_BASE64_WITH_ATTACHMENT) },
    ];
    const existing = [{ origin: 'FRA', destination: 'YUL', date: '2026-03-03', flightNumber: 'AC845' }];
    const { suggestions, stats } = importFlightsFromEmails({ files, text: PASTED_OUTLOOK, existingFlights: existing });
    expect(brief(suggestions).sort()).toEqual(['FRA-YUL 2026-03-03 AC845', 'MUC-HAM 2026-12-27 LH2040', 'VCE-FRA 2026-12-27 LH325']);
    expect(suggestions.find(s => s.flightNumber === 'AC845').alreadyLogged).toBe(true);
    expect(stats.emailsMatched).toBe(4);
  });

  test('UTF-16 text files are read', () => {
    const text = 'Flight BA 117 London (LHR) to New York (JFK) on 4 March 2026';
    const b = new Uint8Array(2 + text.length * 2); b[0] = 0xff; b[1] = 0xfe;
    for (let i = 0; i < text.length; i++) { b[2 + i * 2] = text.charCodeAt(i); }
    expect(brief(importFlightsFromEmails({ files: [{ name: 'x.txt', bytes: b }] }).suggestions)).toEqual(['LHR-JFK 2026-03-04 BA117']);
  });

  test('garbage and hostile input never throws', () => {
    const junk = new Uint8Array(4000).map((_, i) => (i * 7919) % 256);
    const deep = 'Content-Type: multipart/mixed; boundary=x\r\n\r\n' + '--x\r\nContent-Type: multipart/mixed; boundary=x\r\n\r\n'.repeat(200);
    const files = [
      { name: 'junk.eml', bytes: junk },
      { name: 'deep.eml', bytes: bytes(deep) },
      { name: 'noboundary.eml', bytes: bytes('From: a@b.c\r\nContent-Type: multipart/mixed\r\n\r\nbody') },
      { name: 'badb64.eml', bytes: bytes('From: a@b.c\r\nSubject: x\r\nContent-Transfer-Encoding: base64\r\n\r\n!!!!') },
      { name: 'empty.eml', bytes: new Uint8Array(0) },
    ];
    const out = importFlightsFromEmails({ files });
    expect(out.suggestions).toEqual([]);
    expect(out.stats.emailsMatched).toBe(5);
  });

  test('at most 50 files per go', () => {
    const files = Array.from({ length: MAX_EMAIL_FILES + 3 }, (_, i) => ({ name: `${i}.eml`, bytes: bytes('x') }));
    const { stats } = importFlightsFromEmails({ files });
    expect(stats.emailsMatched).toBe(MAX_EMAIL_FILES);
    expect(stats.truncated).toBe(true);
  });
});

describe('rejectReason', () => {
  test('accepts email and text files, explains the rest', () => {
    expect(rejectReason({ name: 'trip.eml', size: 1000, type: 'message/rfc822' })).toBe('');
    expect(rejectReason({ name: 'trip.txt', size: 1000, type: 'text/plain' })).toBe('');
    expect(rejectReason({ name: 'trip', size: 1000, type: 'message/rfc822' })).toBe('');
    expect(rejectReason({ name: 'trip.msg', size: 1000, type: '' })).toMatch(/\.msg/);
    expect(rejectReason({ name: 'ticket.pdf', size: 1000, type: 'application/pdf' })).toMatch(/PDF/);
    expect(rejectReason({ name: 'photo.jpg', size: 1000, type: 'image/jpeg' })).toMatch(/not an email/);
    expect(rejectReason({ name: 'big.eml', size: 6 * 1024 * 1024, type: '' })).toMatch(/5 MB/);
  });
});
