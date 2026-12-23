function parseDue(value) {
  if (!value) return null;
  const date = new Date(String(value).replace(" ", "T"));
  return Number.isNaN(date.getTime()) ? null : date;
}

function hoursUntil(date, now = new Date()) {
  return (date.getTime() - now.getTime()) / 36e5;
}

function formatWhen(date) {
  return date.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function incompleteAssignments(assignments) {
  return (assignments || []).filter((item) => Number(item.completed) !== 1);
}

function upcomingAssignments(assignments, now = new Date()) {
  return incompleteAssignments(assignments)
    .map((item) => ({ ...item, dueDate: parseDue(item.due) }))
    .filter((item) => item.dueDate)
    .sort((a, b) => a.dueDate - b.dueDate);
}

function todaysEvents(events, now = new Date()) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  return (events || [])
    .map((item) => ({ ...item, startDate: parseDue(item.start) }))
    .filter((item) => item.startDate && item.startDate >= start && item.startDate <= end)
    .sort((a, b) => a.startDate - b.startDate);
}

function unreadMessages(messages) {
  return (messages || []).filter((item) => item.message_status === "unread");
}

function atHour(now, hour, minute = 0) {
  const date = new Date(now);
  date.setHours(hour, minute, 0, 0);
  return date;
}

function buildTimeline({ assignments, events, messages, plan }) {
  const now = new Date();
  const items = [];

  for (const event of todaysEvents(events, now).filter((item) => item.type !== "assignment")) {
    const start = event.startDate;
    const end = parseDue(event.end) || new Date(start.getTime() + 45 * 60000);
    items.push({
      id: `event-${event.id}`,
      title: event.title,
      start: start.toISOString(),
      end: end.toISOString(),
      kind: "event",
    });
  }

  for (const assignment of upcomingAssignments(assignments, now)) {
    const due = assignment.dueDate;
    if (due.toDateString() !== now.toDateString() && due >= now) continue;
    if (due.toDateString() !== now.toDateString() && due < now) {
      items.push({
        id: `overdue-${assignment.id}`,
        title: `${assignment.title} (overdue)`,
        start: atHour(now, Math.max(now.getHours(), 8)).toISOString(),
        end: atHour(now, Math.max(now.getHours(), 8), 40).toISOString(),
        kind: "deadline",
        section_id: assignment.section_id,
        assignment_id: assignment.id,
      });
      continue;
    }
    items.push({
      id: `due-${assignment.id}`,
      title: `${assignment.title} due`,
      start: due.toISOString(),
      end: new Date(due.getTime() + 20 * 60000).toISOString(),
      kind: "deadline",
      section_id: assignment.section_id,
      assignment_id: assignment.id,
    });
  }

  const studyStart = now.getHours() < 16 ? atHour(now, 16, 0) : new Date(now.getTime() + 20 * 60000);
  if (plan?.focus) {
    items.push({
      id: "ai-focus",
      title: `Study: ${plan.focus.title}`,
      start: studyStart.toISOString(),
      end: new Date(studyStart.getTime() + 50 * 60000).toISOString(),
      kind: "plan",
    });
  }

  if (unreadMessages(messages).length) {
    const mailStart = new Date(studyStart.getTime() + 55 * 60000);
    items.push({
      id: "ai-mail",
      title: "Reply to unread messages",
      start: mailStart.toISOString(),
      end: new Date(mailStart.getTime() + 15 * 60000).toISOString(),
      kind: "plan",
    });
  }

  return items.sort((a, b) => new Date(a.start) - new Date(b.start));
}

function buildDayPlan({ assignments, events, messages, user }) {
  const now = new Date();
  const due = upcomingAssignments(assignments, now);
  const overdue = due.filter((item) => item.dueDate < now);
  const dueToday = due.filter((item) => hoursUntil(item.dueDate, now) <= 24 && item.dueDate >= now);
  const dueSoon = due.filter((item) => hoursUntil(item.dueDate, now) > 24 && hoursUntil(item.dueDate, now) <= 72);
  const today = todaysEvents(events, now);
  const unread = unreadMessages(messages);
  const name = user?.name_first || user?.name_display || "there";

  const blocks = [];
  const hour = now.getHours();

  if (overdue.length) {
    blocks.push({
      time: "Now",
      title: "Clear overdue work first",
      detail: overdue.map((item) => `${item.title} (${item.course_title})`).join("; "),
    });
  }

  if (dueToday.length) {
    blocks.push({
      time: hour < 15 ? "After school" : "This evening",
      title: "Finish work due in the next 24 hours",
      detail: dueToday
        .map((item) => `${item.title} · due ${formatWhen(item.dueDate)}`)
        .join("; "),
    });
  }

  for (const event of today.filter((item) => item.type === "event" && item.startDate >= now)) {
    blocks.push({
      time: event.startDate.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }),
      title: event.title,
      detail: event.description || "Scheduled event",
    });
  }

  if (unread.length) {
    blocks.push({
      time: "10 min",
      title: "Read unread Schoology messages",
      detail: unread.map((item) => item.subject).join("; "),
    });
  }

  if (dueSoon.length) {
    blocks.push({
      time: "Later today",
      title: "Start work due in the next 3 days",
      detail: dueSoon
        .slice(0, 3)
        .map((item) => `${item.title} · due ${formatWhen(item.dueDate)}`)
        .join("; "),
    });
  }

  if (!blocks.length) {
    blocks.push({
      time: "Today",
      title: "You are caught up",
      detail: "No urgent assignments, events, or unread messages. Use the time to review notes or get ahead.",
    });
  }

  const summaryParts = [];
  if (overdue.length) summaryParts.push(`${overdue.length} overdue assignment${overdue.length === 1 ? "" : "s"}`);
  if (dueToday.length) summaryParts.push(`${dueToday.length} due in the next 24 hours`);
  if (unread.length) summaryParts.push(`${unread.length} unread message${unread.length === 1 ? "" : "s"}`);
  if (today.filter((item) => item.type === "event").length) {
    summaryParts.push(`${today.filter((item) => item.type === "event").length} event${today.filter((item) => item.type === "event").length === 1 ? "" : "s"} today`);
  }

  return {
    greeting: `Hi ${name}. Here is a plan for the rest of your day.`,
    summary: summaryParts.length ? summaryParts.join(" · ") : "Your schedule looks light right now.",
    blocks,
    focus: overdue[0] || dueToday[0] || dueSoon[0] || null,
  };
}

function answerLocally(question, context) {
  const q = String(question || "").toLowerCase();
  const plan = buildDayPlan(context);
  const due = upcomingAssignments(context.assignments);
  const unread = unreadMessages(context.messages);
  const events = (context.events || [])
    .map((item) => ({ ...item, startDate: parseDue(item.start) }))
    .filter((item) => item.startDate)
    .sort((a, b) => a.startDate - b.startDate);

  if (!q.trim()) {
    return "Ask me to plan your day, list what is due, summarize messages, or help you decide what to work on first.";
  }

  if (/(plan|schedule|today|day)/.test(q)) {
    const lines = [plan.greeting, plan.summary, ""];
    for (const block of plan.blocks) {
      lines.push(`${block.time}: ${block.title}`);
      lines.push(block.detail);
      lines.push("");
    }
    return lines.join("\n").trim();
  }

  if (/(due|assignment|homework|submit|deadline)/.test(q)) {
    if (!due.length) return "You have no open assignments with due dates right now.";
    return due
      .slice(0, 8)
      .map((item) => `• ${item.title} (${item.course_title}) — due ${formatWhen(item.dueDate)}`)
      .join("\n");
  }

  if (/(message|inbox|teacher|email)/.test(q)) {
    if (!unread.length) return "Your Schoology inbox has no unread messages.";
    return unread
      .map((item) => `• ${item.subject}${item.author_name ? ` from ${item.author_name}` : ""}`)
      .join("\n");
  }

  if (/(event|calendar|rehearsal|meeting)/.test(q)) {
    const upcoming = events.filter((item) => item.startDate >= new Date()).slice(0, 8);
    if (!upcoming.length) return "No upcoming events are on your Schoology calendar.";
    return upcoming
      .map((item) => `• ${item.title} — ${formatWhen(item.startDate)}`)
      .join("\n");
  }

  if (/(first|priorit|start|focus|what should)/.test(q)) {
    if (!plan.focus) return "Nothing urgent is waiting. Review notes or get ahead on later assignments.";
    return `Start with ${plan.focus.title} for ${plan.focus.course_title}. It is due ${formatWhen(plan.focus.dueDate)}. After that, check unread messages and any events later today.`;
  }

  if (/(study|help|explain|how do i|question)/.test(q)) {
    return [
      "I can help you plan around Schoology work right now.",
      "For deeper tutoring on a specific topic, add an AI API key in Settings.",
      plan.focus
        ? `If you want a study target, work on ${plan.focus.title} first.`
        : "You are caught up, so this is a good time to review.",
    ].join(" ");
  }

  return [
    plan.summary,
    plan.focus ? `The most urgent item is ${plan.focus.title}.` : "You look caught up.",
    "Ask me to plan your day, list due assignments, summarize messages, or show upcoming events.",
  ].join(" ");
}

async function answerWithModel({ question, context, apiKey, baseUrl, model }) {
  const plan = buildDayPlan(context);
  const due = upcomingAssignments(context.assignments).slice(0, 12).map((item) => ({
    title: item.title,
    course: item.course_title,
    due: item.due,
    completed: item.completed,
  }));
  const events = (context.events || []).slice(0, 12).map((item) => ({
    title: item.title,
    start: item.start,
    type: item.type,
  }));
  const messages = unreadMessages(context.messages).slice(0, 8).map((item) => ({
    subject: item.subject,
    from: item.author_name,
  }));

  const response = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0.4,
      messages: [
        {
          role: "system",
          content:
            "You are StudentShortcut, a helpful school assistant. Use the student's Schoology data to plan their day, prioritize work, and answer questions. Be concise, practical, and encouraging. Do not invent assignments that are not in the data.",
        },
        {
          role: "system",
          content: JSON.stringify({
            student: context.user?.name_display,
            plan,
            assignments: due,
            events,
            unreadMessages: messages,
          }),
        },
        { role: "user", content: question },
      ],
    }),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error?.message || "The AI provider rejected the request.");
  }
  return data?.choices?.[0]?.message?.content?.trim() || "I could not generate a response.";
}

module.exports = {
  parseDue,
  hoursUntil,
  buildDayPlan,
  buildTimeline,
  answerLocally,
  answerWithModel,
};
