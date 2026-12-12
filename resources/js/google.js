import { getSettings } from './config.js';
import { request } from './http.js';
import { t } from './i18n.js';
import { waitForPage } from './native.js';
import { isWindows, psString } from './platform.js';
import { openApp, runCommand } from './system.js';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPES = [
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/yt-analytics.readonly',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
];
const SIGN_IN_TIMEOUT_S = 180;

let access = null;

export const isConnected = ({ google }) => Boolean(google.refreshToken);

export async function signIn({ clientId, clientSecret }) {
  const port = 49152 + Math.floor(Math.random() * 16000);
  const redirect = `http://127.0.0.1:${port}`;
  const verifier = randomText();
  const state = randomText();
  const address = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirect,
    response_type: 'code',
    scope: SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    code_challenge: await sha256(verifier),
    code_challenge_method: 'S256',
    state,
  })}`;

  const answer = new URLSearchParams(await waitForRedirect(port, address));
  if (!answer.has('code') || answer.get('state') !== state) throw new Error(t('googleCancelled'));

  const tokens = await fetchToken({
    client_id: clientId,
    client_secret: clientSecret,
    code: answer.get('code'),
    code_verifier: verifier,
    grant_type: 'authorization_code',
    redirect_uri: redirect,
  });
  return { refreshToken: tokens.refresh_token, mail: (tokens.scope ?? '').includes('gmail.send') };
}

async function waitForRedirect(port, address) {
  const page = `<meta charset="utf-8"><body style="font:600 20px sans-serif;background:#1c1c1e;color:#f5f5f7;display:grid;place-items:center;height:90vh">${t('googleDone')}`;
  if (!isWindows) {
    const query = waitForPage(port, page, SIGN_IN_TIMEOUT_S);
    await openApp(address);
    return query;
  }
  const { output } = await runCommand(
    `
$listener = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback, ${port})
$listener.Start()
Start-Process ${psString(address)}
$until = (Get-Date).AddSeconds(${SIGN_IN_TIMEOUT_S})
while ((Get-Date) -lt $until) {
  if (-not $listener.Pending()) { Start-Sleep -Milliseconds 150; continue }
  $client = $listener.AcceptTcpClient()
  try {
    $stream = $client.GetStream(); $stream.ReadTimeout = 2000
    $line = (New-Object IO.StreamReader($stream)).ReadLine()
    if ($line -match '^GET /\\?(\\S*(code|error)=\\S*) ') {
      $query = $matches[1]
      $body = [Text.Encoding]::UTF8.GetBytes(${psString(page)})
      $head = [Text.Encoding]::ASCII.GetBytes("HTTP/1.1 200 OK\`r\`nContent-Type: text/html\`r\`nContent-Length: $($body.Length)\`r\`nConnection: close\`r\`n\`r\`n")
      $stream.Write($head, 0, $head.Length); $stream.Write($body, 0, $body.Length); $stream.Flush()
      $query; break
    }
  } catch {} finally { $client.Close() }
}
$listener.Stop()`,
    { timeoutMs: (SIGN_IN_TIMEOUT_S + 10) * 1000 },
  );
  return output.match(/\S*(?:code|error)=\S*/)?.[0] ?? '';
}

async function fetchToken(fields) {
  const res = await request(TOKEN_URL, { method: 'POST', body: new URLSearchParams(fields) });
  return res.json();
}

async function accessToken() {
  const { clientId, clientSecret, refreshToken } = getSettings().google;
  if (access?.refreshToken === refreshToken && Date.now() < access.expiresAt) return access.token;
  try {
    const fresh = await fetchToken({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    });
    access = { token: fresh.access_token, refreshToken, expiresAt: Date.now() + (fresh.expires_in - 60) * 1000 };
    return access.token;
  } catch (err) {
    if (err.status === 400 || err.status === 401) throw new Error(t('googleExpired'));
    throw err;
  }
}

export async function google(url, { method = 'GET', params = {}, body } = {}) {
  const address = new URL(url);
  for (const [name, value] of Object.entries(params)) if (value !== undefined) address.searchParams.set(name, value);
  const res = await request(address, {
    method,
    headers: { Authorization: `Bearer ${await accessToken()}`, ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  return res.status === 204 ? null : res.json();
}

const base64Url = (bytes) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomText = () => base64Url(crypto.getRandomValues(new Uint8Array(32)));
const sha256 = async (text) =>
  base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));
