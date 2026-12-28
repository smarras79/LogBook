import {
  extractFlightInfo, findDates, findFlightNumbers, findRoutes,
  mergeFlightSuggestions, groupRoundTrips, isAlreadyLogged,
} from '../gmailParsingService';
import { makeMessage, brief } from '../../testUtils/gmailFixtures';

describe('findDates', () => {
  const iso = (text, opts) => findDates(text, opts).map(d => d.iso);

  test('common formats', () => {
    expect(iso('Depart 2025-02-27 at 10:00')).toEqual(['2025-02-27']);
    expect(iso('Thu, 27 Feb 2025')).toEqual(['2025-02-27']);
    expect(iso('27FEB25')).toEqual(['2025-02-27']);
    expect(iso('27-Feb-25')).toEqual(['2025-02-27']);
    expect(iso('February 27, 2025')).toEqual(['2025-02-27']);
    expect(iso('Feb 27 2025')).toEqual(['2025-02-27']);
    expect(iso('27.02.2025')).toEqual(['2025-02-27']);
    expect(iso('2025/02/27')).toEqual(['2025-02-27']);
  });

  test('other languages', () => {
    expect(iso('27 de febrero de 2025')).toEqual(['2025-02-27']);
    expect(iso('3 mar 2025')).toEqual(['2025-03-03']);
    expect(iso('lunedì 4 agosto 2025')).toEqual(['2025-08-04']);
    expect(iso('12 março 2025')).toEqual(['2025-03-12']);
    expect(iso('1 août 2025')).toEqual(['2025-08-01']);
    expect(iso('15. Dezember 2025')).toEqual(['2025-12-15']);
    expect(iso('dv. 5 de setembre de 2025')).toEqual(['2025-09-05']);
  });

  test('ambiguous numeric dates use the email date and locale hints', () => {
    // 03/04/2025: 3 April (day-first) vs 4 March (month-first)
    expect(iso('03/04/2025', { emailIso: '2025-03-20' })).toEqual(['2025-04-03']);
    expect(iso('03/04/2025', { emailIso: '2025-02-01', usStyle: true })).toEqual(['2025-03-04']);
    expect(iso('03/04/2025', { emailIso: '2025-02-01' })).toEqual(['2025-04-03']);
    expect(iso('13/04/2025')).toEqual(['2025-04-13']);
    expect(iso('04/13/2025')).toEqual(['2025-04-13']);
  });

  test('missing year is inferred from the email date', () => {
    expect(iso('Thu 27 Feb 14:05', { emailIso: '2025-01-10' })).toEqual(['2025-02-27']);
    expect(iso('Fri, Jan 3', { emailIso: '2025-12-20' })).toEqual(['2026-01-03']);
    expect(iso('27 de febrero', { emailIso: '2025-01-10' })).toEqual(['2025-02-27']);
  });

  test('does not invent dates', () => {
    expect(iso('you 1 may bring 2 set of keys, call 10.30 or 555-12-3456')).toEqual([]);
    expect(iso('31/02/2025')).toEqual([]);
    expect(iso('Feb 10:30')).toEqual([]);
  });

  test('flags booking/issue dates as non-travel', () => {
    const d = findDates('Date of issue: 05 Jan 2025 Departure: 27 Feb 2025');
    expect(d.map(x => x.travel)).toEqual([false, true]);
  });
});

describe('findFlightNumbers', () => {
  const fns = (text, code) => findFlightNumbers(text, code).map(f => f.fn);

  test('real flight numbers', () => {
    expect(fns('Flight UA123 and LH 456, then 6E 2041 / U2 8001 / FR1885')).toEqual(['UA123', 'LH456', '6E2041', 'U28001', 'FR1885']);
    expect(fns('BA0178')).toEqual(['BA178']);
  });

  test('ignores aircraft types, times, zip codes and words', () => {
    expect(fns('Airbus A320, A321neo, B737 at 10 AM 12 Mar, Chicago IL 60606, Atlanta GA 30320')).toEqual([]);
    expect(fns('ARRIVE AT 10:30, US 100, PM 5')).toEqual([]);
  });

  test('ambiguous designators need compact form or a flight keyword', () => {
    expect(fns('TO 3450 points')).toEqual([]);
    expect(fns('Flight TO 3450')).toEqual(['TO3450']);
    expect(fns('AT205')).toEqual(['AT205']);
  });

  test('"Flight 1234" uses the sending airline', () => {
    expect(fns('Flight 1234 to Denver', 'UA')).toEqual(['UA1234']);
    expect(fns('Flight 1234 to Denver', '')).toEqual([]);
  });
});

describe('findRoutes', () => {
  const routes = (text) => findRoutes(text).map(r => `${r.origin}-${r.destination}`);

  test('parenthesised codes', () => {
    expect(routes('New York (JFK) to London (LHR)')).toEqual(['JFK-LHR']);
    expect(routes('Venice (VCE) 10:00 Frankfurt (FRA) 11:25 Frankfurt (FRA) 13:00 Montreal (YUL) 15:05')).toEqual(['VCE-FRA', 'FRA-YUL']);
    expect(routes('Roma (FCO) → Milano (LIN) → Olbia (OLB)')).toEqual(['FCO-LIN', 'LIN-OLB']);
  });

  test('airports that are also words/time zones are accepted in explicit routes', () => {
    expect(routes('Istanbul (IST) - Delhi (DEL)')).toEqual(['IST-DEL']);
    expect(routes('Manchester (MAN) to Las Vegas (LAS)')).toEqual(['MAN-LAS']);
  });

  test('bare codes', () => {
    expect(routes('JFK → LHR')).toEqual(['JFK-LHR']);
    expect(routes('Route: MAD-BCN')).toEqual(['MAD-BCN']);
    expect(routes('JFK-LHR-FCO')).toEqual(['JFK-LHR', 'LHR-FCO']);
    expect(routes('Departure: Madrid MAD 10:00 Arrival: Rome FCO 12:30')).toEqual(['MAD-FCO']);
  });

  test('ignores non-airports', () => {
    expect(routes('Pay in USD/EUR, open MON-FRI, total (EUR) (USD), THE-END')).toEqual([]);
    expect(routes('times shown in (CET) and (GMT)')).toEqual([]);
  });
});

describe('extractFlightInfo', () => {
  test('JSON-LD reservation, including decorated airport codes', () => {
    const html = `<html><head><script type="application/ld+json">
      [{"@context":"http://schema.org","@type":"FlightReservation","reservationNumber":"2DZWLX",
        "reservationStatus":"http://schema.org/ReservationConfirmed",
        "underName":{"@type":"Person","name":"Jane Doe"},
        "reservationFor":{"@type":"Flight","flightNumber":"325","airline":{"@type":"Airline","name":"Lufthansa","iataCode":"LH"},
          "departureAirport":{"@type":"Airport","name":"Venice","iataCode":"(VCE)"},
          "arrivalAirport":{"@type":"Airport","name":"Frankfurt","iataCode":"(FRA)"},
          "departureTime":"2026-12-27T06:40:00+01:00","arrivalTime":"2026-12-27T08:05:00+01:00"}},
       {"@context":"http://schema.org","@type":"FlightReservation","reservationNumber":"2DZWLX",
        "reservationFor":{"@type":"Flight","flightNumber":"AC845","airline":{"@type":"Airline","name":"Air Canada","iataCode":"AC"},
          "departureAirport":{"@type":"Airport","iataCode":"FRA"},"arrivalAirport":{"@type":"Airport","iataCode":"YUL"},
          "departureTime":"2026-12-31T10:00:00+01:00"}}]
      </script></head><body>Hello Jane</body></html>`;
    const flights = extractFlightInfo(makeMessage({ from: 'Lufthansa <booking@lufthansa.com>', subject: 'Booking details', html, date: '2026-11-01' }));
    expect(brief(flights)).toEqual(['VCE-FRA 2026-12-27 LH325', 'FRA-YUL 2026-12-31 AC845']);
    expect(flights[0]).toMatchObject({ airline: 'Lufthansa', source: 'json-ld', confidence: 'high' });
  });

  test('JSON-LD: @graph wrapper, cancelled reservations skipped, per-passenger duplicates collapsed', () => {
    const res = (status) => ({
      '@type': 'FlightReservation', reservationNumber: 'ABC123', reservationStatus: status,
      reservationFor: { '@type': 'Flight', flightNumber: 'UA 901', airline: { iataCode: 'UA', name: 'United' },
        departureAirport: { iataCode: 'SFO' }, arrivalAirport: { iataCode: 'LHR' }, departureTime: '2025-06-01T19:00:00-07:00' },
    });
    const html = (obj) => `<script type='application/ld+json'>${JSON.stringify(obj)}</script>`;
    const ok = extractFlightInfo(makeMessage({ html: html({ '@context': 'http://schema.org', '@graph': [res('Confirmed'), res('Confirmed')] }) }));
    expect(brief(ok)).toEqual(['SFO-LHR 2025-06-01 UA901']);
    expect(extractFlightInfo(makeMessage({ html: html(res('http://schema.org/ReservationCancelled')) }))).toBeNull();
  });

  test('US airline confirmation with connection (date before each segment)', () => {
    const html = `<table><tr><td>Confirmation Number:</td><td>K4PQ7Z</td></tr></table>
      <h2>Flight 1 of 2</h2><table><tr><td>Fri, Mar 14, 2025</td><td>UA 1542</td><td>Boeing 737-900</td></tr>
      <tr><td>Depart: 8:05 AM</td><td>San Francisco, CA, US (SFO)</td></tr><tr><td>Arrive: 2:25 PM</td><td>Chicago, IL, US (ORD)</td></tr></table>
      <h2>Flight 2 of 2</h2><table><tr><td>Fri, Mar 14, 2025</td><td>UA 2087</td><td>Airbus A320</td></tr>
      <tr><td>Depart: 3:40 PM</td><td>Chicago, IL, US (ORD)</td></tr><tr><td>Arrive: 6:45 PM</td><td>Boston, MA, US (BOS)</td></tr></table>
      <p>Purchase date: Jan 05, 2025. United Airlines, 233 S. Wacker Drive, Chicago, IL 60606</p>`;
    const flights = extractFlightInfo(makeMessage({ from: 'United Airlines <Receipts@united.com>', subject: 'eTicket Itinerary and Receipt for Confirmation K4PQ7Z', html, date: '2025-01-05' }));
    expect(brief(flights)).toEqual(['SFO-ORD 2025-03-14 UA1542', 'ORD-BOS 2025-03-14 UA2087']);
    expect(flights.map(f => f.aircraftType)).toEqual(['Boeing 737-900', 'Airbus A320']);
    expect(flights[0]).toMatchObject({ airline: 'United Airlines', confirmationNumber: 'K4PQ7Z', confidence: 'medium' });
  });

  test('round trip with details after each route, and a trip summary on top', () => {
    const plain = `Your booking reference: X7K2LM
Trip: Barcelona (BCN) - Rome (FCO)

OUTBOUND
Barcelona (BCN) 07:10 -> Rome (FCO) 09:00
Flight VY6100 | Tue 03 Jun 2025 | Airbus A320
RETURN
Rome (FCO) 21:15 -> Barcelona (BCN) 23:05
Flight VY6105 | Sun 08 Jun 2025 | Airbus A321`;
    const flights = extractFlightInfo(makeMessage({ from: 'Vueling <noreply@vueling.com>', subject: 'Your booking confirmation', plain, date: '2025-04-01' }));
    expect(brief(flights)).toEqual(['BCN-FCO 2025-06-03 VY6100', 'FCO-BCN 2025-06-08 VY6105']);
  });

  test('summary route is dropped when the legs of the connection are listed', () => {
    const plain = `Booking reference: QW3RTY  Itinerary
New York (JFK) to Rome (FCO)
Mon 07 Jul 2025  BA178  New York (JFK) 08:00  London (LHR) 20:00
Tue 08 Jul 2025  BA560  London (LHR) 07:30  Rome (FCO) 11:00`;
    const flights = extractFlightInfo(makeMessage({ from: 'British Airways <ba.e-ticket@email.ba.com>', subject: 'Your e-ticket receipt', plain, date: '2025-05-01' }));
    expect(brief(flights)).toEqual(['JFK-LHR 2025-07-07 BA178', 'LHR-FCO 2025-07-08 BA560']);
  });

  test('Italian low-cost confirmation to a small airport', () => {
    const html = `<div>Numero di prenotazione: AB12CD</div>
      <div>Volo FR 4721</div><div>sab 19 lug 2025</div>
      <div>Bergamo (BGY) 06:25</div><div>Olbia (OLB) 07:40</div>
      <div>Totale pagato 84,20 €</div>`;
    const flights = extractFlightInfo(makeMessage({ from: 'Ryanair <itinerary@ryanair.com>', subject: 'Conferma di prenotazione Ryanair', html, date: '2025-05-20' }));
    expect(brief(flights)).toEqual(['BGY-OLB 2025-07-19 FR4721']);
    expect(flights[0].airline).toBe('Ryanair');
  });

  test('Spanish confirmation with bare codes', () => {
    const plain = `Localizador: H9JK2P
Vuelo IB3252  12 de septiembre de 2025
Salida: Madrid MAD 15:45
Llegada: Roma FCO 18:15
Clase: Turista`;
    const flights = extractFlightInfo(makeMessage({ from: 'Iberia <iberia@comunicaciones.iberia.com>', subject: 'Confirmación de tu reserva', plain, date: '2025-07-01' }));
    expect(brief(flights)).toEqual(['MAD-FCO 2025-09-12 IB3252']);
    expect(flights[0].serviceClass).toBe('Economy');
  });

  test('multi-segment Gulf itinerary with flight number first', () => {
    const plain = `Booking reference (PNR): J8M4QT   E-ticket receipt
EK788 Thu, 27Feb25 Accra (ACC) 18:40 Dubai (DXB) 06:35 Boeing 777-300ER Economy Class
EK404 Fri, 28Feb25 Dubai (DXB) 09:40 Singapore (SIN) 21:00 Airbus A380-800 Business Class
EK355 Tue, 11Mar25 Singapore (SIN) 21:20 Dubai (DXB) 00:55 Airbus A380-800 Economy Class`;
    const flights = extractFlightInfo(makeMessage({ from: 'Emirates <do-not-reply@emirates.email>', subject: 'Emirates e-ticket', plain, date: '2025-01-15' }));
    expect(brief(flights)).toEqual(['ACC-DXB 2025-02-27 EK788', 'DXB-SIN 2025-02-28 EK404', 'SIN-DXB 2025-03-11 EK355']);
    expect(flights.map(f => f.serviceClass)).toEqual(['Economy', 'Business', 'Economy']);
    expect(flights[1].aircraftType).toBe('Airbus A380-800');
  });

  test('travel-agency email, airline taken from the flight number', () => {
    const html = `<p>Itinerary # 72910384455</p><p>Lisbon (LIS) → Ponta Delgada (PDL)</p>
      <p>Wed, Aug 20, 2025 · TP 1865 · Economy</p><p>Total: $212.40 charged to Visa ending 4242</p>`;
    const flights = extractFlightInfo(makeMessage({ from: 'Expedia <expedia@eg.expedia.com>', subject: 'Your flight itinerary', html, date: '2025-06-11' }));
    expect(brief(flights)).toEqual(['LIS-PDL 2025-08-20 TP1865']);
    expect(flights[0].airline).toBe('TAP Air Portugal');
  });

  test('non-ASCII text survives decoding', () => {
    const html = `<p>Código de reserva: Z3X9KQ</p><p>São Paulo (GRU) → Ciudad de México (MEX)</p><p>AM 15 · 5 março 2025</p>`;
    const flights = extractFlightInfo(makeMessage({ from: 'Aeroméxico <no-reply@aeromexico.com>', subject: 'Confirmação', html, date: '2025-02-01' }));
    expect(brief(flights)).toEqual(['GRU-MEX 2025-03-05 -']);
    expect(flights[0].airline).toBe('Aeroméxico');
  });

  test('plain and HTML alternatives are not double-counted', () => {
    const body = 'Booking reference: RT5YU8 Flight LH400 12 Oct 2025 Frankfurt (FRA) New York (JFK)';
    const flights = extractFlightInfo(makeMessage({ from: 'lufthansa@lufthansa.com', subject: 'Booking', plain: body, html: `<p>${body}</p>`, date: '2025-08-01' }));
    expect(brief(flights)).toEqual(['FRA-JFK 2025-10-12 LH400']);
  });

  test('no date in the email falls back to the email date and is flagged', () => {
    const flights = extractFlightInfo(makeMessage({ from: 'x@klm.com', subject: 'Your boarding pass', plain: 'Boarding pass KL1009 Amsterdam (AMS) London (LHR) Seat 14A', date: '2025-03-09T08:00:00Z' }));
    expect(brief(flights)).toEqual(['AMS-LHR 2025-03-09 KL1009']);
    expect(flights[0]).toMatchObject({ dateSource: 'email', confidence: 'low' });
  });

  describe('things that are not booked flights', () => {
    const none = (msg) => expect(extractFlightInfo(makeMessage(msg))).toBeNull();

    test('fare sale', () => none({
      from: 'United <deals@news.united.com>', subject: 'Fly from Chicago (ORD) to Denver (DEN) from $79',
      html: '<p>Sale ends 12 Mar 2025. Chicago (ORD) to Denver (DEN) from $79 one way. Book by Friday.</p>',
    }));
    test('promotion that mentions a flight number', () => none({
      from: 'Airline <offers@lufthansa.com>', labelIds: ['INBOX', 'CATEGORY_PROMOTIONS'],
      subject: 'New route!', html: '<p>LH 400 Frankfurt (FRA) – New York (JFK) now daily. Check-in online.</p>',
    }));
    test('hotel booking', () => none({
      from: 'Booking.com <noreply@booking.com>', subject: 'Your booking is confirmed',
      html: '<p>Confirmation number: 4821.337.901 Check-in Fri 14 Mar 2025 Check-out Sun 16 Mar 2025 Hotel Roma, price EUR 240 (EUR)</p>',
    }));
    test('bank statement', () => none({
      from: 'My Bank <alerts@mybank.com>', subject: 'Your statement is ready',
      html: '<p>Payment of USD 450.00 to UNITED AIRLINES on 03/04/2025. Card ending 1234. Reference: TX99812A</p>',
    }));
    test('train ticket', () => none({
      from: 'Trenitalia <noreply@trenitalia.com>', subject: 'Il tuo biglietto',
      html: '<p>Codice prenotazione PNR: ABC123 Roma Termini - Milano Centrale 12 mar 2025 Frecciarossa 9614</p>',
    }));
    test('cancellation notice', () => none({
      from: 'x@ryanair.com', subject: 'Your flight has been cancelled',
      html: '<p>Reservation number AB12CD. Flight FR 4721 Bergamo (BGY) Olbia (OLB) 19 Jul 2025 is cancelled.</p>',
    }));
    test('attachments are never read', () => none({
      from: 'friend@example.com', subject: 'see attached',
      plain: 'Here you go', attachments: [{ text: 'Booking reference: RT5YU8 Flight LH400 12 Oct 2025 Frankfurt (FRA) New York (JFK)' }],
    }));
  });

  test('returns only flight fields — no email text, names or payment data', () => {
    const html = `<p>Dear Jane Doe, confirmation number: K4PQ7Z. Card ending 4242, total $512.</p>
      <p>Fri, Mar 14, 2025 UA 1542 San Francisco (SFO) Chicago (ORD)</p>`;
    const msg = makeMessage({ from: 'United <Receipts@united.com>', subject: 'Receipt for Jane Doe', html });
    msg.snippet = 'Dear Jane Doe, confirmation number';
    const flights = extractFlightInfo(msg);
    expect(Object.keys(flights[0]).sort()).toEqual([
      'aircraftType', 'airline', 'confidence', 'confirmationNumber', 'date', 'dateSource',
      'destination', 'flightNumber', 'id', 'origin', 'serviceClass', 'source',
    ]);
    expect(JSON.stringify(flights)).not.toMatch(/Jane|4242|512|Receipt|snippet/);
  });

  test('never throws on odd input', () => {
    expect(extractFlightInfo(null)).toBeNull();
    expect(extractFlightInfo({})).toBeNull();
    expect(extractFlightInfo({ id: 'x', payload: {} })).toBeNull();
    expect(extractFlightInfo({ id: 'x', payload: { headers: [], parts: [{ mimeType: 'text/html', body: { data: '%%%not-base64%%%' } }] } })).toBeNull();
    expect(extractFlightInfo(makeMessage({ html: '<script type="application/ld+json">{broken</script>' }))).toBeNull();
  });
});

describe('cross-email helpers', () => {
  const f = (o) => ({ id: 'm1-seg0', origin: 'JFK', destination: 'LHR', date: '2025-07-07', flightNumber: 'BA178',
    airline: 'British Airways', aircraftType: '', serviceClass: 'Economy', confirmationNumber: 'QW3RTY',
    source: 'text', confidence: 'medium', dateSource: 'text', ...o });

  test('confirmation + check-in reminder + boarding pass collapse into one flight', () => {
    const merged = mergeFlightSuggestions([
      f({ id: 'a-seg0', aircraftType: '' }),
      f({ id: 'b-seg0', flightNumber: '', aircraftType: 'Boeing 777-200', confidence: 'low' }),
      f({ id: 'c-seg0', date: '2025-07-06', dateSource: 'email', confidence: 'low' }),
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ date: '2025-07-07', flightNumber: 'BA178', aircraftType: 'Boeing 777-200' });
  });

  test('different flights on the same route and day stay separate', () => {
    expect(mergeFlightSuggestions([f({}), f({ id: 'z-seg0', flightNumber: 'BA112', confirmationNumber: 'OTHER1' })])).toHaveLength(2);
  });

  test('same flight on firm, different dates stays separate (e.g. a weekly commute)', () => {
    expect(mergeFlightSuggestions([f({}), f({ id: 'z-seg0', date: '2025-07-14' })])).toHaveLength(2);
  });

  test('structured data wins over text', () => {
    const merged = mergeFlightSuggestions([f({ id: 't-seg0', airline: 'BA' }), f({ id: 'l-ld0', source: 'json-ld', confidence: 'high', dateSource: 'structured' })]);
    expect(merged).toHaveLength(1);
    expect(merged[0].source).toBe('json-ld');
  });

  test('round trips are paired within a booking', () => {
    const grouped = groupRoundTrips([f({}), f({ id: 'm1-seg1', origin: 'LHR', destination: 'JFK', date: '2025-07-20', flightNumber: 'BA177' }),
      f({ id: 'm9-seg0', origin: 'LHR', destination: 'JFK', date: '2025-09-01', flightNumber: 'BA175', confirmationNumber: 'ZZZZZ1' })]);
    expect(grouped).toHaveLength(2);
    expect(grouped[0]).toMatchObject({ isRoundTrip: true, returnDate: '2025-07-20' });
    expect(grouped[1].isRoundTrip).toBeUndefined();
  });

  test('isAlreadyLogged', () => {
    const logbook = [
      { origin: 'JFK', destination: 'LHR', date: '2025-07-07' },
      { origin: 'BCN', destination: 'FCO', date: '2025-06-03', isRoundTrip: true, returnDate: '2025-06-08' },
      { origin: 'SFO', destination: 'BOS', date: '2025-03-14', legs: [{ origin: 'SFO', destination: 'ORD' }, { origin: 'ORD', destination: 'BOS' }] },
    ];
    expect(isAlreadyLogged(f({}), logbook)).toBe(true);
    expect(isAlreadyLogged(f({ date: '2025-07-08' }), logbook)).toBe(false);
    expect(isAlreadyLogged(f({ origin: 'FCO', destination: 'BCN', date: '2025-06-08' }), logbook)).toBe(true);
    expect(isAlreadyLogged(f({ origin: 'ORD', destination: 'BOS', date: '2025-03-14' }), logbook)).toBe(true);
  });
});
