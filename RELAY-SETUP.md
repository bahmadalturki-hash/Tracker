# Connect live tracking

Order Tracker is a web page, and a web page is not allowed to read a courier's website. Live tracking therefore goes through a relay that you own. Without it everything else still works: several couriers per order, the "More details" button that opens the courier's own page with the number filled in, percentages from your dates.

There are two relays in this repository. Use one.

## A. Your own computer: hidden browser + Kimi (folder `server/`)

A browser on your computer opens the courier's tracking page out of sight, and Kimi reads the page and returns the status and the full history. No courier accounts. The computer has to be on when you refresh.

You need: Node.js 20 or newer, Chrome or Edge, Tailscale, a Kimi API key.

1. Get the code and install it:
   ```
   git clone https://github.com/bahmadalturki-hash/Tracker
   cd Tracker/server
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in `PASSCODE` (any passcode you choose) and `KIMI_API_KEY`. If your Kimi account uses a different address or model, change `KIMI_BASE_URL` and `KIMI_MODEL` too.
3. Test one real number before anything else:
   ```
   npm run try -- USPS 9534614157916335455358
   ```
   It prints what it read. If it says the site blocked the browser, set `HEADLESS=0` (the default) and `BROWSER=msedge` or `chrome`, and try again.
4. Start the relay and leave the window open:
   ```
   npm start
   ```
5. Give it a secure address with Tailscale (the app is on https, so the relay has to be too):
   ```
   tailscale serve --bg 8787
   ```
   Tailscale prints an address like `https://your-pc.your-tailnet.ts.net`. Your phone needs Tailscale switched on to reach it. To reach it without Tailscale on the phone, use `tailscale funnel --bg 8787` instead; the relay is then open to the internet and protected only by the passcode, so choose a long one.
6. In Order Tracker press the arrows button at the top, paste that address and your passcode, press "Save and test".

Good to know:
- Each refresh costs a small amount of Kimi credit. The relay remembers an answer for 5 minutes.
- A courier's site sometimes shows a robot check instead of tracking. The app then says the site blocked the hidden browser; "More details" still opens the courier's page.
- To add a courier, add its tracking page to `server/carriers.mjs`.

## B. Cloudflare + 17TRACK (folder `relay/`)

Works with the computer off. Needs a 17TRACK API account and a free Cloudflare account.

1. Create an API account at https://api.17track.net and copy the key from Settings > Security.
2. At https://dash.cloudflare.com go to Workers & Pages, create a Worker named `tracker-relay`, press Edit code, paste everything from `relay/worker.js`, press Deploy.
3. In the Worker's Settings > Variables and Secrets add two secrets: `TRACK17_KEY` (the key) and `PASSCODE` (any passcode you choose).
4. In Order Tracker press the arrows button, paste the Worker's address and the passcode, press "Save and test".

## Using it
- Pull down on the list to refresh every ongoing and new order.
- Open an order: it refreshes by itself. Pull down inside it, or press "Refresh tracking", to refresh again.
