# ✈️ SkyLog - Enhanced Flight Tracker

A modern, sophisticated web application for tracking your flight history with contemporary design, flexible airport search, and user authentication.

**Version:** 2.0.0  
**Platform:** macOS, Windows, Linux

---

## 🎨 What's New in Version 2.0

### 1. **Contemporary Modern Design**
- **Luxury Travel Aesthetic**: Premium design inspired by high-end airline lounges
- **Glassmorphism UI**: Frosted glass effects with smooth blur and transparency
- **Sophisticated Typography**: Playfair Display headers + DM Sans body text
- **Smooth Animations**: Spring-based transitions and micro-interactions
- **Gradient Accents**: Carefully crafted blue-to-purple gradients
- **Professional Color Palette**: Deep slate, clean whites, and blue accents

### 2. **Flexible Airport Selection**
- **Smart Search**: Type airport code, city name, or airport name
- **Autocomplete**: Real-time search results as you type
- **60+ Airports**: Comprehensive database covering all major world airports
- **Easy to Expand**: Simple JSON structure to add more airports
- **Visual Preview**: See full airport name and location before selecting

### 3. **User Registration & Authentication**
- **Secure Sign Up/Login**: Create an account to save your data
- **User Profiles**: Personal dashboard with your name and email
- **Persistent Storage**: All data saved to your account
- **Session Management**: Stay logged in across visits
- **Easy Logout**: Sign out securely anytime

---

## ✨ Features

### Core Features
- ✅ Track unlimited flights with any airport
- ✅ Automatic distance calculation (Haversine formula)
- ✅ Dual unit display (miles & kilometers)
- ✅ Service class tracking (Economy, Premium Economy, Business, First)
- ✅ Smart date-based sorting
- ✅ Edit and delete capabilities

### User Experience
- 🎨 Contemporary luxury design
- 🔍 Intelligent airport search
- 👤 User authentication system
- 📊 Real-time statistics dashboard
- 📱 Fully responsive (desktop, tablet, mobile)
- ⚡ Lightning-fast performance
- 💾 Automatic data persistence

### Statistics Dashboard
- **Total Flights**: Complete journey count
- **Distance Traveled**: Total miles and kilometers
- **Around the World**: Earth circumference multiplier

---

## 🚀 Quick Start

### Installation (3 Steps)

1. **Extract & Navigate**
   ```bash
   cd flight-tracker-enhanced
   ```

2. **Install Dependencies**
   ```bash
   npm install
   ```

3. **Start the Application**
   ```bash
   npm start
   ```

The app opens automatically at `http://localhost:3000`

---

## 📋 Prerequisites

**Required:**
- Node.js (v14.0.0 or higher)
- npm (v6.0.0 or higher)

**Installing Node.js on macOS:**
```bash
# Using Homebrew (recommended)
brew install node

# Verify installation
node --version
npm --version
```

---

## 🎯 User Guide

### First Time Setup

1. **Create Your Account**
   - Click "Create Account" on the welcome screen
   - Enter your full name
   - Provide email address
   - Set a secure password
   - Confirm your password
   - Click "Create Account"

2. **Sign In**
   - Enter your registered email
   - Enter your password
   - Click "Sign In"

### Adding Flights

1. **Click "Add Flight" button** (top right)

2. **Search for Origin Airport**
   - Start typing airport code (e.g., "JFK")
   - Or type city name (e.g., "New York")
   - Or type airport name (e.g., "Kennedy")
   - Select from dropdown

3. **Search for Destination**
   - Same search process as origin
   - Select your destination airport

4. **Set Flight Date**
   - Click the date picker
   - Select when you flew

5. **Choose Service Class**
   - Select from dropdown:
     - Economy
     - Premium Economy
     - Business
     - First

6. **Save Flight**
   - Click "Add Flight"
   - Flight appears in your history immediately

### Managing Flights

**Editing:**
- Click the pencil icon on any flight card
- Modify any details
- Click "Update Flight"

**Deleting:**
- Click the trash icon on any flight card
- Flight is removed immediately

### Viewing Statistics

Your dashboard shows:
- **Total Flights**: All journeys you've logged
- **Distance Traveled**: Combined miles/km from all flights
- **Around the World**: How many times you could circle Earth

---

## 🌍 Airport Database

The app includes **60+ major airports** worldwide:

### North America (18 airports)
JFK, LAX, ORD, ATL, DFW, DEN, SFO, SEA, MIA, MCO, LAS, PHX, BOS, IAD, EWR, YYZ, YVR, MEX

### Europe (11 airports)
LHR, CDG, FRA, AMS, MAD, BCN, FCO, MUC, LGW, ZRH, IST, VIE

### Asia (11 airports)
HND, NRT, SIN, ICN, HKG, PVG, PEK, BKK, KUL, DEL, BOM

### Middle East (3 airports)
DXB, DOH, AUH

### Oceania (3 airports)
SYD, MEL, AKL

### South America (5 airports)
GRU, GIG, EZE, BOG, LIM

### Africa (4 airports)
JNB, CAI, CPT, NBO

### Adding More Airports

To add airports, edit `src/App.js`:

```javascript
const AIRPORTS_DATABASE = [
  {
    code: 'ABC',
    name: 'Airport Full Name',
    city: 'City Name',
    country: 'Country',
    lat: 12.3456,  // Latitude
    lon: -78.9012   // Longitude
  },
  // Add more airports here
];
```

---

## 💾 Data Storage

### Current Implementation (localStorage)
- Data stored locally in your browser
- Persists between sessions
- No server required
- Completely private

### Storage Details
- **User Profile**: Email, name, creation date
- **Flight Data**: All flight records with full details
- **Automatic Saving**: Every change saved immediately

### Backing Up Data

**Export Your Data:**
1. Open browser DevTools (Command+Option+I on Mac)
2. Go to Console tab
3. Run:
   ```javascript
   // Export user profile
   copy(localStorage.getItem('user-profile'))
   
   // Export flight data
   copy(localStorage.getItem('flights-data'))
   ```
4. Paste into text files and save

**Restore Data:**
```javascript
// Restore user profile
localStorage.setItem('user-profile', 'YOUR_BACKUP_DATA')

// Restore flights
localStorage.setItem('flights-data', 'YOUR_BACKUP_DATA')
```

Then refresh the page.

---

## 🎨 Design Philosophy

### Visual Design
- **Glassmorphism**: Modern frosted glass effects
- **Luxury Palette**: Deep slate (#1e293b) with blue accents
- **Typography Hierarchy**: 
  - Headers: Playfair Display (elegant serif)
  - Body: DM Sans (clean sans-serif)
- **Spacing**: Generous whitespace for breathing room
- **Animations**: Smooth, spring-based transitions

### UX Principles
- **Progressive Disclosure**: Show information as needed
- **Immediate Feedback**: Instant visual confirmation
- **Clear CTAs**: Prominent action buttons
- **Intuitive Navigation**: Logical flow and organization
- **Error Prevention**: Validation and helpful hints

---

## 🔧 Technical Details

### Built With
- **React** 18.2.0 - UI framework
- **Lucide React** - Icon system
- **localStorage API** - Data persistence
- **Google Fonts** - Typography (Playfair Display, DM Sans)

### Architecture
- **Component-Based**: Modular, reusable components
- **State Management**: React hooks (useState, useEffect)
- **Responsive Design**: Mobile-first approach
- **Performance**: Optimized renders, efficient calculations

### Distance Calculation
Uses the Haversine formula for great-circle distance:
```javascript
const calculateDistance = (lat1, lon1, lat2, lon2) => {
  const R = 3958.8; // Earth's radius in miles
  // ... calculation
  return distance;
};
```

---

## 🚀 Advanced Features

### Future Enhancements (Roadmap)

**Phase 1 - Enhanced Features**
- [ ] Dark mode toggle
- [ ] Export to PDF/CSV
- [ ] Flight statistics charts
- [ ] Airline logos
- [ ] Aircraft type tracking

**Phase 2 - Backend Integration**
- [ ] Firebase Authentication
- [ ] Cloud data sync
- [ ] Multi-device access
- [ ] Social sharing
- [ ] Flight recommendations

**Phase 3 - Advanced Analytics**
- [ ] Interactive world map
- [ ] Route visualization
- [ ] CO2 emissions tracking
- [ ] Loyalty program integration
- [ ] Travel insights and trends

---

## 🐛 Troubleshooting

### Common Issues

**Login doesn't work**
- Make sure you've registered first
- Check email is entered correctly
- Passwords are case-sensitive

**Airport search shows no results**
- Type at least 2 characters
- Try airport code instead of full name
- Check spelling
- Airport may not be in database (add it manually)

**Flights not saving**
- Check browser allows localStorage
- Not in Incognito/Private mode
- Try different browser
- Check browser console for errors

**Port 3000 in use**
```bash
# macOS/Linux
lsof -ti:3000 | xargs kill -9

# Then restart
npm start
```

---

## 📱 Browser Support

- ✅ Chrome 90+
- ✅ Firefox 88+
- ✅ Safari 14+
- ✅ Edge 90+

---

## 🔐 Security & Privacy

- **Local Storage**: No data sent to external servers
- **No Tracking**: Zero analytics or tracking scripts
- **Private**: Only you can see your data
- **Passwords**: Not actually validated (demo implementation)

**Note**: This is a frontend-only demo. For production use, implement proper backend authentication with secure password hashing.

---

## 📄 License

MIT License - Free to use, modify, and distribute

---

## 📧 Gmail import and privacy

"Add from Gmail" runs entirely in the visitor's browser:

1. Google is asked for read-only Gmail access (the token stays in memory and is revoked when the scan ends).
2. Gmail is searched for flight emails; for each match only the **sender and subject** are fetched.
3. An email is opened only if the sender is a known airline / travel agency or the subject reads like a booking document (`looksLikeFlightEmail` in `src/services/gmailImportService.js`). Everything else stays unopened.
4. The parser (`src/services/gmailParsingService.js`) extracts route, date, flight number, airline, aircraft and cabin. Only those fields (`toSavableFlight`) are saved, and only for flights the user adds. No email text, subject, booking reference or payment detail is stored or logged.

### Outlook, Hotmail, Live and Microsoft 365

The "Other email" dialog offers "Search my Outlook mailbox" once a Microsoft client ID is configured. It works like the Gmail import, through Microsoft Graph: sign-in in a pop-up (authorization code + PKCE, no client secret, read-only `Mail.Read`, no refresh token), a search that returns only sender, subject, date and folder, the same `looksLikeFlightEmail` gate (stricter here, because Outlook has no "promotions" label), and the same parser. The token is kept in memory only and discarded after the scan. Code: `src/services/microsoftAuth.js`, `src/services/outlookImportService.js`, `public/ms-auth.html`.

Setup (once): in the [Microsoft Entra admin centre](https://entra.microsoft.com) → App registrations → New registration, choose "Accounts in any organizational directory and personal Microsoft accounts", add **Single-page application** redirect URIs `https://www.youlog.fly/ms-auth.html` and `http://localhost:3000/LogBook/ms-auth.html`, add the delegated Microsoft Graph permission `Mail.Read`, and put the Application (client) ID in `src/config/microsoft.js`.

### Other mail providers ("Other email")

Outlook, Yahoo, iCloud, Proton and work mailboxes cannot be linked from a browser-only site the way Gmail can. For those, "Other email" lets the traveller paste the text of a booking confirmation or drop the saved email (`.eml`). `src/services/emailFileImportService.js` turns it into the same message shape the Gmail import uses and runs the same parser, in memory, with no network request at all. Only the flight fields are kept; the pasted text and files are discarded when the dialog closes.

The site owner therefore never has access to anyone's email. Never commit Google OAuth client-secret files (they are git-ignored); the browser flow does not need one.

## 🗑️ Deleting users (Cloud Function)

A browser can only delete the account of the person signed in, so the admin dashboard's "delete user" calls a small Cloud Function (`functions/index.js`, `deleteUserAccount`). It checks that the caller is an admin, then removes the user's logbook, leaderboard entry, passenger-finder entries, chats and sign-in account. Deploy it once (Blaze plan required):

```bash
cd functions && npm install && cd ..
npx firebase deploy --only functions
```

Until it is deployed, the dashboard removes the data it can reach and says that the sign-in account remains.

## 🧪 Tests

```bash
npm test        # parser, Gmail import and airport-table unit tests (Vitest)
npm run lint    # ESLint: undefined names, unused imports, React hook mistakes
```

`npm run deploy` runs the lint and the tests first and publishes only if both pass.

```bash
npm run deploy
```

Security rules (needs Java 21+; `npm i --no-save firebase-tools@13 @firebase/rules-unit-testing`):

```bash
npx firebase emulators:exec --only firestore --project demo-logbook "node scripts/firestore-rules.test.mjs"
```

Full browser run with a fake mailbox against the emulators: see the header of `scripts/e2e.js`.

### Own domain

The site is published at **https://www.youlog.fly/** (GitHub Pages with a custom domain). `https://smarras79.github.io/LogBook/` forwards to it. A domain of its own also means no other GitHub Pages site of the account shares the browser storage that holds LogBook's saved sign-in.

What makes it work:

1. DNS at the registrar: a `CNAME` record `www` → `smarras79.github.io`, and four `A` records for the bare domain (`185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`).
2. `public/CNAME` holds the domain, so every deploy keeps it; the site is built for the root path (`base: '/'` in `vite.config.mjs`).
3. GitHub → repository → Settings → Pages → Custom domain `www.youlog.fly`, with **Enforce HTTPS** ticked.
4. The domain is listed wherever the site's address is checked: Firebase console → Authentication → Settings → Authorized domains; Google Cloud console → the OAuth client's JavaScript origins, the browser key's website restrictions and the consent screen's authorized domains and links; the Microsoft app's redirect URI (`https://www.youlog.fly/ms-auth.html`); the reCAPTCHA key's domains.
5. `functions/index.js` lists the addresses the emails may link to (`SITE_URLS`); run `npx firebase deploy --only functions` after changing it.

### App Check

App Check makes Firebase refuse requests that do not come from this website running in a real browser, which stops scripts from using the site's public keys to query the database in bulk. It is off until you set it up:

1. Google Cloud console (project `flightlog-82a3c`) → Security → reCAPTCHA → **Create key**: type *Website*, domains `www.youlog.fly`, `youlog.fly` and `localhost`. Copy the key ID.
2. Firebase console → App Check → Apps → your web app → **reCAPTCHA Enterprise** → paste the key ID → Save.
3. Paste the same key ID into `src/config/appCheck.js` (`CONFIGURED_SITE_KEY`) and run `npm run deploy`.
4. Use the site for a day, then check Firebase console → App Check → APIs: once nearly all requests show as verified, press **Enforce** for Cloud Firestore and for Authentication.
5. For the Cloud Functions, create `functions/.env` containing `ENFORCE_APP_CHECK=true` and run `npx firebase deploy --only functions`.

### Confirmation email with a button

New password accounts get a "Confirm my email" message. It is sent by the `sendVerificationEmail` Cloud Function through a mail account you configure once; its button opens the site directly, which confirms the address and shows the logbook. If the function or the mail account is missing, Firebase's own plain confirmation email is sent instead.

Setup with a Gmail account (any SMTP provider works):

1. On the sending Google account: turn on 2-Step Verification, then create an **app password** (Google Account → Security → App passwords).
2. Store the login and the app password as secrets (you are asked to type each value; it is never written to the repository):
   `npx firebase functions:secrets:set SMTP_USER` (the full sending address) and `npx firebase functions:secrets:set SMTP_PASS` (the app password).
3. `npx firebase deploy --only functions`

Not ready to set up a mail account? Set both secrets to `none`: the functions deploy, and the site sends Firebase's plain confirmation email until you replace them.

For another provider, create `functions/.env` with `SMTP_HOST=…`, `SMTP_PORT=…` (465 or 587) and, if the sending address differs from the login, `SMTP_FROM=…`.

Each account can request a confirmation email at most once every 15 seconds and 8 times a day.

After changing `firestore.rules` or `firestore.indexes.json`, publish them with `npx firebase deploy --only firestore`.

Who can do what, enforced by the rules and the Cloud Function (not by the website):

- **Site owner** (the designated address, confirmed by Google): everything in the admin dashboard, including appointing and removing admins.
- **Appointed admins**: list users, block and unblock ordinary users, delete ordinary users. They cannot appoint admins, touch other admins or the owner, or edit anyone's logbook.
- **Blocked accounts**: can read their own logbook only; they cannot write anything, and a blocked admin loses admin powers.

---

## 🙏 Credits

- **Icons**: Lucide React
- **Fonts**: Google Fonts (Playfair Display, DM Sans)
- **Airport Data**: [OpenFlights](https://openflights.org/data.php) airport database (Open Database License) — every airport with an IATA or ICAO code, bundled in `src/data/airportsFull.json`; regenerate with `python3 scripts/build-airports.py`
- **Design Inspiration**: Modern travel apps and airline lounges

---

## 📞 Support

For issues or questions:
1. Check this documentation
2. Review the Troubleshooting section
3. Check browser console for errors
4. Verify Node.js and npm versions

---

**Version 2.0.0** | **Last Updated**: January 16, 2024 | **Built with ❤️ for aviation enthusiasts**

## Logo credits

Airline, hotel and bank logo marks are shown only to identify each programme and remain trademarks of their owners. Filled marks come from [Simple Icons](https://simpleicons.org) (CC0). Line-drawn marks (Alaska Airlines, Cathay Pacific, ALL Accor, IHG, Wyndham, Citi, Capital One, Bilt) come from [Arcticons](https://github.com/Arcticons-Team/Arcticons), licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), unchanged apart from colour. The Best Western mark comes from [theSVG](https://github.com/glincker/thesvg) (MIT). Hyatt and Choice Hotels have no freely licensed mark, so their names are set in type.
