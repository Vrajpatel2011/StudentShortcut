const fs = require("fs");
const path = require("path");
const session = require("express-session");

const DATA_DIR = path.join(__dirname, "..", "data");
const SESSIONS_FILE = path.join(DATA_DIR, "sessions.json");

function readSessions() {
  try {
    return JSON.parse(fs.readFileSync(SESSIONS_FILE, "utf8"));
  } catch {
    return {};
  }
}

function writeSessions(sessions) {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(SESSIONS_FILE, JSON.stringify(sessions));
}

class FileSessionStore extends session.Store {
  get(sid, callback) {
    const sessions = readSessions();
    const record = sessions[sid];
    if (!record) return callback(null, null);
    if (record.cookie?.expires && new Date(record.cookie.expires) < new Date()) {
      delete sessions[sid];
      writeSessions(sessions);
      return callback(null, null);
    }
    callback(null, record);
  }

  set(sid, sess, callback) {
    const sessions = readSessions();
    sessions[sid] = sess;
    writeSessions(sessions);
    callback(null);
  }

  destroy(sid, callback) {
    const sessions = readSessions();
    delete sessions[sid];
    writeSessions(sessions);
    callback(null);
  }
}

module.exports = { FileSessionStore };
