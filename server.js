const crypto = require("crypto");
const path = require("path");
const express = require("express");
const session = require("express-session");
const multer = require("multer");
const {
  asArray,
  schoologyRequest,
  schoologyGetAll,
  getCurrentUser,
  uploadFile,
} = require("./lib/schoology");
const { createDemoStore } = require("./lib/demo");
const { buildDayPlan, buildTimeline, answerLocally, answerWithModel } = require("./lib/planner");
const { summarizeCourseGrades, overallFromCourses } = require("./lib/grades");
const { authenticate, createUser, seedDemoAccount, findUser, saveUserConnections } = require("./lib/accounts");
const {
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
} = require("./lib/microsoft");
const { FileSessionStore } = require("./lib/session-store");
const fs = require("fs");

function loadEnvFile() {
  const file = path.join(__dirname, ".env");
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^([^#=]+)=(.*)$/);
    if (!match) continue;
    const key = match[1].trim();
    if (!process.env[key]) process.env[key] = match[2].trim();
  }
}

loadEnvFile();
seedDemoAccount();

const app = express();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

app.set("trust proxy", 1);
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(
  session({
    name: "studentshortcut.sid",
    secret: process.env.SESSION_SECRET || "student-shortcut-session",
    store: new FileSessionStore(),
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      maxAge: 1000 * 60 * 60 * 24 * 14,
    },
  })
);
app.use(
  express.static(path.join(__dirname, "public"), {
    setHeaders(res, filePath) {
      if (filePath.endsWith(".webmanifest")) {
        res.setHeader("Content-Type", "application/manifest+json");
      }
      if (filePath.endsWith(`${path.sep}sw.js`)) {
        res.setHeader("Service-Worker-Allowed", "/");
        res.setHeader("Cache-Control", "no-cache");
      }
    },
  })
);

function requireAuth(req, res, next) {
  if (!req.session.mode) {
    return res.status(401).json({ error: "Sign in to continue." });
  }
  next();
}

function credentialsFrom(req) {
  return req.session.credentials;
}

function publicUser(user) {
  return {
    uid: String(user.uid || user.id || ""),
    name: user.name_display || `${user.name_first || ""} ${user.name_last || ""}`.trim() || "Student",
    firstName: user.name_first || "",
    email: user.primary_email || "",
    picture: user.picture_url || "",
  };
}

function courseName(course) {
  const title = course.course_title || course.title || "Course";
  const section = course.section_title ? ` · ${course.section_title}` : "";
  return `${title}${section}`;
}

function parseDue(value) {
  if (!value) return null;
  const date = new Date(String(value).replace(" ", "T"));
  return Number.isNaN(date.getTime()) ? null : date;
}

async function loadLiveGrades(credentials, uid, courses, assignments) {
  const assignmentMap = new Map(assignments.map((item) => [String(item.id), item]));
  const summaries = [];

  for (const course of courses) {
    let rows = [];
    try {
      const data = await schoologyRequest(credentials, "GET", `users/${uid}/grades`, {
        query: { section_id: course.id },
      });
      const sections = asArray(data?.section);
      const grades = sections.length
        ? sections.flatMap((section) => asArray(section.period).flatMap((period) => asArray(period.assignment)))
        : asArray(data?.grade || data?.assignment);
      rows = grades
        .map((grade) => {
          const assignment = assignmentMap.get(String(grade.assignment_id));
          const max = Number(assignment?.max_points) || 100;
          const raw = Number(grade.grade);
          if (!Number.isFinite(raw)) return null;
          return {
            assignment_id: String(grade.assignment_id),
            title: assignment?.title || "Assignment",
            percent: Math.max(0, Math.min(100, (raw / max) * 100)),
          };
        })
        .filter(Boolean);
    } catch {
      rows = [];
    }
    summaries.push(summarizeCourseGrades(course, rows));
  }

  return summaries;
}

function demoGrades(store) {
  return store.courses.map((course) => summarizeCourseGrades(course, []));
}

function buildUrgent({ assignments, inbox, courses }) {
  const now = new Date();
  const items = [];

  for (const assignment of assignments.filter((item) => Number(item.completed) !== 1)) {
    const due = parseDue(assignment.due);
    if (due && due < now) {
      items.push({
        id: `overdue-${assignment.id}`,
        type: "overdue",
        title: `${assignment.title} is overdue`,
        detail: `${assignment.course_title} · was due ${due.toLocaleString()}`,
        action: "Open assignment",
        view: "assignment",
        section_id: assignment.section_id,
        assignment_id: assignment.id,
      });
    }
  }

  for (const course of courses.filter((item) => item.declining)) {
    items.push({
      id: `grade-${course.id}`,
      type: "grade",
      title: `${course.course_title} is slipping`,
      detail: `Now ${course.letter} ${course.percent}%, previously ${course.previous_percent}%`,
      action: "Review in Grade Lab",
      view: "grades",
    });
  }

  for (const message of inbox.filter((item) => item.message_status === "unread")) {
    items.push({
      id: `mail-${message.id}`,
      type: "message",
      title: `Unanswered: ${message.subject}`,
      detail: message.author_name ? `From ${message.author_name}` : "Unread Schoology message",
      action: "Reply now",
      view: "messages",
      message_id: message.id,
    });
  }

  return items;
}

async function loadLiveSnapshot(req) {
  const credentials = credentialsFrom(req);
  const user = req.session.user || (await getCurrentUser(credentials));
  req.session.user = user;
  const uid = String(user.uid || user.id);

  const sections = await schoologyGetAll(credentials, `users/${uid}/sections`, "section");
  const courses = sections.map((section) => ({
    id: String(section.id),
    course_title: section.course_title || section.section_title || "Course",
    section_title: section.section_title || "",
    course_code: section.course_code || "",
  }));

  const assignmentGroups = await Promise.all(
    courses.map(async (course) => {
      try {
        const items = await schoologyGetAll(
          credentials,
          `sections/${course.id}/assignments`,
          "assignment",
          { limit: 200 }
        );
        return items.map((item) => ({
          ...item,
          id: String(item.id),
          section_id: course.id,
          course_title: courseName(course),
          grade_item_id: String(item.grade_item_id || item.id),
          completed: Number(item.completed) || 0,
        }));
      } catch {
        return [];
      }
    })
  );

  const assignments = assignmentGroups.flat();
  const gradeCourses = await loadLiveGrades(credentials, uid, courses, assignments);

  const now = new Date();
  const start = new Date(now);
  start.setDate(start.getDate() - 7);
  const end = new Date(now);
  end.setDate(end.getDate() + 30);

  const events = (
    await schoologyGetAll(credentials, `users/${uid}/events`, "event", {
      start_date: start.toISOString().slice(0, 10),
      end_date: end.toISOString().slice(0, 10),
      limit: 200,
    })
  ).map((event) => ({ ...event, id: String(event.id) }));

  const inbox = (await schoologyGetAll(credentials, "messages/inbox", "message")).map((message) => ({
    ...message,
    id: String(message.id),
  }));
  const sent = (await schoologyGetAll(credentials, "messages/sent", "message")).map((message) => ({
    ...message,
    id: String(message.id),
  }));

  return {
    user: publicUser(user),
    courses: gradeCourses,
    assignments,
    events,
    inbox,
    sent,
    unreadCount: inbox.filter((item) => item.message_status === "unread").length,
  };
}

function demoSnapshot(req) {
  const store = req.session.demo;
  const courses = demoGrades(store);
  return {
    user: publicUser(store.user),
    courses,
    assignments: store.assignments,
    events: store.events,
    inbox: store.inbox,
    sent: store.sent,
    unreadCount: store.inbox.filter((item) => item.message_status === "unread").length,
  };
}

async function getSnapshot(req) {
  if (req.session.mode === "demo") return demoSnapshot(req);
  return loadLiveSnapshot(req);
}

function sendError(res, error) {
  const status = error.status && error.status >= 400 && error.status < 600 ? error.status : 500;
  res.status(status).json({
    error: error.message || "Something went wrong.",
  });
}

async function startLiveSession(req, key, secret) {
  const credentials = { key, secret };
  const user = await getCurrentUser(credentials);
  req.session.mode = "live";
  req.session.credentials = credentials;
  req.session.user = user;
  req.session.demo = null;
  return user;
}

function persistConnections(req) {
  if (!req.session.username) return;
  saveUserConnections(req.session.username, {
    microsoft: req.session.microsoft || null,
    ai: req.session.ai || null,
  });
}

function restoreConnections(req, account) {
  req.session.microsoft = account?.microsoft || null;
  req.session.ai = account?.ai || null;
}

function startDemoSession(req) {
  req.session.mode = "demo";
  req.session.credentials = null;
  req.session.demo = createDemoStore();
  req.session.user = req.session.demo.user;
}

app.get("/api/session", (req, res) => {
  if (!req.session.mode) {
    return res.json({ authenticated: false });
  }
  res.json({
    authenticated: true,
    mode: req.session.mode,
    username: req.session.username || "",
    user: req.session.user ? publicUser(req.session.user) : null,
    hasAiKey: Boolean(req.session.ai?.apiKey),
    microsoft: publicMicrosoft(req),
  });
});

function publicMicrosoft(req) {
  if (!req.session.microsoft) {
    return {
      connected: false,
      configured: microsoftConfigured(),
      demoAvailable: req.session.mode === "demo",
    };
  }
  return {
    connected: true,
    configured: microsoftConfigured(),
    demo: Boolean(req.session.microsoft.demo),
    name: req.session.microsoft.name,
    email: req.session.microsoft.email,
  };
}

app.post("/api/login", async (req, res) => {
  try {
    const username = String(req.body.username || "").trim();
    const password = String(req.body.password || "");
    if (!username || !password) {
      return res.status(400).json({ error: "Enter your username and password." });
    }

    const account = authenticate(username, password);
    if (!account) {
      return res.status(401).json({ error: "That username or password is incorrect." });
    }

    req.session.username = account.username;
    if (account.demo) {
      startDemoSession(req);
    } else {
      await startLiveSession(req, account.key, account.secret);
    }
    restoreConnections(req, account);
    res.json({ ok: true, mode: req.session.mode, user: publicUser(req.session.user) });
  } catch (error) {
    sendError(res, error);
  }
});

app.post("/api/register", async (req, res) => {
  try {
    const username = String(req.body.username || "").trim();
    const password = String(req.body.password || "");
    const key = String(req.body.key || "").trim();
    const secret = String(req.body.secret || "").trim();

    if (!username || !password) {
      return res.status(400).json({ error: "Choose a username and password." });
    }
    if (!key || !secret) {
      return res.status(400).json({
        error: "Paste both the Schoology Consumer Key and Consumer Secret.",
      });
    }

    const user = await getCurrentUser({ key, secret });
    createUser({
      username,
      password,
      key,
      secret,
      displayName: user.name_display || username,
    });

    req.session.username = username.toLowerCase();
    await startLiveSession(req, key, secret);
    res.json({ ok: true, mode: "live", user: publicUser(user) });
  } catch (error) {
    sendError(res, error);
  }
});

app.post("/api/demo", (req, res) => {
  req.session.username = "demo";
  startDemoSession(req);
  res.json({ ok: true, mode: "demo", user: publicUser(req.session.user) });
});

app.post("/api/logout", (req, res) => {
  req.session.destroy(() => {
    res.json({ ok: true });
  });
});

app.get("/api/dashboard", requireAuth, async (req, res) => {
  try {
    const snapshot = await getSnapshot(req);
    const plan = buildDayPlan({
      assignments: snapshot.assignments,
      events: snapshot.events,
      messages: snapshot.inbox,
      user: req.session.user,
    });
    const overall = overallFromCourses(snapshot.courses);
    const urgent = buildUrgent({
      assignments: snapshot.assignments,
      inbox: snapshot.inbox,
      courses: snapshot.courses,
    });
    const timeline = buildTimeline({
      assignments: snapshot.assignments,
      events: snapshot.events,
      messages: snapshot.inbox,
      plan,
    });
    res.json({ ...snapshot, plan, overall, urgent, timeline });
  } catch (error) {
    sendError(res, error);
  }
});

app.get("/api/assignments/:sectionId/:assignmentId", requireAuth, async (req, res) => {
  try {
    const { sectionId, assignmentId } = req.params;
    const snapshot = await getSnapshot(req);
    const assignment = snapshot.assignments.find(
      (item) => item.section_id === sectionId && item.id === assignmentId
    );
    if (!assignment) return res.status(404).json({ error: "Assignment not found." });

    let comments = [];
    let submission = null;

    if (req.session.mode === "demo") {
      comments = req.session.demo.comments[`${sectionId}:${assignmentId}`] || [];
      submission = req.session.demo.submissions[`${sectionId}:${assignmentId}`] || null;
    } else {
      const credentials = credentialsFrom(req);
      const uid = String(req.session.user.uid || req.session.user.id);
      try {
        const commentData = await schoologyRequest(
          credentials,
          "GET",
          `sections/${sectionId}/assignments/${assignmentId}/comments`
        );
        comments = asArray(commentData?.comment);
      } catch {
        comments = [];
      }
      try {
        const submissionData = await schoologyRequest(
          credentials,
          "GET",
          `sections/${sectionId}/submissions/${assignmentId}/${uid}`,
          { query: { with_attachments: "TRUE" } }
        );
        submission = asArray(submissionData?.revision)[0] || null;
      } catch {
        submission = null;
      }
    }

    res.json({ assignment, comments, submission });
  } catch (error) {
    sendError(res, error);
  }
});

app.post("/api/assignments/:sectionId/:assignmentId/comments", requireAuth, async (req, res) => {
  try {
    const { sectionId, assignmentId } = req.params;
    const comment = String(req.body.comment || "").trim();
    if (!comment) return res.status(400).json({ error: "Write a comment before posting." });

    if (req.session.mode === "demo") {
      const key = `${sectionId}:${assignmentId}`;
      const store = req.session.demo;
      store.comments[key] = store.comments[key] || [];
      const created = {
        id: String(store.nextCommentId++),
        uid: store.user.uid,
        author_name: store.user.name_display,
        comment,
        created: Math.floor(Date.now() / 1000),
      };
      store.comments[key].push(created);
      return res.json({ ok: true, comment: created });
    }

    const created = await schoologyRequest(
      credentialsFrom(req),
      "POST",
      `sections/${sectionId}/assignments/${assignmentId}/comments`,
      {
        body: {
          uid: String(req.session.user.uid || req.session.user.id),
          comment,
        },
      }
    );
    res.json({ ok: true, comment: created });
  } catch (error) {
    sendError(res, error);
  }
});

app.post(
  "/api/assignments/:sectionId/:assignmentId/submit",
  requireAuth,
  upload.array("files", 5),
  async (req, res) => {
    try {
      const { sectionId, assignmentId } = req.params;
      const body = String(req.body.body || "").trim();
      const files = [...(req.files || [])];
      const onedriveIds = String(req.body.onedriveIds || "")
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean);

      if (onedriveIds.length) {
        const driveFiles = await loadOneDriveFiles(req, onedriveIds);
        files.push(...driveFiles);
      }

      if (!body && !files.length) {
        return res.status(400).json({ error: "Add a written response or attach a file before submitting." });
      }

      if (req.session.mode === "demo") {
        const assignment = req.session.demo.assignments.find(
          (item) => item.section_id === sectionId && item.id === assignmentId
        );
        if (!assignment) return res.status(404).json({ error: "Assignment not found." });
        if (Number(assignment.allow_dropbox) === 0) {
          return res.status(400).json({ error: "This assignment does not accept dropbox submissions." });
        }
        assignment.completed = 1;
        const submission = {
          revision_id: Date.now(),
          created: Math.floor(Date.now() / 1000),
          late: 0,
          draft: 0,
          body,
          files: files.map((file) => file.originalname),
        };
        req.session.demo.submissions[`${sectionId}:${assignmentId}`] = submission;
        return res.json({ ok: true, submission });
      }

      const credentials = credentialsFrom(req);
      if (files.length) {
        const ids = [];
        for (const file of files) {
          ids.push(String(await uploadFile(credentials, file)));
        }
        const result = await schoologyRequest(
          credentials,
          "POST",
          `sections/${sectionId}/submissions/${assignmentId}/file`,
          { body: { "file-attachment": { id: ids } } }
        );
        return res.json({ ok: true, submission: result });
      }

      const result = await schoologyRequest(
        credentials,
        "POST",
        `sections/${sectionId}/submissions/${assignmentId}/create`,
        { body: { body } }
      );
      res.json({ ok: true, submission: result });
    } catch (error) {
      sendError(res, error);
    }
  }
);

app.get("/api/messages", requireAuth, async (req, res) => {
  try {
    const folder = req.query.folder === "sent" ? "sent" : "inbox";
    if (req.session.mode === "demo") {
      return res.json({
        messages: req.session.demo[folder],
        unreadCount: req.session.demo.inbox.filter((item) => item.message_status === "unread").length,
      });
    }
    const messages = await schoologyGetAll(credentialsFrom(req), `messages/${folder}`, "message");
    res.json({ messages });
  } catch (error) {
    sendError(res, error);
  }
});

app.get("/api/messages/recipients", requireAuth, async (req, res) => {
  try {
    if (req.session.mode === "demo") {
      return res.json({ recipients: req.session.demo.recipients });
    }
    const data = await schoologyRequest(credentialsFrom(req), "GET", "messages/recipients");
    res.json({ recipients: asArray(data?.recipient) });
  } catch (error) {
    sendError(res, error);
  }
});

app.get("/api/messages/:folder/:id", requireAuth, async (req, res) => {
  try {
    const folder = req.params.folder === "sent" ? "sent" : "inbox";
    const id = req.params.id;
    if (req.session.mode === "demo") {
      const thread = req.session.demo[folder].find((item) => String(item.id) === String(id));
      if (!thread) return res.status(404).json({ error: "Message not found." });
      if (folder === "inbox") thread.message_status = "read";
      return res.json({ messages: [thread] });
    }

    const data = await schoologyRequest(credentialsFrom(req), "GET", `messages/${folder}/${id}`);
    const messages = asArray(data?.message).length ? asArray(data.message) : [data];
    res.json({ messages });
  } catch (error) {
    sendError(res, error);
  }
});

app.post("/api/messages", requireAuth, async (req, res) => {
  try {
    const subject = String(req.body.subject || "").trim();
    const message = String(req.body.message || "").trim();
    const recipientIds = String(req.body.recipient_ids || "").trim();
    const replyTo = req.body.id ? String(req.body.id) : "";

    if (!message || (!recipientIds && !replyTo)) {
      return res.status(400).json({ error: "Add a recipient and a message before sending." });
    }

    if (req.session.mode === "demo") {
      const store = req.session.demo;
      const created = {
        id: String(store.nextMessageId++),
        subject: subject || "(No subject)",
        recipient_ids: recipientIds,
        last_updated: Math.floor(Date.now() / 1000),
        author_id: store.user.uid,
        author_name: store.user.name_display,
        message_status: "read",
        message,
      };
      store.sent.unshift(created);
      return res.json({ ok: true, message: created });
    }

    const payload = { subject, message, recipient_ids: recipientIds };
    if (replyTo) payload.id = replyTo;
    const created = await schoologyRequest(credentialsFrom(req), "POST", replyTo ? `messages/${replyTo}` : "messages", {
      body: payload,
    });
    res.json({ ok: true, message: created });
  } catch (error) {
    sendError(res, error);
  }
});

app.post("/api/assistant", requireAuth, async (req, res) => {
  try {
    const question = String(req.body.question || "").trim();
    const snapshot = await getSnapshot(req);
    const context = {
      user: req.session.user,
      assignments: snapshot.assignments,
      events: snapshot.events,
      messages: snapshot.inbox,
    };

    if (req.session.ai?.apiKey) {
      try {
        const answer = await answerWithModel({
          question,
          context,
          apiKey: req.session.ai.apiKey,
          baseUrl: req.session.ai.baseUrl || "https://api.openai.com/v1",
          model: req.session.ai.model || "gpt-4o-mini",
        });
        return res.json({ answer, source: "model", plan: buildDayPlan(context) });
      } catch (error) {
        const fallback = answerLocally(question, context);
        return res.json({
          answer: `${fallback}\n\nThe connected AI key could not be used: ${error.message}`,
          source: "local",
          plan: buildDayPlan(context),
        });
      }
    }

    res.json({
      answer: answerLocally(question, context),
      source: "local",
      plan: buildDayPlan(context),
    });
  } catch (error) {
    sendError(res, error);
  }
});

function demoDriveItems(req, folderId) {
  const tree = req.session.demo?.onedrive || {};
  return tree[folderId || "root"] || [];
}

function findDemoDriveFile(req, itemId) {
  const tree = req.session.demo?.onedrive || {};
  for (const items of Object.values(tree)) {
    const match = items.find((item) => item.id === itemId && !item.folder);
    if (match) return match;
  }
  return null;
}

async function loadOneDriveFiles(req, ids) {
  if (!req.session.microsoft) {
    const error = new Error("Connect a Microsoft account before choosing OneDrive files.");
    error.status = 400;
    throw error;
  }

  if (req.session.microsoft.demo) {
    return ids.map((id) => {
      const item = findDemoDriveFile(req, id);
      if (!item) {
        const error = new Error("That OneDrive file is no longer available.");
        error.status = 404;
        throw error;
      }
      const buffer = Buffer.from(`Demo OneDrive file: ${item.name}`);
      return {
        originalname: item.name,
        mimetype: item.mime || "application/octet-stream",
        size: buffer.length,
        buffer,
      };
    });
  }

  const token = await getValidAccessToken(req.session);
  persistConnections(req);
  const files = [];
  for (const id of ids) {
    files.push(await downloadDriveFile(token, id));
  }
  return files;
}

app.get("/api/microsoft/status", requireAuth, (req, res) => {
  res.json(publicMicrosoft(req));
});

app.post("/api/microsoft/config", requireAuth, (req, res) => {
  const nextClientId = String(req.body.clientId || "").trim();
  if (!nextClientId) {
    return res.status(400).json({ error: "Paste the Microsoft Application (client) ID." });
  }
  saveMicrosoftConfig({
    clientId: nextClientId,
    clientSecret: req.body.clientSecret,
  });
  res.json({ ok: true, configured: true });
});

app.post("/api/microsoft/demo-connect", requireAuth, (req, res) => {
  if (req.session.mode !== "demo") {
    return res.status(400).json({ error: "Demo OneDrive is only available in demo mode." });
  }
  req.session.microsoft = {
    demo: true,
    name: req.session.user?.name_display || "Demo Microsoft account",
    email: "vraj@school.edu",
  };
  persistConnections(req);
  res.json(publicMicrosoft(req));
});

app.post("/api/microsoft/disconnect", requireAuth, (req, res) => {
  req.session.microsoft = null;
  req.session.microsoftAuth = null;
  persistConnections(req);
  res.json({ ok: true, connected: false });
});

app.get("/auth/microsoft/start", requireAuth, (req, res) => {
  if (!microsoftConfigured()) {
    return res.status(400).send("Save a Microsoft Application (client) ID in Settings before connecting.");
  }
  const pkce = createPkce();
  const state = crypto.randomBytes(16).toString("hex");
  const redirect = redirectUri(req);
  req.session.microsoftAuth = { state, verifier: pkce.verifier, redirect };
  res.redirect(authorizeUrl({ state, challenge: pkce.challenge, redirect }));
});

app.get("/auth/microsoft/callback", async (req, res) => {
  try {
    const { code, state, error, error_description: errorDescription } = req.query;
    if (error) throw new Error(errorDescription || String(error));
    if (!code || !state || state !== req.session.microsoftAuth?.state) {
      throw new Error("Microsoft sign-in could not be verified.");
    }
    const tokens = await exchangeCode({
      code,
      verifier: req.session.microsoftAuth.verifier,
      redirect: req.session.microsoftAuth.redirect || redirectUri(req),
    });
    const profile = await getMicrosoftProfile(tokens.access_token);
    storeTokens(req.session, tokens, profile);
    persistConnections(req);
    req.session.microsoftAuth = null;
    res.send(`<!DOCTYPE html><html><body><script>
      if (window.opener) {
        window.opener.postMessage({ type: "microsoft-connected" }, window.location.origin);
        window.close();
      } else {
        window.location.replace("/");
      }
    </script><p>Microsoft account connected. You can close this window.</p></body></html>`);
  } catch (error) {
    res.status(400).send(`Microsoft connection failed: ${error.message}`);
  }
});

app.get("/api/microsoft/files", requireAuth, async (req, res) => {
  try {
    if (!req.session.microsoft) {
      return res.status(400).json({ error: "Connect a Microsoft account first." });
    }
    const folderId = String(req.query.folderId || "");
    if (req.session.microsoft.demo) {
      return res.json({ items: demoDriveItems(req, folderId), folderId });
    }
    const token = await getValidAccessToken(req.session);
    persistConnections(req);
    const items = await listDriveItems(token, folderId);
    res.json({ items, folderId });
  } catch (error) {
    sendError(res, error);
  }
});

app.post("/api/settings/ai", requireAuth, (req, res) => {
  const apiKey = String(req.body.apiKey || "").trim();
  if (!apiKey) {
    req.session.ai = null;
    persistConnections(req);
    return res.json({ ok: true, hasAiKey: false });
  }
  req.session.ai = {
    apiKey,
    baseUrl: String(req.body.baseUrl || "https://api.openai.com/v1").trim(),
    model: String(req.body.model || "gpt-4o-mini").trim(),
  };
  persistConnections(req);
  res.json({ ok: true, hasAiKey: true });
});

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, "0.0.0.0", () => {
  console.log(`StudentShortcut is running on port ${port}`);
});
