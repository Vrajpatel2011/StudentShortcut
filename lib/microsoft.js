const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const AUTH_BASE = "https://login.microsoftonline.com/common/oauth2/v2.0";
const GRAPH_BASE = "https://graph.microsoft.com/v1.0";
const SCOPES = ["openid", "profile", "offline_access", "User.Read", "Files.Read"].join(" ");
const CONFIG_FILE = path.join(__dirname, "..", "data", "microsoft.json");

function readSavedConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
  } catch {
    return {};
  }
}

function clientId() {
  return process.env.MICROSOFT_CLIENT_ID || readSavedConfig().clientId || "";
}

function clientSecret() {
  return process.env.MICROSOFT_CLIENT_SECRET || readSavedConfig().clientSecret || "";
}

function microsoftConfigured() {
  return Boolean(clientId());
}

function saveMicrosoftConfig({ clientId: nextClientId, clientSecret: nextClientSecret }) {
  const dir = path.dirname(CONFIG_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const current = readSavedConfig();
  const next = {
    clientId: String(nextClientId || current.clientId || "").trim(),
    clientSecret: nextClientSecret == null ? current.clientSecret || "" : String(nextClientSecret).trim(),
  };
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(next, null, 2));
  return next;
}

function redirectUri(req) {
  if (req) {
    const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "http").split(",")[0].trim();
    const host = String(req.headers["x-forwarded-host"] || req.headers.host || "localhost:3000").split(",")[0].trim();
    return `${proto}://${host}/auth/microsoft/callback`;
  }
  return process.env.MICROSOFT_REDIRECT_URI || "http://localhost:3000/auth/microsoft/callback";
}

function createPkce() {
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

function authorizeUrl({ state, challenge, redirect }) {
  const params = new URLSearchParams({
    client_id: clientId(),
    response_type: "code",
    redirect_uri: redirect || redirectUri(),
    response_mode: "query",
    scope: SCOPES,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return `${AUTH_BASE}/authorize?${params.toString()}`;
}

async function exchangeCode({ code, verifier, redirect }) {
  const body = new URLSearchParams({
    client_id: clientId(),
    grant_type: "authorization_code",
    code,
    redirect_uri: redirect || redirectUri(),
    code_verifier: verifier,
  });
  if (clientSecret()) {
    body.set("client_secret", clientSecret());
  }

  const response = await fetch(`${AUTH_BASE}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error_description || data.error || "Microsoft sign-in failed.");
  }
  return data;
}

async function refreshAccessToken(refreshToken) {
  const body = new URLSearchParams({
    client_id: clientId(),
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    scope: SCOPES,
  });
  if (clientSecret()) {
    body.set("client_secret", clientSecret());
  }
  const response = await fetch(`${AUTH_BASE}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error_description || "Microsoft session expired. Connect again.");
  }
  return data;
}

async function graphFetch(accessToken, path, options = {}) {
  const response = await fetch(path.startsWith("http") ? path : `${GRAPH_BASE}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(options.headers || {}),
    },
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Microsoft Graph request failed (${response.status})`);
  }
  return response;
}

async function getMicrosoftProfile(accessToken) {
  const response = await graphFetch(accessToken, "/me");
  return response.json();
}

async function listDriveItems(accessToken, folderId) {
  const path = folderId
    ? `/me/drive/items/${encodeURIComponent(folderId)}/children?$top=200&$select=id,name,size,folder,file,lastModifiedDateTime`
    : `/me/drive/root/children?$top=200&$select=id,name,size,folder,file,lastModifiedDateTime`;
  const response = await graphFetch(accessToken, path);
  const data = await response.json();
  return (data.value || []).map((item) => ({
    id: item.id,
    name: item.name,
    size: item.size || 0,
    folder: Boolean(item.folder),
    mime: item.file?.mimeType || "",
    modified: item.lastModifiedDateTime || "",
  }));
}

async function downloadDriveFile(accessToken, itemId) {
  const metaRes = await graphFetch(
    accessToken,
    `/me/drive/items/${encodeURIComponent(itemId)}?$select=id,name,size,file`
  );
  const meta = await metaRes.json();
  const fileRes = await graphFetch(accessToken, `/me/drive/items/${encodeURIComponent(itemId)}/content`);
  const buffer = Buffer.from(await fileRes.arrayBuffer());
  return {
    originalname: meta.name,
    mimetype: meta.file?.mimeType || "application/octet-stream",
    size: buffer.length,
    buffer,
  };
}

function storeTokens(session, tokenData, profile = {}) {
  session.microsoft = {
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token || session.microsoft?.refreshToken || "",
    expiresAt: Date.now() + Number(tokenData.expires_in || 3600) * 1000 - 60000,
    name: profile.displayName || session.microsoft?.name || "Microsoft account",
    email: profile.mail || profile.userPrincipalName || session.microsoft?.email || "",
    demo: false,
  };
}

async function getValidAccessToken(session) {
  const account = session.microsoft;
  if (!account || account.demo) return null;
  if (account.expiresAt > Date.now()) return account.accessToken;
  if (!account.refreshToken) throw new Error("Microsoft session expired. Connect again.");
  const refreshed = await refreshAccessToken(account.refreshToken);
  storeTokens(session, refreshed);
  return session.microsoft.accessToken;
}

module.exports = {
  microsoftConfigured,
  saveMicrosoftConfig,
  redirectUri,
  createPkce,
  authorizeUrl,
  exchangeCode,
  getMicrosoftProfile,
  listDriveItems,
  downloadDriveFile,
  storeTokens,
  getValidAccessToken,
};
