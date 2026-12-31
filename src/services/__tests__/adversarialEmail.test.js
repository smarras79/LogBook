// Emails crafted to make the parser burn CPU must not freeze the page.
// Each case below took between 8 and 66 seconds before the scanners in
// utils/email.js and the caps in gmailParsingService.js were made linear.
import { extractFlightInfo, findRoutes } from '../gmailParsingService';
import { htmlToText, stripHtmlBlocks, stripTags } from '../../utils/email';
import { importFlightsFromEmails } from '../emailFileImportService';

const b64 = (s) => btoa(unescape(encodeURIComponent(s)));
const msg = (body, type = 'text/html') => ({
  id: 'x',
  payload: { mimeType: type, headers: [{ name: 'Subject', value: 'Flight confirmation' }, { name: 'From', value: 'a@evil.example' }], body: { data: b64(body) }, parts: [] },
});
const timed = (fn) => { const t = performance.now(); fn(); return performance.now() - t; };
const LIMIT_MS = 2500; // generous for slow CI machines; the old code needed 10–60 s

describe('adversarial email bodies finish quickly', () => {
  const N = 80000;
  const cases = {
    'unclosed comments': '<!--'.repeat(N),
    'unclosed <style>': '<style>'.repeat(N),
    'unclosed <title': '<title '.repeat(N),
    'unclosed <script': '<script '.repeat(N),
    'unclosed JSON-LD scripts': '<script type=application/ld+json>'.repeat(N),
    'only "<"': '<'.repeat(N * 6),
    'many closed scripts': '<script>x</script>'.repeat(N / 2),
    'many JSON-LD blocks': '<script type="application/ld+json">{"a":1}</script>'.repeat(N / 4),
  };
  for (const [name, body] of Object.entries(cases)) {
    test(name, () => {
      const message = msg(body);
      // twice: the slowness this guards against only showed up on repeated runs
      for (let round = 0; round < 2; round++) {
        expect(timed(() => htmlToText(body))).toBeLessThan(LIMIT_MS);
        expect(timed(() => extractFlightInfo(message))).toBeLessThan(LIMIT_MS);
      }
    });
  }

  test('thousands of repeated routes', () => {
    const text = 'MAD-FCO '.repeat(25000);
    expect(timed(() => findRoutes(text))).toBeLessThan(LIMIT_MS);
    expect(timed(() => extractFlightInfo(msg(text, 'text/plain')))).toBeLessThan(LIMIT_MS);
    expect(timed(() => extractFlightInfo(msg('Madrid (MAD) to Rome (FCO) '.repeat(8000), 'text/plain')))).toBeLessThan(LIMIT_MS);
  });

  test('a 5 MB pasted email', () => {
    const big = ('<div>' + 'x'.repeat(50) + '<script ').repeat(90000);
    expect(timed(() => importFlightsFromEmails({ text: big }))).toBeLessThan(LIMIT_MS * 2);
  });
});

describe('the linear scanners behave like the patterns they replaced', () => {
  test('comments, style, script, head and title blocks are removed', () => {
    expect(htmlToText('<head><title>T</title></head><body>A<!-- hidden -->B<style>p{}</style>C<script>var x="<b>";</script>D</body>')).toBe('A B C D');
    expect(htmlToText('<STYLE type="text/css">x</STYLE >JFK<Script>y</SCRIPT>LAX')).toBe('JFK LAX');
  });
  test('table cells stay apart and entities are decoded', () => {
    expect(htmlToText('<td>JFK</td><td>LAX</td>&nbsp;&amp;&#233;')).toBe('JFK LAX &é');
  });
  test('an unclosed block keeps the visible text', () => {
    expect(htmlToText('before <!-- never closed JFK to LAX')).toContain('JFK to LAX');
    expect(htmlToText('a <script>b')).toBe('a b');
  });
  test('"<" that is not a tag is kept', () => {
    expect(stripTags('price < 400 and more')).toBe('price < 400 and more');
    expect(stripHtmlBlocks('no blocks here')).toBe('no blocks here');
  });
  test('JSON-LD is still found, in any letter case, after other scripts', () => {
    const ld = JSON.stringify({ '@context': 'http://schema.org', '@type': 'FlightReservation',
      reservationFor: { '@type': 'Flight', flightNumber: '325', airline: { '@type': 'Airline', iataCode: 'LH' },
        departureAirport: { '@type': 'Airport', iataCode: 'VCE' }, arrivalAirport: { '@type': 'Airport', iataCode: 'FRA' }, departureTime: '2026-12-27T06:45:00+01:00' } });
    const html = `<html><script>var a=1;</script><SCRIPT TYPE='application/ld+json'>\n<!--${ld}-->\n</SCRIPT ><p>x</p></html>`;
    const flights = extractFlightInfo(msg(html));
    expect(flights).toHaveLength(1);
    expect(flights[0]).toMatchObject({ origin: 'VCE', destination: 'FRA', date: '2026-12-27' });
  });
});
