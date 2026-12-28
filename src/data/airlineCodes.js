// IATA airline designators → display name.
// Used by the Gmail import to validate flight numbers (so "A320" or "PM 5" are
// never mistaken for a flight) and to name the airline of each segment.
export const AIRLINE_CODES = {
  // North America
  AA: 'American Airlines', DL: 'Delta Air Lines', UA: 'United Airlines', WN: 'Southwest Airlines',
  B6: 'JetBlue', AS: 'Alaska Airlines', NK: 'Spirit Airlines', F9: 'Frontier Airlines',
  HA: 'Hawaiian Airlines', G4: 'Allegiant Air', SY: 'Sun Country Airlines', MX: 'Breeze Airways',
  XP: 'Avelo Airlines', AC: 'Air Canada', WS: 'WestJet', PD: 'Porter Airlines', TS: 'Air Transat',
  F8: 'Flair Airlines', AM: 'Aeroméxico', Y4: 'Volaris', VB: 'VivaAerobus',
  // Europe
  BA: 'British Airways', VS: 'Virgin Atlantic', U2: 'easyJet', LS: 'Jet2', EI: 'Aer Lingus',
  FR: 'Ryanair', RK: 'Ryanair UK', LH: 'Lufthansa', EW: 'Eurowings', DE: 'Condor', X3: 'TUI fly',
  EN: 'Air Dolomiti', LX: 'Swiss', WK: 'Edelweiss Air', OS: 'Austrian', SN: 'Brussels Airlines',
  AF: 'Air France', TO: 'Transavia France', HV: 'Transavia', KL: 'KLM', LG: 'Luxair',
  IB: 'Iberia', I2: 'Iberia Express', YW: 'Air Nostrum', VY: 'Vueling', UX: 'Air Europa',
  V7: 'Volotea', NT: 'Binter Canarias', TP: 'TAP Air Portugal', S4: 'Azores Airlines',
  AZ: 'ITA Airways', NO: 'Neos', XZ: 'Aeroitalia', SK: 'SAS', DY: 'Norwegian', D8: 'Norwegian',
  AY: 'Finnair', FI: 'Icelandair', BT: 'airBaltic', LO: 'LOT Polish Airlines', OK: 'Czech Airlines',
  QS: 'Smartwings', W6: 'Wizz Air', W9: 'Wizz Air UK', W4: 'Wizz Air Malta', RO: 'TAROM',
  FB: 'Bulgaria Air', JU: 'Air Serbia', OU: 'Croatia Airlines', A3: 'Aegean Airlines',
  OA: 'Olympic Air', GQ: 'Sky Express', KM: 'KM Malta Airlines', CY: 'Cyprus Airways',
  TK: 'Turkish Airlines', PC: 'Pegasus Airlines', XQ: 'SunExpress', VF: 'AJet',
  SU: 'Aeroflot', S7: 'S7 Airlines', PS: 'Ukraine International', HY: 'Uzbekistan Airways',
  KC: 'Air Astana', J2: 'Azerbaijan Airlines',
  // Middle East
  EK: 'Emirates', FZ: 'flydubai', EY: 'Etihad Airways', G9: 'Air Arabia', QR: 'Qatar Airways',
  SV: 'Saudia', XY: 'flynas', F3: 'flyadeal', GF: 'Gulf Air', KU: 'Kuwait Airways',
  J9: 'Jazeera Airways', WY: 'Oman Air', OV: 'SalamAir', RJ: 'Royal Jordanian',
  ME: 'Middle East Airlines', LY: 'El Al', IZ: 'Arkia', IA: 'Iraqi Airways',
  // Africa
  MS: 'EgyptAir', AT: 'Royal Air Maroc', TU: 'Tunisair', AH: 'Air Algérie',
  ET: 'Ethiopian Airlines', KQ: 'Kenya Airways', SA: 'South African Airways', FA: 'FlySafair',
  '4Z': 'Airlink', WB: 'RwandAir', TC: 'Air Tanzania', MK: 'Air Mauritius', HM: 'Air Seychelles',
  P4: 'Air Peace', KP: 'ASKY Airlines', HF: 'Air Côte d\'Ivoire', DT: 'TAAG Angola Airlines',
  // Asia
  SQ: 'Singapore Airlines', TR: 'Scoot', MH: 'Malaysia Airlines', AK: 'AirAsia', D7: 'AirAsia X',
  FD: 'Thai AirAsia', QZ: 'Indonesia AirAsia', TG: 'Thai Airways', PG: 'Bangkok Airways',
  VN: 'Vietnam Airlines', VJ: 'VietJet Air', PR: 'Philippine Airlines', '5J': 'Cebu Pacific',
  GA: 'Garuda Indonesia', JT: 'Lion Air', ID: 'Batik Air', CX: 'Cathay Pacific',
  UO: 'HK Express', HX: 'Hong Kong Airlines', CI: 'China Airlines', BR: 'EVA Air',
  JX: 'Starlux Airlines', CA: 'Air China', MU: 'China Eastern', CZ: 'China Southern',
  HU: 'Hainan Airlines', MF: 'Xiamen Airlines', '3U': 'Sichuan Airlines', '9C': 'Spring Airlines',
  NH: 'ANA', JL: 'Japan Airlines', MM: 'Peach Aviation', GK: 'Jetstar Japan', ZG: 'Zipair',
  KE: 'Korean Air', OZ: 'Asiana Airlines', '7C': 'Jeju Air', LJ: 'Jin Air', TW: 'T\'way Air',
  AI: 'Air India', IX: 'Air India Express', '6E': 'IndiGo', SG: 'SpiceJet', QP: 'Akasa Air',
  UK: 'Vistara', UL: 'SriLankan Airlines', BG: 'Biman Bangladesh', PK: 'Pakistan International',
  RA: 'Nepal Airlines',
  // Oceania
  QF: 'Qantas', JQ: 'Jetstar', VA: 'Virgin Australia', NZ: 'Air New Zealand', FJ: 'Fiji Airways',
  // Latin America
  LA: 'LATAM', JJ: 'LATAM Brasil', G3: 'GOL', AD: 'Azul', AV: 'Avianca', CM: 'Copa Airlines',
  AR: 'Aerolíneas Argentinas', FO: 'Flybondi', H2: 'Sky Airline', JA: 'JetSMART',
  OB: 'Boliviana de Aviación', BW: 'Caribbean Airlines', CU: 'Cubana',
};

// Designators that are also common upper-case words/abbreviations. A flight
// number using one of these is only accepted when written compactly ("AT205")
// or right after a flight keyword ("Flight AT 205").
export const AMBIGUOUS_AIRLINE_CODES = new Set([
  'AT', 'AM', 'NO', 'TO', 'OK', 'ME', 'ID', 'PS', 'DE', 'EN', 'LA', 'TU', 'VA', 'SA', 'IA',
  'FA', 'HA', 'MX', 'PD', 'TS', 'AD', 'AR', 'CA', 'GA', 'PR', 'RA', 'UK',
]);

// Sender domains → airline name. An empty name marks an online travel agency or
// booking tool that sells flights for many airlines.
export const SENDER_DOMAINS = {
  // North America
  'united.com': 'United Airlines', 'delta.com': 'Delta Air Lines', 'aa.com': 'American Airlines',
  'southwest.com': 'Southwest Airlines', 'jetblue.com': 'JetBlue', 'alaskaair.com': 'Alaska Airlines',
  'spirit.com': 'Spirit Airlines', 'flyfrontier.com': 'Frontier Airlines',
  'hawaiianairlines.com': 'Hawaiian Airlines', 'allegiantair.com': 'Allegiant Air',
  'suncountry.com': 'Sun Country Airlines', 'flybreeze.com': 'Breeze Airways',
  'aircanada.com': 'Air Canada', 'aircanada.ca': 'Air Canada', 'westjet.com': 'WestJet',
  'flyporter.com': 'Porter Airlines', 'airtransat.com': 'Air Transat',
  'aeromexico.com': 'Aeroméxico', 'volaris.com': 'Volaris', 'vivaaerobus.com': 'VivaAerobus',
  // Europe
  'britishairways.com': 'British Airways', 'ba.com': 'British Airways',
  'virginatlantic.com': 'Virgin Atlantic', 'virgin-atlantic.com': 'Virgin Atlantic',
  'easyjet.com': 'easyJet', 'jet2.com': 'Jet2', 'aerlingus.com': 'Aer Lingus',
  'ryanair.com': 'Ryanair', 'ryanairmail.com': 'Ryanair', 'lufthansa.com': 'Lufthansa',
  'lufthansa-group.com': 'Lufthansa', 'eurowings.com': 'Eurowings', 'condor.com': 'Condor',
  'tuifly.com': 'TUI fly', 'airdolomiti.it': 'Air Dolomiti', 'swiss.com': 'Swiss',
  'flyedelweiss.com': 'Edelweiss Air', 'austrian.com': 'Austrian',
  'brusselsairlines.com': 'Brussels Airlines', 'airfrance.com': 'Air France',
  'airfrance.fr': 'Air France', 'airfrance-klm.com': 'Air France', 'klm.com': 'KLM',
  'klm-mail.com': 'KLM', 'transavia.com': 'Transavia', 'luxair.lu': 'Luxair',
  'iberia.com': 'Iberia', 'iberia.es': 'Iberia', 'iberiaexpress.com': 'Iberia Express',
  'vueling.com': 'Vueling', 'aireuropa.com': 'Air Europa', 'volotea.com': 'Volotea',
  'bintercanarias.com': 'Binter Canarias', 'tap.pt': 'TAP Air Portugal',
  'flytap.com': 'TAP Air Portugal', 'tapportugal.com': 'TAP Air Portugal',
  'ita-airways.com': 'ITA Airways', 'itaspa.com': 'ITA Airways', 'alitalia.com': 'Alitalia',
  'neosair.it': 'Neos', 'aeroitalia.com': 'Aeroitalia', 'sas.se': 'SAS', 'flysas.com': 'SAS',
  'norwegian.com': 'Norwegian', 'finnair.com': 'Finnair', 'icelandair.com': 'Icelandair',
  'icelandair.is': 'Icelandair', 'airbaltic.com': 'airBaltic', 'lot.com': 'LOT Polish Airlines',
  'wizzair.com': 'Wizz Air', 'tarom.ro': 'TAROM', 'airserbia.com': 'Air Serbia',
  'croatiaairlines.hr': 'Croatia Airlines', 'croatiaairlines.com': 'Croatia Airlines',
  'aegeanair.com': 'Aegean Airlines', 'olympicair.com': 'Olympic Air',
  'skyexpress.gr': 'Sky Express', 'airmalta.com': 'Air Malta', 'kmmaltairlines.com': 'KM Malta Airlines',
  'turkishairlines.com': 'Turkish Airlines', 'thy.com': 'Turkish Airlines',
  'flypgs.com': 'Pegasus Airlines', 'pegasusairlines.com': 'Pegasus Airlines',
  'sunexpress.com': 'SunExpress', 'aeroflot.ru': 'Aeroflot', 'airastana.com': 'Air Astana',
  // Middle East
  'emirates.com': 'Emirates', 'emirates.email': 'Emirates', 'flydubai.com': 'flydubai',
  'etihad.com': 'Etihad Airways', 'etihad.ae': 'Etihad Airways', 'airarabia.com': 'Air Arabia',
  'qatarairways.com': 'Qatar Airways', 'qatarairways.com.qa': 'Qatar Airways',
  'saudia.com': 'Saudia', 'flynas.com': 'flynas', 'gulfair.com': 'Gulf Air',
  'kuwaitairways.com': 'Kuwait Airways', 'omanair.com': 'Oman Air', 'rj.com': 'Royal Jordanian',
  'mea.com.lb': 'Middle East Airlines', 'elal.com': 'El Al', 'elal.co.il': 'El Al',
  // Africa
  'egyptair.com': 'EgyptAir', 'royalairmaroc.com': 'Royal Air Maroc', 'tunisair.com': 'Tunisair',
  'airalgerie.dz': 'Air Algérie', 'ethiopianairlines.com': 'Ethiopian Airlines',
  'kenya-airways.com': 'Kenya Airways', 'kenyanairways.com': 'Kenya Airways',
  'flysaa.com': 'South African Airways', 'flysafair.co.za': 'FlySafair',
  'flyairlink.com': 'Airlink', 'rwandair.com': 'RwandAir', 'airmauritius.com': 'Air Mauritius',
  // Asia
  'singaporeair.com': 'Singapore Airlines', 'singaporeair.com.sg': 'Singapore Airlines',
  'flyscoot.com': 'Scoot', 'silkair.com': 'SilkAir', 'malaysiaairlines.com': 'Malaysia Airlines',
  'airasia.com': 'AirAsia', 'thaiairways.com': 'Thai Airways', 'bangkokair.com': 'Bangkok Airways',
  'vietnamairlines.com': 'Vietnam Airlines', 'vietjetair.com': 'VietJet Air',
  'philippineairlines.com': 'Philippine Airlines', 'cebupacificair.com': 'Cebu Pacific',
  'garuda-indonesia.com': 'Garuda Indonesia', 'lionair.co.id': 'Lion Air',
  'cathaypacific.com': 'Cathay Pacific', 'hkexpress.com': 'HK Express',
  'china-airlines.com': 'China Airlines', 'evaair.com': 'EVA Air', 'airchina.com': 'Air China',
  'ceair.com': 'China Eastern', 'csair.com': 'China Southern', 'hainanairlines.com': 'Hainan Airlines',
  'ana.co.jp': 'ANA', 'jal.com': 'Japan Airlines', 'jal.co.jp': 'Japan Airlines',
  'flypeach.com': 'Peach Aviation', 'koreanair.com': 'Korean Air', 'flyasiana.com': 'Asiana Airlines',
  'airindia.in': 'Air India', 'airindia.com': 'Air India', 'goindigo.in': 'IndiGo',
  'airindigo.com': 'IndiGo', 'spicejet.com': 'SpiceJet', 'vistara.com': 'Vistara',
  'airvistara.com': 'Vistara', 'srilankan.com': 'SriLankan Airlines',
  // Oceania
  'qantas.com': 'Qantas', 'qantas.com.au': 'Qantas', 'jetstar.com': 'Jetstar',
  'virginaustralia.com': 'Virgin Australia', 'airnewzealand.com': 'Air New Zealand',
  'airnewzealand.co.nz': 'Air New Zealand', 'fijiairways.com': 'Fiji Airways',
  // Latin America
  'latam.com': 'LATAM', 'tam.com.br': 'LATAM Brasil', 'voegol.com.br': 'GOL', 'gol.com': 'GOL',
  'voeazul.com.br': 'Azul', 'azul.com.br': 'Azul', 'avianca.com': 'Avianca',
  'copaair.com': 'Copa Airlines', 'aerolineas.com.ar': 'Aerolíneas Argentinas',
  'skyairline.com': 'Sky Airline', 'jetsmart.com': 'JetSMART', 'flybondi.com': 'Flybondi',
  // Online travel agencies and corporate booking tools
  'expedia.com': '', 'expediamail.com': '', 'booking.com': '', 'kayak.com': '', 'priceline.com': '',
  'orbitz.com': '', 'travelocity.com': '', 'cheapoair.com': '', 'cheapflights.com': '',
  'hopper.com': '', 'edreams.com': '', 'edreams.es': '', 'edreams.it': '', 'opodo.com': '',
  'lastminute.com': '', 'volagratis.com': '', 'bravofly.com': '', 'gotogate.com': '',
  'mytrip.com': '', 'trip.com': '', 'kiwi.com': '', 'skyscanner.com': '', 'skyscanner.net': '',
  'momondo.com': '', 'flightnetwork.com': '', 'studentuniverse.com': '', 'tripit.com': '',
  'concur.com': '', 'concursolutions.com': '', 'egencia.com': '', 'amextravel.com': '',
  'amexgbt.com': '', 'navan.com': '', 'tripactions.com': '', 'travelperk.com': '',
  'travelport.com': '', 'amadeus.com': '', 'amadeus.net': '', 'sabre.com': '',
  'checkmytrip.com': '', 'virtuallythere.com': '', 'tripcase.com': '', 'flightcentre.com': '',
  'logitravel.com': '', 'rumbo.es': '', 'atrapalo.com': '', 'despegar.com': '', 'decolar.com': '',
  'makemytrip.com': '', 'cleartrip.com': '', 'budgetair.com': '', 'travelgenio.com': '',
  'tix.nl': '', 'cheaptickets.com': '', 'onetravel.com': '', 'capitalonetravel.com': '',
  'chasetravel.com': '',
};

// Extract the (lower-case) domain of the address in a From header.
export const senderDomainOf = (fromHeader) => {
  const m = /<[^<>@\s]+@([^<>\s]+)>/.exec(fromHeader || '') || /[^<>@\s]+@([^<>\s,;]+)/.exec(fromHeader || '');
  return m ? m[1].toLowerCase().replace(/[.>]+$/, '') : '';
};

// Look up a From header in SENDER_DOMAINS, matching the domain itself or any
// subdomain of it (e.g. "news.email.aa.com" → aa.com).
// Returns { known: boolean, airline: string } ('' airline for travel agencies).
export const lookupSender = (fromHeader) => {
  const domain = senderDomainOf(fromHeader);
  if (!domain) return { known: false, airline: '' };
  const labels = domain.split('.');
  for (let i = 0; i < labels.length - 1; i++) {
    const candidate = labels.slice(i).join('.');
    if (Object.prototype.hasOwnProperty.call(SENDER_DOMAINS, candidate)) {
      return { known: true, airline: SENDER_DOMAINS[candidate] };
    }
  }
  return { known: false, airline: '' };
};

const NAME_TO_CODE = (() => {
  const map = {};
  for (const [code, name] of Object.entries(AIRLINE_CODES)) {
    const key = name.toLowerCase();
    if (!map[key]) map[key] = code;
  }
  return map;
})();

// IATA designator for an airline display name ('' if unknown).
export const airlineCodeForName = (name) => NAME_TO_CODE[(name || '').toLowerCase()] || '';
