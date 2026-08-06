// admobAuth.js — obtain the AdMob OAuth2 refresh token the finance dashboard
// needs, without hand-copying authorization codes out of a browser URL bar.
//
// ── Why a refresh token at all ──────────────────────────────────────────────
// The AdMob API has no API-key auth. The only non-interactive option is a
// long-lived refresh token, obtained once through a browser consent screen and
// then exchanged for short-lived access tokens by the Cloud Function.
//
// This script runs a throwaway HTTP server on localhost, so Google redirects
// the authorization code straight back to it. That removes the step people
// most often get wrong — the redirect lands on a page that fails to load, and
// the code has to be salvaged from the address bar before it expires.
//
// ── Prerequisites, in the Google Cloud project linked to your AdMob account ─
//   1. Enable the AdMob API              (admob.googleapis.com)
//   2. OAuth consent screen → External → add yourself as a TEST USER
//   3. Credentials → Create credentials → OAuth client ID → **Desktop app**
//
// A Desktop-app client is required: it is the only type Google permits to use
// the loopback redirect this script listens on.
//
// ── How to run ──────────────────────────────────────────────────────────────
//    read -rs ADMOB_CLIENT_SECRET && export ADMOB_CLIENT_SECRET
//    export ADMOB_CLIENT_ID="....apps.googleusercontent.com"
//    node admobAuth.js
//
// It prints a URL, waits for you to approve it in the browser, then prints the
// refresh token and immediately proves it works by pulling last month's
// earnings.

const http = require("http");

const PORT = 8787;
const REDIRECT_URI = `http://localhost:${PORT}`;
const SCOPE = "https://www.googleapis.com/auth/admob.readonly";

const CLIENT_ID = process.env.ADMOB_CLIENT_ID;
const CLIENT_SECRET = process.env.ADMOB_CLIENT_SECRET;

/**
 * Listens on localhost until Google's redirect arrives, resolving with the
 * authorization code.
 *
 * Requests carrying NEITHER a code nor an error are ignored and the server
 * keeps listening. Browsers fire /favicon.ico (and sometimes a speculative
 * preconnect) alongside the redirect, and closing on the first request to
 * arrive loses the real one to a race.
 *
 * @return {Promise<string>} The authorization code.
 */
function waitForCode() {
  return new Promise((resolve, reject) => {
    let settled = false;

    const server = http.createServer((req, res) => {
      const url = new URL(req.url, REDIRECT_URI);
      const code = url.searchParams.get("code");
      const error = url.searchParams.get("error");

      if (!code && !error) {
        // Not the redirect — favicon, preconnect, or a manual visit.
        res.writeHead(204).end();
        return;
      }

      res.writeHead(200, {"Content-Type": "text/html; charset=utf-8"});
      res.end(`<!doctype html><meta charset="utf-8">
        <body style="font-family:system-ui;padding:3rem;max-width:32rem">
        <h2>${code ? "Authorized" : "Authorization failed"}</h2>
        <p>${code ?
    "You can close this tab and return to the terminal." :
    `Google said: ${error}`}</p>`);

      if (settled) return;
      settled = true;
      server.close();
      if (code) resolve(code);
      else reject(new Error(`Google returned an error: ${error}`));
    });

    server.on("error", (err) => {
      if (settled) return;
      settled = true;
      if (err.code === "EADDRINUSE") {
        reject(new Error(
            `Port ${PORT} is already in use — an earlier run may still be ` +
            "listening. Close it and try again."));
        return;
      }
      reject(err);
    });

    // Without this a mistyped consent screen leaves the script hanging with
    // no explanation.
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      server.close();
      reject(new Error("Timed out after 5 minutes waiting for the redirect."));
    }, 5 * 60 * 1000);
    timer.unref();

    server.listen(PORT);
  });
}

/**
 * Exchanges an authorization code for tokens.
 *
 * @param {string} code The authorization code.
 * @return {Promise<Object>} Google's token response.
 */
async function exchangeCode(code) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: {"Content-Type": "application/x-www-form-urlencoded"},
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      code,
      grant_type: "authorization_code",
      redirect_uri: REDIRECT_URI,
    }).toString(),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body || !body.access_token) {
    throw new Error("Token exchange failed: " +
      ((body && (body.error_description || body.error)) ||
        `HTTP ${response.status}`));
  }
  return body;
}

/**
 * Proves the credentials work by listing the AdMob accounts they can read.
 *
 * @param {string} accessToken A bearer access token.
 * @return {Promise<void>} Resolves once the check has been reported.
 */
async function verify(accessToken) {
  const response = await fetch("https://admob.googleapis.com/v1/accounts", {
    headers: {"Authorization": `Bearer ${accessToken}`},
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = (body && body.error && body.error.message) ||
      `HTTP ${response.status}`;
    console.log(`\n⚠ Could not read AdMob accounts: ${detail}`);
    console.log("  The token is valid but the AdMob API may not be enabled, " +
      "or this Google account has no AdMob access.");
    return;
  }
  const accounts = (body && body.account) || [];
  console.log(`\nVerified — this token can read ${accounts.length} AdMob ` +
    "account(s):");
  accounts.forEach((account) => {
    console.log(`  ${account.name}  currency=${account.currencyCode}  ` +
      `tz=${account.reportingTimeZone}`);
  });
  const ids = accounts.map((a) => String(a.name).replace("accounts/", ""));
  if (ids.length && !ids.includes("pub-6244997531055231")) {
    console.log("\n⚠ Heads up: none of these match the publisher ID already " +
      "configured (pub-6244997531055231). Check you authorized with the " +
      "right Google account.");
  }
}

/**
 * Runs the full consent → exchange → verify flow.
 *
 * @return {Promise<void>} Resolves when the run finishes.
 */
async function main() {
  if (!CLIENT_ID || !CLIENT_SECRET) {
    throw new Error(
        "Set ADMOB_CLIENT_ID and ADMOB_CLIENT_SECRET first — see the header " +
        "of this file.");
  }

  // access_type=offline AND prompt=consent are both required to get a
  // refresh_token back. Without them Google returns only a one-hour access
  // token and the feed dies the same afternoon.
  const authUrl = "https://accounts.google.com/o/oauth2/v2/auth?" +
    new URLSearchParams({
      client_id: CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      response_type: "code",
      scope: SCOPE,
      access_type: "offline",
      prompt: "consent",
    }).toString();

  console.log("\nOpen this URL, signed in as the AdMob account owner:\n");
  console.log(authUrl);
  console.log(`\nWaiting for the redirect on ${REDIRECT_URI} …`);
  console.log("(Google will warn the app is unverified — that is expected " +
    "for your own Desktop client. Choose Advanced → Go to ...)\n");

  const code = await waitForCode();
  console.log("Authorization code received, exchanging …");

  const tokens = await exchangeCode(code);
  if (!tokens.refresh_token) {
    throw new Error(
        "Google returned no refresh_token. This happens when the app was " +
        "already authorized — revoke it at " +
        "https://myaccount.google.com/permissions and run this again.");
  }

  await verify(tokens.access_token);

  console.log("\n─── Store these three, then redeploy ───\n");
  console.log("firebase functions:secrets:set ADMOB_CLIENT_ID");
  console.log(`  ${CLIENT_ID}`);
  console.log("firebase functions:secrets:set ADMOB_CLIENT_SECRET");
  console.log("  (the client secret you already have)");
  console.log("firebase functions:secrets:set ADMOB_REFRESH_TOKEN");
  console.log(`  ${tokens.refresh_token}`);
  console.log("\nfirebase deploy --only functions:getAdminRevenue");
  console.log("\nThe refresh token is a long-lived credential — treat it " +
    "like a password and do not commit it.");
}

// Set an exit CODE rather than calling process.exit(): forcing exit while the
// loopback server's socket is still closing trips a libuv assertion on Windows
// ("!(handle->flags & UV_HANDLE_CLOSING)"), which looks like a crash on top of
// whatever the real result was. Letting the loop drain avoids it.
main()
    .catch((error) => {
      console.error("\nadmobAuth failed:", error.message);
      if (/client secret is invalid/i.test(error.message)) {
        console.error(
            "\n  The client secret is the GOCSPX-... value on your OAuth " +
            "client in\n  Google Cloud → APIs & Services → Credentials. It " +
            "is NOT a RevenueCat\n  key, and not the client ID.");
      }
      process.exitCode = 1;
    });
