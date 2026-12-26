import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import QRCode from 'qrcode';

const HOST = process.env.WA_BRIDGE_HOST || '127.0.0.1';
const PORT = Number(process.env.WA_BRIDGE_PORT || 3005);
const SECRET = process.env.WA_BRIDGE_SECRET || '';
const ALLOW_INSECURE_LOCAL =
  process.env.WA_BRIDGE_ALLOW_INSECURE_LOCAL === '1' &&
  (HOST === '127.0.0.1' || HOST === 'localhost');
const AUTH_DIR = process.env.WA_AUTH_DIR || path.resolve('./auth_state');
const QR_PNG_PATH = process.env.WA_QR_PNG_PATH || path.join(AUTH_DIR, 'latest-qr.png');

if (!SECRET && !ALLOW_INSECURE_LOCAL) {
  console.error(
    '[WA-BRIDGE] Refusing to start without WA_BRIDGE_SECRET (set WA_BRIDGE_ALLOW_INSECURE_LOCAL=1 only for local loopback dev).'
  );
  process.exit(1);
}

const logger = pino({ level: 'warn' });

let sock = null;
let state = 'starting';
let latestQr = null;
let connectedPhone = null;
let reconnectTimer = null;

async function startSocket() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  await fs.mkdir(AUTH_DIR, { recursive: true });
  const { state: authState, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  let version;
  try {
    ({ version } = await fetchLatestBaileysVersion());
  } catch {
    version = undefined;
  }

  state = 'connecting';
  sock = makeWASocket({
    ...(version ? { version } : {}),
    auth: authState,
    logger,
    printQRInTerminal: false,
    browser: ['Mobiely OTP', 'Chrome', '1.0.0'],
    syncFullHistory: false,
    markOnlineOnConnect: false,
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) {
      latestQr = qr;
      state = 'qr';
      connectedPhone = null;
      try {
        await QRCode.toFile(QR_PNG_PATH, qr, { width: 420, margin: 2 });
        await fs.chmod(QR_PNG_PATH, 0o600).catch(() => {});
        const ascii = await QRCode.toString(qr, { type: 'terminal', small: true });
        console.log('\n[WA-BRIDGE] Scan this QR code in WhatsApp -> Linked Devices:\n' + ascii);
      } catch (err) {
        console.error('[WA-BRIDGE] Failed to render QR:', err?.message || err);
      }
    }

    if (connection === 'open') {
      state = 'open';
      latestQr = null;
      connectedPhone = sock?.user?.id?.split(':')[0] || null;
      await fs.rm(QR_PNG_PATH, { force: true }).catch(() => {});
      console.log(`[WA-BRIDGE] Connected to WhatsApp (${connectedPhone || 'linked'}).`);
    }

    if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const loggedOut = statusCode === DisconnectReason.loggedOut;
      state = 'closed';
      connectedPhone = null;
      console.warn(`[WA-BRIDGE] Disconnected (status=${statusCode ?? 'unknown'}, loggedOut=${loggedOut}).`);
      if (loggedOut) {
        await fs.rm(AUTH_DIR, { recursive: true, force: true }).catch(() => {});
      }
      reconnectTimer = setTimeout(() => {
        startSocket().catch((err) => console.error('[WA-BRIDGE] Reconnect error:', err?.message || err));
      }, 3000);
    }
  });
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > 65536) {
        reject(new Error('Body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function isAuthorized(req) {
  if (!SECRET) return ALLOW_INSECURE_LOCAL;
  const provided = String(req.headers['x-bridge-secret'] || '');
  if (!provided) return false;
  const expectedHash = crypto.createHash('sha256').update(SECRET).digest();
  const providedHash = crypto.createHash('sha256').update(provided).digest();
  return crypto.timingSafeEqual(expectedHash, providedHash);
}

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (req.method === 'GET' && urlPath === '/health') {
    return sendJson(res, 200, {
      ok: true,
      state,
      connected: state === 'open',
    });
  }

  if (!isAuthorized(req)) {
    return sendJson(res, 401, { ok: false, error: 'Unauthorized' });
  }

  if (req.method === 'GET' && urlPath === '/qr') {
    return sendJson(res, 200, {
      ok: true,
      state,
      connected: state === 'open',
      qr: latestQr,
    });
  }

  if (req.method === 'POST' && urlPath === '/send-otp') {
    if (state !== 'open' || !sock) {
      return sendJson(res, 503, { ok: false, error: 'WhatsApp session is not connected' });
    }
    try {
      const { phone, message } = await readJsonBody(req);
      const digits = String(phone || '').replace(/\D/g, '');
      if (digits.length < 7 || digits.length > 15 || !message) {
        return sendJson(res, 400, { ok: false, error: 'Invalid phone or message' });
      }
      let jid = `${digits}@s.whatsapp.net`;
      try {
        const lookup = await sock.onWhatsApp(digits);
        if (Array.isArray(lookup) && lookup[0]?.exists && lookup[0]?.jid) {
          jid = lookup[0].jid;
        }
      } catch {
        // Fallback to standard JID format if lookup fails
      }
      const sent = await sock.sendMessage(jid, { text: String(message) });
      console.log(`[WA-BRIDGE] Delivered OTP message to +${digits.slice(0, 4)}***${digits.slice(-2)}`);
      return sendJson(res, 200, { ok: true, messageId: sent?.key?.id || 'sent' });
    } catch (err) {
      console.error('[WA-BRIDGE] Send error:', err?.message || err);
      return sendJson(res, 502, { ok: false, error: 'Delivery failed' });
    }
  }

  return sendJson(res, 404, { ok: false, error: 'Not found' });
});

server.listen(PORT, HOST, () => {
  console.log(`[WA-BRIDGE] Listening on http://${HOST}:${PORT}`);
  startSocket().catch((err) => console.error('[WA-BRIDGE] Startup error:', err?.message || err));
});
