const state = {
  session: null,
  dashboard: null,
  view: "overview",
  authView: "login",
  selectedAssignment: null,
  assignmentDetail: null,
  messageFolder: "inbox",
  recipients: [],
  chatOpen: false,
  chat: [
    {
      role: "assistant",
      text: "Ask me about your day plan, an assignment, grades, or what to do next.",
    },
  ],
  reminderSettings: loadReminderSettings(),
  shownReminders: new Set(JSON.parse(localStorage.getItem("ss.shownReminders") || "[]")),
  microsoft: { connected: false },
  onedriveFolder: "",
  onedriveTrail: [],
  onedriveItems: [],
  selectedDriveFiles: [],
};

const app = document.getElementById("app");
const toastStack = document.getElementById("toast-stack");
const chatRoot = document.getElementById("chat-root");
const modalRoot = document.getElementById("modal-root");

function isIos() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
}

function closeModal() {
  modalRoot.innerHTML = "";
}

function loadReminderSettings() {
  return {
    enabled: true,
    browser: true,
    hours: [24, 6, 1],
    ...JSON.parse(localStorage.getItem("ss.reminderSettings") || "{}"),
  };
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    credentials: "same-origin",
    ...options,
    headers: options.body instanceof FormData ? options.headers : { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}

function toast(message) {
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  toastStack.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function parseDate(value) {
  if (!value) return null;
  if (typeof value === "number") return new Date(value * 1000);
  const date = new Date(String(value).replace(" ", "T"));
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatWhen(value) {
  const date = parseDate(value);
  if (!date) return "No date";
  return date.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatTime(value) {
  const date = parseDate(value);
  if (!date) return "";
  return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function hoursUntil(value) {
  const date = parseDate(value);
  if (!date) return null;
  return (date.getTime() - Date.now()) / 36e5;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function greetingForNow() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function firstName() {
  return state.dashboard?.user?.firstName || state.dashboard?.user?.name?.split(" ")[0] || "there";
}

function navItems() {
  return [
    ["overview", "Overview"],
    ["study", "Study Partner"],
    ["calendar", "Calendar"],
    ["grades", "Grade Lab"],
    ["messages", "Messages"],
    ["settings", "Settings"],
  ];
}

function incompleteAssignments() {
  return (state.dashboard?.assignments || []).filter((item) => Number(item.completed) !== 1);
}

function overdueAssignments() {
  const now = new Date();
  return incompleteAssignments()
    .filter((item) => {
      const due = parseDate(item.due);
      return due && due < now;
    })
    .sort((a, b) => parseDate(a.due) - parseDate(b.due));
}

function todaysAssignments() {
  const now = new Date();
  return incompleteAssignments()
    .filter((item) => {
      const due = parseDate(item.due);
      return due && due >= now && due.toDateString() === now.toDateString();
    })
    .sort((a, b) => parseDate(a.due) - parseDate(b.due));
}

function nextTask() {
  return overdueAssignments()[0] || todaysAssignments()[0] || incompleteAssignments().sort((a, b) => (parseDate(a.due) || 0) - (parseDate(b.due) || 0))[0] || null;
}

function thingsToDoCount() {
  const eventsToday = (state.dashboard?.events || []).filter((event) => {
    const start = parseDate(event.start);
    return start && start.toDateString() === new Date().toDateString() && event.type === "event";
  }).length;
  return overdueAssignments().length + todaysAssignments().length + eventsToday + (state.dashboard?.unreadCount || 0);
}

function renderLogin() {
  app.innerHTML = `
    <section class="auth-shell">
      <form class="auth-card" id="login-form">
        <div class="brand-row"><div class="logo">S</div><div class="brand-mark">StudentShortcut</div></div>
        <h1>Welcome back</h1>
        <p class="muted">Sign in with the username and password you created for this site.</p>
        <div class="field">
          <label for="username">Username</label>
          <input id="username" name="username" autocomplete="username" required />
        </div>
        <div class="field">
          <label for="password">Password</label>
          <input id="password" name="password" type="password" autocomplete="current-password" required />
        </div>
        <div class="btn-row">
          <button class="btn btn-primary" type="submit">Sign in</button>
        </div>
        <div class="btn-row">
          <button class="btn btn-secondary" type="button" id="new-user-btn">New user</button>
        </div>
        <div class="help-box">Demo account: username <strong>demo</strong>, password <strong>demo</strong>.</div>
        ${isIos() && !isStandalone() ? `<div class="help-box">On iPad, tap Share, then <strong>Add to Home Screen</strong> to use StudentShortcut like an app in Safari or Chrome.</div>` : ""}
      </form>
    </section>
  `;

  document.getElementById("login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    try {
      await api("/api/login", {
        method: "POST",
        body: JSON.stringify({ username: form.get("username"), password: form.get("password") }),
      });
      await bootApp();
    } catch (error) {
      toast(error.message);
    }
  });
  document.getElementById("new-user-btn").addEventListener("click", () => {
    state.authView = "register";
    renderRegister();
  });
}

function renderRegister() {
  app.innerHTML = `
    <section class="auth-shell">
      <form class="auth-card" id="register-form">
        <div class="brand-row"><div class="logo">S</div><div class="brand-mark">StudentShortcut</div></div>
        <h1>New user</h1>
        <p class="muted">Create a username and password, then connect Schoology with your API key and secret.</p>
        <div class="key-link">
          Open <a href="https://app.schoology.com/api" target="_blank" rel="noreferrer">https://app.schoology.com/api</a>,
          copy your Consumer Key and Consumer Secret, then paste them below.
        </div>
        <div class="field"><label for="new-username">Username</label><input id="new-username" name="username" required /></div>
        <div class="field"><label for="new-password">Password</label><input id="new-password" name="password" type="password" required /></div>
        <div class="field"><label for="api-key">Schoology API key / Consumer Key</label><input id="api-key" name="key" required /></div>
        <div class="field"><label for="api-secret">Schoology API secret / Consumer Secret</label><input id="api-secret" name="secret" type="password" required /></div>
        <div class="btn-row">
          <button class="btn btn-primary" type="submit">Create account</button>
          <button class="btn btn-secondary" type="button" id="back-login">Back to sign in</button>
        </div>
      </form>
    </section>
  `;

  document.getElementById("register-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    try {
      await api("/api/register", {
        method: "POST",
        body: JSON.stringify({
          username: form.get("username"),
          password: form.get("password"),
          key: form.get("key"),
          secret: form.get("secret"),
        }),
      });
      await bootApp();
    } catch (error) {
      toast(error.message);
    }
  });
  document.getElementById("back-login").addEventListener("click", () => {
    state.authView = "login";
    renderLogin();
  });
}

function pageTitle() {
  return {
    overview: "Today",
    assignment: "Assignment",
    study: "Study Partner",
    calendar: "Calendar",
    grades: "Grade Lab",
    messages: "Messages",
    settings: "Settings",
  }[state.view] || "StudentShortcut";
}

function shell(content) {
  const user = state.dashboard?.user || { name: "Student" };
  return `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="brand-row">
          <div class="logo">S</div>
          <div>
            <div class="brand-mark">StudentShortcut</div>
            <div class="brand-sub">Daily school desk</div>
          </div>
        </div>
        <nav class="side-nav">
          ${navItems()
            .map(([id, label]) => `<button data-view="${id}" class="${state.view === id ? "active" : ""}">${label}</button>`)
            .join("")}
        </nav>
        <div class="sidebar-foot">
          <div class="user-chip">
            <div class="avatar">${escapeHtml((user.name || "S").slice(0, 1))}</div>
            <strong>${escapeHtml(user.name)}</strong>
          </div>
          <button class="btn btn-ghost" id="logout-btn">Log out</button>
        </div>
      </aside>
      <div class="workspace">
        <header class="topbar">
          <div>
            <p class="muted" style="margin:0">${new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>
            <strong>${escapeHtml(pageTitle())}</strong>
          </div>
          <button class="btn btn-secondary" id="header-ai">Ask AI</button>
        </header>
        <main class="main">${content}</main>
      </div>
    </div>
    <div class="popup-stack" id="popup-stack"></div>
  `;
}

function assignmentRow(assignment, overdue = false) {
  return `
    <button class="assignment-row" data-open-assignment="${assignment.section_id}:${assignment.id}">
      <div>
        <h3>${escapeHtml(assignment.title)}</h3>
        <p>${escapeHtml(assignment.course_title)} · ${escapeHtml(formatWhen(assignment.due))}</p>
      </div>
      <span class="badge ${overdue ? "badge-due" : "badge-warn"}">${overdue ? "Overdue" : "Due today"}</span>
    </button>
  `;
}

function renderOverview() {
  const overall = state.dashboard.overall || {};
  const next = nextTask();
  const overdue = overdueAssignments();
  const today = todaysAssignments();

  app.innerHTML = shell(`
    <section class="card welcome-banner">
      <div>
        <p class="muted" style="margin:0 0 6px">${greetingForNow()}</p>
        <h1>${escapeHtml(firstName())}, here is your desk for today.</h1>
        <p class="muted">${state.dashboard.courses.length} classes${overdue.length ? ` · ${overdue.length} overdue` : ""}</p>
      </div>
      <button class="btn btn-primary" data-view="study">Plan the rest of today</button>
    </section>
    <div class="stat-strip card">
      <div><span class="muted">To do today</span><strong>${thingsToDoCount()}</strong></div>
      <div><span class="muted">Overall grade</span><strong>${escapeHtml(overall.letter || "—")} ${overall.percent != null ? `${overall.percent}%` : ""}</strong><small>GPA ${overall.gpa != null ? overall.gpa.toFixed(2) : "—"}</small></div>
      <div><span class="muted">Up next</span><strong class="next-title">${escapeHtml(next?.title || "You are caught up")}</strong></div>
    </div>
    <div class="overview-main">
      <section class="card work-box">
        <div class="card-head"><h2>Today’s work</h2></div>
        ${overdue.length ? `<div class="section-label">Overdue</div><div class="list">${overdue.map((item) => assignmentRow(item, true)).join("")}</div>` : ""}
        <div class="section-label">Upcoming today</div>
        <div class="list">
          ${today.length ? today.map((item) => assignmentRow(item)).join("") : `<div class="empty">No more assignments are due today.</div>`}
        </div>
      </section>
      <div class="right-stack">
        <section class="card">
          <div class="card-head"><h2>Course grades</h2></div>
          ${state.dashboard.courses
            .map(
              (course) => `
              <div class="course-row">
                <div class="course-meta">
                  <strong>${escapeHtml(course.course_title)}</strong>
                  <div class="bar"><span style="width:${Math.max(0, Math.min(100, course.percent || 0))}%; background:${course.color}"></span></div>
                </div>
                <div class="grade-text" style="color:${course.color}">${escapeHtml(course.letter)} ${course.percent != null ? `${course.percent}%` : ""}</div>
              </div>`
            )
            .join("")}
        </section>
        <section class="card">
          <div class="card-head"><h2>Urgent</h2></div>
          <div class="list">
            ${
              state.dashboard.urgent.length
                ? state.dashboard.urgent
                    .map(
                      (item) => `
                      <article class="urgent-row">
                        <div>
                          <h3>${escapeHtml(item.title)}</h3>
                          <p>${escapeHtml(item.detail)}</p>
                        </div>
                        <button class="btn btn-secondary" data-urgent="${escapeHtml(item.id)}">${escapeHtml(item.action)}</button>
                      </article>`
                    )
                    .join("")
                : `<div class="empty">Nothing urgent right now.</div>`
            }
          </div>
        </section>
      </div>
    </div>
    <section class="card timeline-card">
      <div class="card-head">
        <h2>Today’s calendar</h2>
        <span class="muted">AI plan, events, and deadlines</span>
      </div>
      ${renderTimeline(state.dashboard.timeline || [])}
    </section>
  `);
  bindShell();
  bindOverview();
}

function renderTimeline(items) {
  const startHour = 7;
  const endHour = 22;
  const span = (endHour - startHour) * 60;
  const labels = [];
  for (let hour = startHour; hour <= endHour; hour += 3) {
    const label = new Date();
    label.setHours(hour, 0, 0, 0);
    labels.push(label.toLocaleTimeString(undefined, { hour: "numeric" }));
  }

  const blocks = items
    .map((item, index) => {
      const start = parseDate(item.start);
      if (!start) return "";
      const minutes = start.getHours() * 60 + start.getMinutes() - startHour * 60;
      const left = Math.max(0, Math.min(92, (minutes / span) * 100));
      const top = 48 + (index % 3) * 36;
      return `
        <div class="timeline-item ${escapeHtml(item.kind)}" style="left:${left}%; top:${top}px">
          <small>${escapeHtml(formatTime(item.start))}</small>
          ${escapeHtml(item.title)}
        </div>
      `;
    })
    .join("");

  return `
    <div class="timeline-labels">${labels.map((label) => `<span>${label}</span>`).join("")}</div>
    <div class="timeline">
      <div class="timeline-axis"></div>
      ${blocks || `<div class="empty">No events or deadlines on today’s timeline.</div>`}
    </div>
  `;
}

async function openAssignment(sectionId, assignmentId) {
  if (state.selectedAssignment?.assignmentId !== assignmentId) state.selectedDriveFiles = [];
  state.selectedAssignment = { sectionId, assignmentId };
  state.assignmentDetail = await api(`/api/assignments/${sectionId}/${assignmentId}`);
  state.view = "assignment";
  renderAssignment();
}

function renderAssignment() {
  const detail = state.assignmentDetail;
  const assignment = detail.assignment;
  app.innerHTML = shell(`
    <div class="btn-row" style="margin:0 0 16px">
      <button class="btn btn-secondary" data-view="overview">Back to overview</button>
    </div>
    <div class="detail-grid">
      <section class="card">
        <p class="muted">${escapeHtml(assignment.course_title)}</p>
        <h1>${escapeHtml(assignment.title)}</h1>
        <p>${escapeHtml(assignment.description || "No description provided.")}</p>
        <p class="muted">Due ${escapeHtml(formatWhen(assignment.due))} · ${assignment.max_points || "—"} points</p>
        <form id="submit-form">
          <div class="field">
            <label for="submit-body">Submit assignment</label>
            <textarea id="submit-body" placeholder="Type or paste your work"></textarea>
          </div>
          <div class="field">
            <label for="submit-files">Attach files</label>
            <input id="submit-files" type="file" multiple />
          </div>
          <div class="field">
            <label>Upload from connections</label>
            <button class="btn btn-secondary" type="button" id="open-onedrive">Choose from OneDrive</button>
            <div id="onedrive-selected" class="muted">${state.selectedDriveFiles.length ? state.selectedDriveFiles.map((file) => escapeHtml(file.name)).join(", ") : "No OneDrive files selected."}</div>
          </div>
          <div class="btn-row">
            <button class="btn btn-primary" type="submit" ${Number(assignment.allow_dropbox) === 0 ? "disabled" : ""}>Submit</button>
          </div>
        </form>
        ${detail.submission ? `<p class="muted">Latest submission saved.</p>` : ""}
      </section>
      <section class="card">
        <div class="card-head"><h2>Comments</h2></div>
        <div class="list">
          ${
            detail.comments.length
              ? detail.comments
                  .map(
                    (comment) => `
                    <article class="comment">
                      <strong>${escapeHtml(comment.author_name || "Schoology user")}</strong>
                      <p>${escapeHtml(comment.comment)}</p>
                    </article>`
                  )
                  .join("")
              : `<div class="empty">No comments yet.</div>`
          }
        </div>
        <form id="comment-form">
          <div class="field">
            <label for="comment-body">Make a comment</label>
            <textarea id="comment-body"></textarea>
          </div>
          <div class="btn-row"><button class="btn btn-primary" type="submit">Post comment</button></div>
        </form>
      </section>
    </div>
  `);
  bindShell();
  document.getElementById("open-onedrive").addEventListener("click", openOneDrivePicker);
  document.getElementById("submit-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData();
    form.append("body", document.getElementById("submit-body").value);
    for (const file of document.getElementById("submit-files").files) form.append("files", file);
    form.append("onedriveIds", state.selectedDriveFiles.map((file) => file.id).join(","));
    try {
      await api(`/api/assignments/${assignment.section_id}/${assignment.id}/submit`, { method: "POST", body: form });
      toast("Assignment submitted");
      state.selectedDriveFiles = [];
      await refreshDashboard();
      await openAssignment(assignment.section_id, assignment.id);
    } catch (error) {
      toast(error.message);
    }
  });
  document.getElementById("comment-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      await api(`/api/assignments/${assignment.section_id}/${assignment.id}/comments`, {
        method: "POST",
        body: JSON.stringify({ comment: document.getElementById("comment-body").value }),
      });
      toast("Comment posted");
      await openAssignment(assignment.section_id, assignment.id);
    } catch (error) {
      toast(error.message);
    }
  });
}

function renderStudy() {
  app.innerHTML = shell(`
    <section class="card">
      <div class="card-head"><h2>Study Partner</h2></div>
      <p class="muted">${escapeHtml(state.dashboard.plan.summary)}</p>
      <div class="list" style="margin:14px 0">
        ${state.dashboard.plan.blocks
          .map((block) => `<article class="plan-block"><h3>${escapeHtml(block.time)} · ${escapeHtml(block.title)}</h3><p>${escapeHtml(block.detail)}</p></article>`)
          .join("")}
      </div>
      <div class="btn-row">
        <button class="btn btn-primary" id="open-chat">Chat with AI</button>
        <button class="btn btn-secondary" data-prompt="Plan my day">Plan my day</button>
        <button class="btn btn-secondary" data-prompt="What should I work on first?">What first?</button>
      </div>
    </section>
  `);
  bindShell();
  document.getElementById("open-chat").addEventListener("click", () => toggleChat(true));
  document.querySelectorAll("[data-prompt]").forEach((button) => {
    button.addEventListener("click", () => {
      toggleChat(true);
      sendChat(button.dataset.prompt);
    });
  });
}

function renderCalendar() {
  const events = [...state.dashboard.events].sort((a, b) => parseDate(a.start) - parseDate(b.start));
  app.innerHTML = shell(`
    <section class="card" style="margin-bottom:16px">
      <div class="card-head"><h2>Today</h2></div>
      ${renderTimeline(state.dashboard.timeline || [])}
    </section>
    <section class="card">
      <div class="card-head"><h2>Upcoming events</h2></div>
      <div class="list">
        ${
          events.length
            ? events
                .map(
                  (event) => `
                  <article class="assignment-row">
                    <div>
                      <h3>${escapeHtml(event.title)}</h3>
                      <p>${escapeHtml(event.description || "No description")} · ${formatWhen(event.start)}</p>
                    </div>
                    <span class="badge ${event.type === "assignment" ? "badge-due" : "badge-warn"}">${escapeHtml(event.type || "event")}</span>
                  </article>`
                )
                .join("")
            : `<div class="empty">No events in the current window.</div>`
        }
      </div>
    </section>
  `);
  bindShell();
}

function renderGrades() {
  const overall = state.dashboard.overall || {};
  app.innerHTML = shell(`
    <section class="card" style="margin-bottom:16px">
      <div class="card-head"><h2>Grade Lab</h2></div>
      <p>Overall ${escapeHtml(overall.letter || "—")} ${overall.percent != null ? `${overall.percent}%` : ""}</p>
      <p class="muted">GPA ${overall.gpa != null ? overall.gpa.toFixed(2) : "—"}</p>
    </section>
    <section class="card">
      ${state.dashboard.courses
        .map(
          (course) => `
          <div class="course-row">
            <div class="course-meta">
              <strong>${escapeHtml(course.course_title)}</strong>
              <div class="bar"><span style="width:${Math.max(0, Math.min(100, course.percent || 0))}%; background:${course.color}"></span></div>
              <p class="muted">${course.declining ? "This grade is declining." : "This grade is holding steady."}</p>
            </div>
            <div class="grade-text" style="color:${course.color}">${escapeHtml(course.letter)} ${course.percent != null ? `${course.percent}%` : ""}</div>
          </div>`
        )
        .join("")}
    </section>
  `);
  bindShell();
}

function renderMessages() {
  const messages = state.messageFolder === "sent" ? state.dashboard.sent : state.dashboard.inbox;
  app.innerHTML = shell(`
    <section class="card">
      <div class="btn-row" style="margin-top:0">
        <button class="btn ${state.messageFolder === "inbox" ? "btn-primary" : "btn-secondary"}" data-folder="inbox">Inbox</button>
        <button class="btn ${state.messageFolder === "sent" ? "btn-primary" : "btn-secondary"}" data-folder="sent">Sent</button>
        <button class="btn btn-primary" id="compose-btn">New message</button>
      </div>
      <div class="list" style="margin-top:14px">
        ${
          messages.length
            ? messages
                .map(
                  (message) => `
                  <button class="assignment-row" data-message="${message.id}">
                    <div>
                      <h3>${escapeHtml(message.subject || "(No subject)")}</h3>
                      <p>${escapeHtml(message.author_name || "Schoology user")} · ${formatWhen(message.last_updated)}</p>
                    </div>
                    <span class="badge ${message.message_status === "unread" ? "badge-due" : "badge-ok"}">${escapeHtml(message.message_status || "sent")}</span>
                  </button>`
                )
                .join("")
            : `<div class="empty">No messages in this folder.</div>`
        }
      </div>
    </section>
  `);
  bindShell();
  document.querySelectorAll("[data-folder]").forEach((button) => {
    button.addEventListener("click", () => {
      state.messageFolder = button.dataset.folder;
      renderMessages();
    });
  });
  document.getElementById("compose-btn").addEventListener("click", openCompose);
  document.querySelectorAll("[data-message]").forEach((row) => {
    row.addEventListener("click", () => openMessage(row.dataset.message));
  });
}

function renderSettings() {
  app.innerHTML = shell(`
    <div class="detail-grid">
      <section class="card">
        <h2>Microsoft account</h2>
        <p class="muted">Connect OneDrive so Word, Excel, and PowerPoint files can be submitted without leaving StudentShortcut.</p>
        <p>${state.microsoft.connected ? `Connected as ${escapeHtml(state.microsoft.name || state.microsoft.email || "Microsoft account")}` : "No Microsoft account connected."}</p>
        <div class="btn-row">
          ${
            state.microsoft.connected
              ? `<button class="btn btn-secondary" id="disconnect-microsoft">Disconnect</button>`
              : `<button class="btn btn-primary" id="connect-microsoft">Connect Microsoft account</button>`
          }
        </div>
        ${
          state.session?.mode === "demo"
            ? `<div class="help-box">Demo mode can open a sample OneDrive immediately. A real Microsoft account still needs a one-time Microsoft app ID, because Microsoft will not let a website open OneDrive without it.</div>`
            : !state.microsoft.configured
              ? `<div class="help-box">
                  Microsoft requires a one-time app ID before StudentShortcut can open your real OneDrive.
                  <ol>
                    <li>Open <a href="https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade" target="_blank" rel="noreferrer">Microsoft app registrations</a> and create an app.</li>
                    <li>Choose personal and school accounts.</li>
                    <li>Add redirect URI <strong>${window.location.origin}/auth/microsoft/callback</strong>.</li>
                    <li>Paste the Application (client) ID below.</li>
                  </ol>
                </div>
                <div class="field"><label for="ms-client-id">Microsoft client ID</label><input id="ms-client-id" /></div>
                <div class="btn-row"><button class="btn btn-secondary" id="save-microsoft-config">Save client ID</button></div>`
              : ""
        }
      </section>
      <section class="card">
        <h2>Due date reminders</h2>
        <p class="muted">${isStandalone() ? "Running from the Home Screen." : "On iPad, add this site to the Home Screen from Safari or Chrome for the app view."}</p>
        <div class="field"><label><input type="checkbox" id="reminders-enabled" ${state.reminderSettings.enabled ? "checked" : ""} /> Show website popups</label></div>
        <div class="field"><label><input type="checkbox" id="reminders-browser" ${state.reminderSettings.browser ? "checked" : ""} /> Send browser notifications</label></div>
        <div class="btn-row">
          <button class="btn btn-primary" id="save-reminders">Save reminder settings</button>
          <button class="btn btn-secondary" id="enable-notifications">Allow notifications</button>
        </div>
      </section>
      <section class="card">
        <h2>AI assistant key</h2>
        <p class="muted">The planner works without a key. Add an OpenAI-compatible key for fuller tutoring answers.</p>
        <div class="field"><label for="ai-key">API key</label><input id="ai-key" type="password" /></div>
        <div class="field"><label for="ai-base">API base URL</label><input id="ai-base" value="https://api.openai.com/v1" /></div>
        <div class="field"><label for="ai-model">Model</label><input id="ai-model" value="gpt-4o-mini" /></div>
        <div class="btn-row">
          <button class="btn btn-primary" id="save-ai">Save AI key</button>
          <button class="btn btn-secondary" id="clear-ai">Remove key</button>
        </div>
      </section>
    </div>
  `);
  bindShell();
  document.getElementById("save-reminders").addEventListener("click", () => {
    state.reminderSettings.enabled = document.getElementById("reminders-enabled").checked;
    state.reminderSettings.browser = document.getElementById("reminders-browser").checked;
    localStorage.setItem("ss.reminderSettings", JSON.stringify(state.reminderSettings));
    toast("Reminder settings saved");
  });
  document.getElementById("enable-notifications").addEventListener("click", requestNotifications);
  document.getElementById("connect-microsoft")?.addEventListener("click", connectMicrosoft);
  document.getElementById("save-microsoft-config")?.addEventListener("click", async () => {
    try {
      await api("/api/microsoft/config", {
        method: "POST",
        body: JSON.stringify({ clientId: document.getElementById("ms-client-id").value }),
      });
      state.microsoft.configured = true;
      toast("Microsoft client ID saved");
      renderSettings();
    } catch (error) {
      toast(error.message);
    }
  });
  document.getElementById("disconnect-microsoft")?.addEventListener("click", async () => {
    await api("/api/microsoft/disconnect", { method: "POST", body: "{}" });
    state.microsoft = { connected: false, configured: state.microsoft.configured };
    toast("Microsoft account disconnected");
    renderSettings();
  });
  document.getElementById("save-ai").addEventListener("click", async () => {
    await api("/api/settings/ai", {
      method: "POST",
      body: JSON.stringify({
        apiKey: document.getElementById("ai-key").value,
        baseUrl: document.getElementById("ai-base").value,
        model: document.getElementById("ai-model").value,
      }),
    });
    toast("AI key saved for this session");
  });
  document.getElementById("clear-ai").addEventListener("click", async () => {
    await api("/api/settings/ai", { method: "POST", body: JSON.stringify({ apiKey: "" }) });
    toast("AI key removed");
  });
}

function bindShell() {
  document.querySelectorAll("[data-view]").forEach((button) => {
    button.addEventListener("click", () => {
      state.view = button.dataset.view;
      renderView();
    });
  });
  document.getElementById("header-ai")?.addEventListener("click", () => toggleChat(true));
  document.getElementById("logout-btn")?.addEventListener("click", async () => {
    await api("/api/logout", { method: "POST", body: "{}" });
    state.session = null;
    state.dashboard = null;
    chatRoot.innerHTML = "";
    renderLogin();
  });
}

function bindOverview() {
  document.querySelectorAll("[data-open-assignment]").forEach((button) => {
    button.addEventListener("click", () => {
      const [sectionId, assignmentId] = button.dataset.openAssignment.split(":");
      openAssignment(sectionId, assignmentId);
    });
  });
  document.querySelectorAll("[data-urgent]").forEach((button) => {
    button.addEventListener("click", () => {
      const item = state.dashboard.urgent.find((entry) => entry.id === button.dataset.urgent);
      if (!item) return;
      if (item.view === "assignment") openAssignment(item.section_id, item.assignment_id);
      else if (item.view === "messages") {
        state.view = "messages";
        renderMessages();
        if (item.message_id) openMessage(item.message_id);
      } else {
        state.view = item.view;
        renderView();
      }
    });
  });
}

async function openMessage(id) {
  const data = await api(`/api/messages/${state.messageFolder}/${id}`);
  const thread = data.messages[0];
  modalRoot.innerHTML = `
    <div class="modal-backdrop">
      <form class="modal" id="reply-form">
        <h2>${escapeHtml(thread.subject || "(No subject)")}</h2>
        <p class="muted">${escapeHtml(thread.author_name || "Schoology user")}</p>
        <p>${escapeHtml(thread.message || "No message body.")}</p>
        <div class="field">
          <label for="reply-body">Reply</label>
          <textarea id="reply-body"></textarea>
        </div>
        <div class="btn-row">
          <button class="btn btn-primary" type="submit">Send reply</button>
          <button class="btn btn-secondary" type="button" id="close-modal">Close</button>
        </div>
      </form>
    </div>
  `;
  document.getElementById("close-modal").addEventListener("click", async () => {
    closeModal();
    await refreshDashboard();
    renderMessages();
  });
  document.getElementById("reply-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const message = document.getElementById("reply-body").value.trim();
    if (!message) return;
    await api("/api/messages", {
      method: "POST",
      body: JSON.stringify({
        id: thread.id,
        subject: thread.subject,
        message,
        recipient_ids: thread.author_id,
      }),
    });
    closeModal();
    toast("Reply sent");
    await refreshDashboard();
    renderMessages();
  });
}

async function openCompose() {
  if (!state.recipients.length) {
    const data = await api("/api/messages/recipients");
    state.recipients = data.recipients || [];
  }
  modalRoot.innerHTML = `
    <div class="modal-backdrop">
      <form class="modal" id="compose-form">
        <h2>New message</h2>
        <div class="field">
          <label for="recipient">Recipient</label>
          <select id="recipient">
            ${state.recipients.map((person) => `<option value="${person.id}">${escapeHtml(person.name)}</option>`).join("")}
          </select>
        </div>
        <div class="field"><label for="subject">Subject</label><input id="subject" /></div>
        <div class="field"><label for="message">Message</label><textarea id="message"></textarea></div>
        <div class="btn-row">
          <button class="btn btn-primary" type="submit">Send</button>
          <button class="btn btn-secondary" type="button" id="close-modal">Cancel</button>
        </div>
      </form>
    </div>
  `;
  document.getElementById("close-modal").addEventListener("click", closeModal);
  document.getElementById("compose-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const message = document.getElementById("message").value.trim();
    if (!message) return;
    await api("/api/messages", {
      method: "POST",
      body: JSON.stringify({
        recipient_ids: document.getElementById("recipient").value,
        subject: document.getElementById("subject").value,
        message,
      }),
    });
    closeModal();
    toast("Message sent");
    state.messageFolder = "sent";
    await refreshDashboard();
    renderMessages();
  });
}

function renderChat() {
  chatRoot.innerHTML = `
    <button class="btn btn-primary chat-fab" id="chat-fab">Chat with AI</button>
    <section class="chat-panel ${state.chatOpen ? "open" : ""}" id="chat-panel">
      <header>
        <strong>Chat with AI</strong>
        <button class="btn btn-ghost" id="close-chat">Close</button>
      </header>
      <div class="chat-log" id="chat-log">
        ${state.chat.map((item) => `<div class="bubble ${item.role}">${escapeHtml(item.text)}</div>`).join("")}
      </div>
      <form class="composer" id="chat-form">
        <textarea id="chat-input" placeholder="Ask about your day plan or an assignment"></textarea>
        <button class="btn btn-primary" type="submit">Send</button>
      </form>
    </section>
  `;
  document.getElementById("chat-fab").addEventListener("click", () => toggleChat(!state.chatOpen));
  document.getElementById("close-chat").addEventListener("click", () => toggleChat(false));
  document.getElementById("chat-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = document.getElementById("chat-input");
    sendChat(input.value);
    input.value = "";
  });
  const log = document.getElementById("chat-log");
  if (log) log.scrollTop = log.scrollHeight;
}

function toggleChat(open) {
  state.chatOpen = open;
  renderChat();
}

async function sendChat(question) {
  const text = String(question || "").trim();
  if (!text) return;
  state.chat.push({ role: "user", text });
  state.chatOpen = true;
  renderChat();
  try {
    const data = await api("/api/assistant", {
      method: "POST",
      body: JSON.stringify({ question: text }),
    });
    state.chat.push({ role: "assistant", text: data.answer });
  } catch (error) {
    state.chat.push({ role: "assistant", text: error.message });
  }
  renderChat();
}

function fileKind(name) {
  const lower = String(name || "").toLowerCase();
  if (lower.endsWith(".doc") || lower.endsWith(".docx")) return "Word";
  if (lower.endsWith(".xls") || lower.endsWith(".xlsx")) return "Excel";
  if (lower.endsWith(".ppt") || lower.endsWith(".pptx")) return "PowerPoint";
  return "File";
}

async function connectMicrosoft() {
  if (state.session?.mode === "demo" && !state.microsoft.configured) {
    state.microsoft = await api("/api/microsoft/demo-connect", { method: "POST", body: "{}" });
    toast("Demo OneDrive connected");
    if (state.view === "settings") renderSettings();
    return;
  }
  if (!state.microsoft.configured) {
    toast("Save a Microsoft client ID in Settings first.");
    state.view = "settings";
    renderSettings();
    return;
  }
  const popup = window.open("/auth/microsoft/start", "microsoft-connect", "width=520,height=720");
  if (!popup) {
    window.location.href = "/auth/microsoft/start";
  }
}

async function loadOneDrive(folderId = "") {
  const data = await api(`/api/microsoft/files${folderId ? `?folderId=${encodeURIComponent(folderId)}` : ""}`);
  state.onedriveFolder = folderId;
  state.onedriveItems = data.items || [];
}

function renderOneDrivePicker() {
  const selectedIds = new Set(state.selectedDriveFiles.map((file) => file.id));
  modalRoot.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal picker-modal">
        <div class="card-head">
          <h2>OneDrive</h2>
          <button class="btn btn-ghost" type="button" id="close-modal">Close</button>
        </div>
        <p class="muted">${escapeHtml(state.microsoft.name || "Microsoft account")} · Word, Excel, PowerPoint, and other files</p>
        <div class="btn-row" style="margin-top:0">
          <button class="btn btn-secondary" type="button" id="drive-root">OneDrive</button>
          ${state.onedriveTrail.map((folder, index) => `<button class="btn btn-secondary" type="button" data-trail="${index}">${escapeHtml(folder.name)}</button>`).join("")}
        </div>
        <div class="drive-list">
          ${
            state.onedriveItems.length
              ? state.onedriveItems
                  .map((item) => {
                    if (item.folder) {
                      return `<button class="drive-row" type="button" data-folder="${escapeHtml(item.id)}" data-name="${escapeHtml(item.name)}"><strong>${escapeHtml(item.name)}</strong><span class="muted">Folder</span></button>`;
                    }
                    return `
                      <label class="drive-row">
                        <input type="checkbox" data-file="${escapeHtml(item.id)}" ${selectedIds.has(item.id) ? "checked" : ""} />
                        <span><strong>${escapeHtml(item.name)}</strong><small class="muted">${fileKind(item.name)}</small></span>
                      </label>`;
                  })
                  .join("")
              : `<div class="empty">This folder is empty.</div>`
          }
        </div>
        <div class="btn-row">
          <button class="btn btn-primary" type="button" id="use-drive-files">Use selected files</button>
        </div>
      </div>
    </div>
  `;

  document.getElementById("close-modal").addEventListener("click", closeModal);
  document.getElementById("drive-root").addEventListener("click", async () => {
    state.onedriveTrail = [];
    await loadOneDrive("");
    renderOneDrivePicker();
  });
  document.querySelectorAll("[data-trail]").forEach((button) => {
    button.addEventListener("click", async () => {
      const index = Number(button.dataset.trail);
      const folder = state.onedriveTrail[index];
      state.onedriveTrail = state.onedriveTrail.slice(0, index + 1);
      await loadOneDrive(folder.id);
      renderOneDrivePicker();
    });
  });
  document.querySelectorAll("[data-folder]").forEach((button) => {
    button.addEventListener("click", async () => {
      state.onedriveTrail.push({ id: button.dataset.folder, name: button.dataset.name });
      await loadOneDrive(button.dataset.folder);
      renderOneDrivePicker();
    });
  });
  document.querySelectorAll("[data-file]").forEach((input) => {
    input.addEventListener("change", () => {
      const item = state.onedriveItems.find((entry) => entry.id === input.dataset.file);
      if (!item) return;
      if (input.checked) {
        if (!state.selectedDriveFiles.some((file) => file.id === item.id)) state.selectedDriveFiles.push(item);
      } else {
        state.selectedDriveFiles = state.selectedDriveFiles.filter((file) => file.id !== item.id);
      }
    });
  });
  document.getElementById("use-drive-files").addEventListener("click", () => {
    closeModal();
    if (state.view === "assignment") renderAssignment();
  });
}

async function openOneDrivePicker() {
  if (!state.microsoft.connected) {
    await connectMicrosoft();
    const session = await api("/api/session");
    state.microsoft = session.microsoft || state.microsoft;
    if (!state.microsoft.connected) return;
  }
  state.onedriveTrail = [];
  await loadOneDrive("");
  renderOneDrivePicker();
}

function renderView() {
  if (!state.dashboard) return;
  if (state.view === "overview") renderOverview();
  if (state.view === "assignment") renderAssignment();
  if (state.view === "study") renderStudy();
  if (state.view === "calendar") renderCalendar();
  if (state.view === "grades") renderGrades();
  if (state.view === "messages") renderMessages();
  if (state.view === "settings") renderSettings();
  renderChat();
  checkReminders();
}

async function refreshDashboard() {
  state.dashboard = await api("/api/dashboard");
}

async function bootApp() {
  state.session = await api("/api/session");
  state.microsoft = state.session.microsoft || { connected: false };
  state.view = "overview";
  await refreshDashboard();
  renderView();
}

async function requestNotifications(showToast = true) {
  if (!("Notification" in window)) {
    if (showToast) toast("This browser does not support notifications");
    return;
  }
  if (isIos() && !isStandalone()) {
    if (showToast) toast("Add StudentShortcut to the Home Screen, then allow notifications.");
    return;
  }
  const permission = await Notification.requestPermission();
  if (showToast) toast(permission === "granted" ? "Notifications enabled" : "Notifications were not allowed");
}

function reminderKey(assignment, hours) {
  return `${assignment.section_id}:${assignment.id}:${assignment.due}:${hours}`;
}

function checkReminders() {
  if (!state.dashboard || !state.reminderSettings.enabled) return;
  const stack = document.getElementById("popup-stack");
  if (!stack) return;
  const open = state.dashboard.assignments.filter((item) => Number(item.completed) !== 1 && item.due);
  for (const assignment of open) {
    const hours = hoursUntil(assignment.due);
    if (hours == null || hours < 0) continue;
    const threshold = [...state.reminderSettings.hours].sort((a, b) => a - b).find((value) => hours <= value);
    if (!threshold) continue;
    const key = reminderKey(assignment, threshold);
    if (state.shownReminders.has(key)) continue;
    state.shownReminders.add(key);
    localStorage.setItem("ss.shownReminders", JSON.stringify([...state.shownReminders]));
    showDuePopup(assignment, hours);
    sendDueNotification(assignment, hours);
  }
}

function showDuePopup(assignment, hours) {
  const stack = document.getElementById("popup-stack");
  if (!stack) return;
  const popup = document.createElement("article");
  popup.className = "popup";
  const remaining = hours < 1 ? "less than an hour" : `${Math.ceil(hours)} hours`;
  popup.innerHTML = `
    <h3>Assignment due soon</h3>
    <p><strong>${escapeHtml(assignment.title)}</strong> is due in ${remaining}.</p>
    <div class="btn-row">
      <button class="btn btn-primary">Open assignment</button>
      <button class="btn btn-secondary">Dismiss</button>
    </div>
  `;
  popup.querySelector(".btn-primary").addEventListener("click", () => {
    popup.remove();
    openAssignment(assignment.section_id, assignment.id);
  });
  popup.querySelector(".btn-secondary").addEventListener("click", () => popup.remove());
  stack.appendChild(popup);
}

async function sendDueNotification(assignment, hours) {
  if (!state.reminderSettings.browser || !("Notification" in window) || Notification.permission !== "granted") return;
  const remaining = hours < 1 ? "less than an hour" : `${Math.ceil(hours)} hours`;
  const payload = {
    body: `${assignment.title} is due in ${remaining}.`,
    tag: reminderKey(assignment, Math.ceil(hours)),
  };
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration?.showNotification) {
      await registration.showNotification("Assignment due soon", payload);
      return;
    }
  } catch {
    // Fall back to the page Notification API when the service worker cannot show it.
  }
  new Notification("Assignment due soon", payload);
}

async function start() {
  window.addEventListener("message", async (event) => {
    if (event.origin !== window.location.origin || event.data?.type !== "microsoft-connected") return;
    const session = await api("/api/session");
    state.microsoft = session.microsoft || { connected: true };
    toast("Microsoft account connected");
    if (state.view === "settings") renderSettings();
  });
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }
  try {
    const session = await api("/api/session");
    if (session.authenticated) {
      await bootApp();
      return;
    }
  } catch {
    // Show the login screen if the session check fails.
  }
  renderLogin();
}

setInterval(() => {
  if (state.dashboard) checkReminders();
}, 30000);

start();
