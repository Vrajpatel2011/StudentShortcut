function pad(value) {
  return String(value).padStart(2, "0");
}

function formatSchoologyDate(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:00`;
}

function hoursFromNow(hours) {
  return formatSchoologyDate(new Date(Date.now() + hours * 60 * 60 * 1000));
}

function daysFromNow(days, hour = 23, minute = 59) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hour, minute, 0, 0);
  return formatSchoologyDate(date);
}

function unixHoursFromNow(hours) {
  return Math.floor((Date.now() + hours * 60 * 60 * 1000) / 1000);
}

function createDemoStore() {
  return {
    user: {
      uid: "1001",
      id: "1001",
      name_display: "Vraj Patel",
      name_first: "Vraj",
      name_last: "Patel",
      primary_email: "vraj@school.edu",
      picture_url: "",
      role_id: "student",
    },
    courses: [
      {
        id: "501",
        course_title: "AP English Literature",
        section_title: "Period 2",
        course_code: "ENG-401",
        grade_percent: 91.2,
        previous_percent: 93.8,
      },
      {
        id: "502",
        course_title: "Honors Chemistry",
        section_title: "Period 4",
        course_code: "CHEM-220",
        grade_percent: 84.0,
        previous_percent: 86.5,
      },
      {
        id: "503",
        course_title: "Algebra II",
        section_title: "Period 6",
        course_code: "MATH-210",
        grade_percent: 88.5,
        previous_percent: 88.1,
      },
      {
        id: "504",
        course_title: "World History",
        section_title: "Period 1",
        course_code: "HIST-110",
        grade_percent: 95.0,
        previous_percent: 94.6,
      },
    ],
    assignments: [
      {
        id: "9001",
        section_id: "501",
        course_title: "AP English Literature",
        title: "Hamlet Act III close reading",
        description: "Write a 2-page analysis of Hamlet's 'To be or not to be' soliloquy. Submit a typed document or paste your response.",
        due: hoursFromNow(0.6),
        max_points: 50,
        allow_dropbox: 1,
        completed: 0,
        grade_item_id: "9001",
        type: "assignment",
      },
      {
        id: "9002",
        section_id: "502",
        course_title: "Honors Chemistry",
        title: "Lab report: titration",
        description: "Upload your titration lab report with data tables, calculations, and a short conclusion.",
        due: hoursFromNow(5),
        max_points: 40,
        allow_dropbox: 1,
        completed: 0,
        grade_item_id: "9002",
        type: "assignment",
      },
      {
        id: "9003",
        section_id: "503",
        course_title: "Algebra II",
        title: "Quadratic functions problem set",
        description: "Complete problems 1-18. Show all work.",
        due: daysFromNow(1, 8, 0),
        max_points: 30,
        allow_dropbox: 1,
        completed: 0,
        grade_item_id: "9003",
        type: "assignment",
      },
      {
        id: "9004",
        section_id: "504",
        course_title: "World History",
        title: "Industrial Revolution timeline",
        description: "Create a timeline of 12 key events with a one-sentence explanation for each.",
        due: daysFromNow(3, 23, 59),
        max_points: 25,
        allow_dropbox: 1,
        completed: 0,
        grade_item_id: "9004",
        type: "assignment",
      },
      {
        id: "9005",
        section_id: "501",
        course_title: "AP English Literature",
        title: "Vocabulary quiz 6",
        description: "Study list 6. Quiz opens in class.",
        due: daysFromNow(2, 10, 15),
        max_points: 20,
        allow_dropbox: 0,
        completed: 0,
        grade_item_id: "9005",
        type: "assignment",
      },
      {
        id: "9006",
        section_id: "502",
        course_title: "Honors Chemistry",
        title: "Periodic trends worksheet",
        description: "Already submitted.",
        due: daysFromNow(-1, 23, 59),
        max_points: 15,
        allow_dropbox: 1,
        completed: 1,
        grade_item_id: "9006",
        type: "assignment",
      },
      {
        id: "9007",
        section_id: "502",
        course_title: "Honors Chemistry",
        title: "Pre-lab questions: acids and bases",
        description: "Answer the five pre-lab questions before the titration write-up. Show formulas and units.",
        due: hoursFromNow(-5),
        max_points: 10,
        allow_dropbox: 1,
        completed: 0,
        grade_item_id: "9007",
        type: "assignment",
      },
    ],
    comments: {
      "501:9001": [
        {
          id: "c1",
          uid: "2101",
          author_name: "Ms. Alvarez",
          comment: "Focus on Hamlet's fear of the afterlife, not just the plot.",
          created: unixHoursFromNow(-6),
        },
      ],
    },
    events: [
      {
        id: "7001",
        title: "Chemistry office hours",
        description: "Bring titration questions.",
        start: hoursFromNow(2),
        end: hoursFromNow(3),
        all_day: 0,
        type: "event",
        realm: "section",
        section_id: "502",
      },
      {
        id: "7002",
        title: "Hamlet Act III close reading",
        description: "Assignment due",
        start: hoursFromNow(0.6),
        all_day: 0,
        type: "assignment",
        realm: "section",
        section_id: "501",
      },
      {
        id: "7003",
        title: "Winter concert rehearsal",
        description: "Auditorium. Arrive 10 minutes early.",
        start: daysFromNow(1, 15, 30),
        end: daysFromNow(1, 17, 0),
        all_day: 0,
        type: "event",
        realm: "school",
      },
      {
        id: "7004",
        title: "Algebra II quiz review",
        description: "Optional review session in room 214.",
        start: daysFromNow(0, 16, 0),
        end: daysFromNow(0, 16, 45),
        all_day: 0,
        type: "event",
        realm: "section",
        section_id: "503",
      },
      {
        id: "7005",
        title: "Lab report: titration",
        description: "Assignment due",
        start: hoursFromNow(5),
        all_day: 0,
        type: "assignment",
        realm: "section",
        section_id: "502",
      },
    ],
    inbox: [
      {
        id: "3001",
        subject: "Reminder: Hamlet essay due tonight",
        recipient_ids: "1001",
        last_updated: unixHoursFromNow(-1),
        author_id: "2101",
        author_name: "Ms. Alvarez",
        message_status: "unread",
        message: "Please submit your Hamlet close reading before the deadline tonight. If you need an extension, message me before 6 PM.",
      },
      {
        id: "3002",
        subject: "Lab groups for Thursday",
        recipient_ids: "1001",
        last_updated: unixHoursFromNow(-8),
        author_id: "2102",
        author_name: "Mr. Chen",
        message_status: "unread",
        message: "You are paired with Jordan for Thursday's lab. Review the titration procedure before class.",
      },
      {
        id: "3003",
        subject: "Quiz review moved to 4:00",
        recipient_ids: "1001",
        last_updated: unixHoursFromNow(-26),
        author_id: "2103",
        author_name: "Coach Bennett",
        message_status: "read",
        message: "Algebra review is still on today, just starting at 4:00 instead of 3:30.",
      },
    ],
    sent: [
      {
        id: "3101",
        subject: "Question about problem 12",
        recipient_ids: "2103",
        last_updated: unixHoursFromNow(-20),
        author_id: "1001",
        author_name: "Vraj Patel",
        message_status: "read",
        message: "Hi, I am stuck on problem 12 from the quadratic set. Can I stop by after school?",
      },
    ],
    recipients: [
      { id: "2101", name: "Ms. Alvarez", school: "StudentShortcut High" },
      { id: "2102", name: "Mr. Chen", school: "StudentShortcut High" },
      { id: "2103", name: "Coach Bennett", school: "StudentShortcut High" },
      { id: "2104", name: "Jordan Lee", school: "StudentShortcut High" },
    ],
    submissions: {},
    nextMessageId: 3200,
    nextCommentId: 50,
    onedrive: {
      root: [
        { id: "folder-docs", name: "Documents", folder: true, size: 0 },
        { id: "folder-class", name: "Classwork", folder: true, size: 0 },
        { id: "file-notes", name: "Study notes.docx", folder: false, size: 18432, mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
      ],
      "folder-docs": [
        { id: "file-hamlet", name: "Hamlet close reading.docx", folder: false, size: 24680, mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
        { id: "file-lab", name: "Titration lab report.docx", folder: false, size: 31200, mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
        { id: "file-prelab", name: "Acids and bases pre-lab.docx", folder: false, size: 12800, mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
      ],
      "folder-class": [
        { id: "file-quad", name: "Quadratic homework.xlsx", folder: false, size: 22110, mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
        { id: "file-history", name: "Industrial Revolution.pptx", folder: false, size: 54002, mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation" },
      ],
    },
  };
}

module.exports = { createDemoStore, formatSchoologyDate };
