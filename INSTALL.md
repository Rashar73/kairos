# Kairos: install it as an app on iPhone, iPad and Windows

Kairos is a web app. Put this folder on a website with an https address, then install it
from the browser. It gets its own icon and window, opens without the browser's bars, starts
even without a connection, and updates itself when you replace the files.

The files: `index.html`, `manifest.webmanifest`, `sw.js` and the `icons` folder. Keep them together.

## 1. Put it online (once)

Choose one. Both are free.

**GitHub Pages**

1. Sign in at github.com and create a new public repository, for example `kairos`.
2. Click "uploading an existing file", drag in everything from this folder (including the
   `icons` folder) and click "Commit changes".
3. Open the repository's Settings, then Pages. Under "Build and deployment" set Source to
   "Deploy from a branch", pick `main` and `/ (root)`, and click Save.
4. About a minute later the app is at `https://YOUR-USER-NAME.github.io/kairos/`.

**Netlify Drop**

1. Go to app.netlify.com/drop and drag this whole folder onto the page.
2. Sign in to claim the site. Unclaimed sites are password-protected and deleted after a
   while. Then copy its `https://….netlify.app` address.

Opening `index.html` straight from your files works for a quick look, but it can't be
installed and can't load live prices that way.

## 2. Install it

**iPhone or iPad**

1. Open the app's address in Safari.
2. Tap the Share button. On iOS 26 it's in the ⋯ menu next to the address bar: tap ⋯,
   then Share. Scroll down and tap "Add to Home Screen".
3. Leave "Open as Web App" on, check the name says Kairos, and tap Add.

Kairos now opens full screen from its Home Screen icon. Installing it also helps iOS keep
your plan and picks history, which Safari can clear from sites you haven't visited in a while.

**Windows 10 or 11**

1. Open the app's address in Microsoft Edge.
2. Select "App available" in the address bar, then Install. Or open ⋯ (Settings and more),
   then Apps, then "Install this site as an app".
3. Kairos gets its own window and a Start menu entry, and you can pin it to the taskbar.
   Right-click its taskbar icon for shortcuts to Picks, Plan and the stock list.

Chrome works too: select the install icon at the right end of the address bar.

## 3. Turn on live prices and daily picks

1. Get a free API key from finnhub.io (Get free API key, then your dashboard).
2. Open the installed app and tap "Snapshot · Dec 16" at the top, or "Turn on daily
   updates" on the Picks page. Paste the key and save.

The key stays in that app on that device and is only ever sent to Finnhub. Add it on each
device. The iPhone and iPad app does not share saved data with Safari.

With the key on, Kairos:

- refreshes prices every minute while it is open
- recalculates the top three picks every trading day and shows how they changed
- checks the Nasdaq IPO calendar once a day and adds companies whose names suggest AI
- moves each year's new listings into the year-so-far chart on the first trading day of the
  next year. Anthropic and Cerebras move in on Monday, Jan 4, 2027.

Finnhub's free plan allows about 60 requests a minute, and Kairos stays under that. If your
key isn't allowed the company figures or the IPO calendar, Kairos says so and keeps working
with prices.

## Updating

Replace the files on your site with a newer copy. The app loads the new version the next
time it opens with a connection.

## App Store and Microsoft Store (optional)

You don't need a store listing to use Kairos. If you want one later, pwabuilder.com can
package the hosted app for the Microsoft Store and make an Xcode project for iOS. The App
Store needs a Mac, Xcode and a paid Apple Developer account, and Apple can reject apps that
are mainly a website.

Kairos is a research tool, not financial advice. You can lose money investing.
