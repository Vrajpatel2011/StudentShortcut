const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "..", "data");
const USERS_FILE = path.join(DATA_DIR, "users.json");

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(USERS_FILE)) {
    fs.writeFileSync(USERS_FILE, JSON.stringify({ users: [] }, null, 2));
  }
}

function readUsers() {
  ensureStore();
  return JSON.parse(fs.readFileSync(USERS_FILE, "utf8"));
}

function writeUsers(data) {
  ensureStore();
  fs.writeFileSync(USERS_FILE, JSON.stringify(data, null, 2));
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash };
}

function verifyPassword(password, salt, hash) {
  const check = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(hash, "hex");
  return stored.length === check.length && crypto.timingSafeEqual(stored, check);
}

function findUser(username) {
  const needle = String(username || "").trim().toLowerCase();
  return readUsers().users.find((user) => user.username === needle) || null;
}

function createUser({ username, password, key, secret, demo = false, displayName = "" }) {
  const clean = String(username || "").trim().toLowerCase();
  if (!clean || !password) {
    throw new Error("Choose a username and password.");
  }
  if (findUser(clean)) {
    throw new Error("That username is already taken.");
  }
  const { salt, hash } = hashPassword(password);
  const data = readUsers();
  const user = {
    username: clean,
    salt,
    hash,
    key: key || "",
    secret: secret || "",
    demo: Boolean(demo),
    displayName,
    createdAt: Date.now(),
  };
  data.users.push(user);
  writeUsers(data);
  return user;
}

function authenticate(username, password) {
  const user = findUser(username);
  if (!user || !verifyPassword(password, user.salt, user.hash)) {
    return null;
  }
  return user;
}

function updateUser(username, patch) {
  const clean = String(username || "").trim().toLowerCase();
  const data = readUsers();
  const index = data.users.findIndex((user) => user.username === clean);
  if (index === -1) return null;
  data.users[index] = { ...data.users[index], ...patch };
  writeUsers(data);
  return data.users[index];
}

function saveUserConnections(username, connections) {
  if (!username) return null;
  return updateUser(username, {
    microsoft: connections.microsoft || null,
    ai: connections.ai || null,
  });
}

function seedDemoAccount() {
  if (!findUser("demo")) {
    createUser({
      username: "demo",
      password: "demo",
      demo: true,
      displayName: "Vraj Patel",
    });
  }
}

module.exports = {
  findUser,
  createUser,
  authenticate,
  seedDemoAccount,
  updateUser,
  saveUserConnections,
};
