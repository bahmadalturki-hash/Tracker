# Connect live tracking

Order Tracker is a web page, and a web page is not allowed to read a courier's website (USPS, Aramex, DPD and the rest block it). Live tracking therefore goes through a small relay that you own. The relay asks 17TRACK, which follows almost every courier, and hands the answer back to the app.

Without the relay everything else still works: several couriers per order, the "More details" button that opens the courier's own page with the number filled in, percentages from your dates.

You do this once. Both services have a free plan.

## 1. Get a 17TRACK API key
1. Create an account at https://api.17track.net (free trial, no card).
2. In the dashboard open Settings, then Security, and copy the API key.

## 2. Create the relay on Cloudflare
1. Create a free account at https://dash.cloudflare.com.
2. Go to Workers & Pages, press Create, choose "Start with Hello World", name it `tracker-relay`, press Deploy.
3. Press Edit code, delete what is there, paste everything from `relay/worker.js` in this repository, press Deploy.
4. Open the Worker's Settings, then Variables and Secrets, and add two secrets:
   - `TRACK17_KEY`: the API key from step 1
   - `PASSCODE`: any passcode you choose
5. Copy the Worker's address. It looks like `https://tracker-relay.YOURNAME.workers.dev`.

## 3. Connect the app
1. Open Order Tracker and press the arrows button at the top.
2. Paste the Worker's address and the passcode, press "Save and test". It should say "Connected".

## Using it
- Pull down on the list to refresh every ongoing and new order.
- Open an order: it refreshes by itself. Pull down inside it, or press "Refresh tracking", to refresh again.
- The first refresh of a new number can take a few seconds, because 17TRACK has to start following it.
- Each new tracking number uses one unit of your 17TRACK quota. Refreshing a number again does not.
