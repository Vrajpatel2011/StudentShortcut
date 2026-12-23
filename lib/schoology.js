const crypto = require("crypto");

const API_BASE = "https://api.schoology.com/v1";

function percentEncode(value) {
  return encodeURIComponent(String(value)).replace(/[!'()*]/g, (char) =>
    `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function asArray(value) {
  if (value == null || value === "") return [];
  return Array.isArray(value) ? value : [value];
}

function oauthHeader(method, urlString, consumerKey, consumerSecret) {
  const url = new URL(urlString);
  const oauth = {
    oauth_consumer_key: consumerKey,
    oauth_nonce: crypto.randomBytes(16).toString("hex"),
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
    oauth_token: "",
    oauth_version: "1.0",
  };

  const signatureParams = { ...oauth };
  for (const [key, value] of url.searchParams.entries()) {
    signatureParams[key] = value;
  }

  const paramString = Object.keys(signatureParams)
    .sort()
    .map((key) => `${percentEncode(key)}=${percentEncode(signatureParams[key])}`)
    .join("&");

  const baseUrl = `${url.origin}${url.pathname}`;
  const baseString = [
    method.toUpperCase(),
    percentEncode(baseUrl),
    percentEncode(paramString),
  ].join("&");

  const signingKey = `${percentEncode(consumerSecret)}&`;
  oauth.oauth_signature = crypto
    .createHmac("sha1", signingKey)
    .update(baseString)
    .digest("base64");

  const headerParams = {
    realm: "Schoology API",
    ...oauth,
  };

  const ordered = [
    "realm",
    "oauth_consumer_key",
    "oauth_token",
    "oauth_nonce",
    "oauth_timestamp",
    "oauth_signature_method",
    "oauth_version",
    "oauth_signature",
  ];

  return (
    "OAuth " +
    ordered
      .map((key) => `${percentEncode(key)}="${percentEncode(headerParams[key])}"`)
      .join(", ")
  );
}

async function schoologyRequest(credentials, method, path, { query, body, headers, rawBody } = {}) {
  const url = new URL(path.startsWith("http") ? path : `${API_BASE}/${path.replace(/^\//, "")}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, String(value));
      }
    }
  }

  const requestHeaders = {
    Accept: "application/json",
    Host: url.host,
    Authorization: oauthHeader(method, url.toString(), credentials.key, credentials.secret),
    ...headers,
  };

  let payload;
  if (rawBody !== undefined) {
    payload = rawBody;
  } else if (body !== undefined) {
    requestHeaders["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  const response = await fetch(url, {
    method,
    headers: requestHeaders,
    body: payload,
    redirect: "manual",
  });

  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get("location");
    if (location) {
      return schoologyRequest(credentials, method, location, { body, headers, rawBody });
    }
  }

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }
  }

  if (!response.ok) {
    const message =
      data?.error ||
      data?.message ||
      data?.raw ||
      `Schoology request failed (${response.status})`;
    const error = new Error(typeof message === "string" ? message : JSON.stringify(message));
    error.status = response.status;
    error.details = data;
    throw error;
  }

  return data;
}

async function schoologyGetAll(credentials, path, collectionKey, query = {}) {
  const items = [];
  let start = 0;
  const limit = Number(query.limit) || 200;

  while (true) {
    const page = await schoologyRequest(credentials, "GET", path, {
      query: { ...query, start, limit },
    });
    const chunk = asArray(page?.[collectionKey]);
    items.push(...chunk);
    if (chunk.length < limit || !page?.links?.next) break;
    start += limit;
    if (start > 2000) break;
  }

  return items;
}

async function getCurrentUser(credentials) {
  try {
    const info = await schoologyRequest(credentials, "GET", "app-user-info");
    const uid = info?.api_uid || info?.uid;
    if (uid) {
      const user = await schoologyRequest(credentials, "GET", `users/${uid}`);
      return { ...user, uid: user.uid || user.id || uid };
    }
  } catch {
    // Fall through to users/me for accounts that do not expose app-user-info.
  }

  const me = await schoologyRequest(credentials, "GET", "users/me");
  return { ...me, uid: me.uid || me.id };
}

async function uploadFile(credentials, file) {
  const md5 = crypto.createHash("md5").update(file.buffer).digest("hex");
  const prepared = await schoologyRequest(credentials, "POST", "upload", {
    body: {
      filename: file.originalname,
      filesize: file.size,
      md5_checksum: md5,
    },
  });

  const uploadUrl = prepared.upload_location || `${API_BASE}/upload/${prepared.id}`;
  await schoologyRequest(credentials, "PUT", uploadUrl, {
    rawBody: file.buffer,
    headers: {
      "Content-Type": file.mimetype || "application/octet-stream",
    },
  });

  return prepared.id;
}

module.exports = {
  API_BASE,
  asArray,
  schoologyRequest,
  schoologyGetAll,
  getCurrentUser,
  uploadFile,
};
