function letterFromPercent(percent) {
  if (percent == null || Number.isNaN(percent)) return "—";
  if (percent >= 93) return "A";
  if (percent >= 90) return "A-";
  if (percent >= 87) return "B+";
  if (percent >= 83) return "B";
  if (percent >= 80) return "B-";
  if (percent >= 77) return "C+";
  if (percent >= 73) return "C";
  if (percent >= 70) return "C-";
  if (percent >= 67) return "D+";
  if (percent >= 63) return "D";
  if (percent >= 60) return "D-";
  return "F";
}

function gpaFromPercent(percent) {
  if (percent == null || Number.isNaN(percent)) return null;
  if (percent >= 93) return 4.0;
  if (percent >= 90) return 3.7;
  if (percent >= 87) return 3.3;
  if (percent >= 83) return 3.0;
  if (percent >= 80) return 2.7;
  if (percent >= 77) return 2.3;
  if (percent >= 73) return 2.0;
  if (percent >= 70) return 1.7;
  if (percent >= 67) return 1.3;
  if (percent >= 63) return 1.0;
  if (percent >= 60) return 0.7;
  return 0.0;
}

function colorFromPercent(percent) {
  if (percent == null || Number.isNaN(percent)) return "#8a7a7c";
  if (percent >= 90) return "#2f7d57";
  if (percent >= 80) return "#3b6ea5";
  if (percent >= 70) return "#c4842a";
  return "#b4232e";
}

function summarizeCourseGrades(course, assignmentGrades) {
  const scored = (assignmentGrades || []).filter((item) => item.percent != null);
  const percent = scored.length
    ? scored.reduce((sum, item) => sum + item.percent, 0) / scored.length
    : course.grade_percent ?? null;
  const previous = course.previous_percent ?? (scored.length > 1 ? scored[0].percent : percent);
  const letter = letterFromPercent(percent);
  return {
    id: String(course.id),
    course_title: course.course_title,
    section_title: course.section_title || "",
    course_code: course.course_code || "",
    percent: percent == null ? null : Math.round(percent * 10) / 10,
    previous_percent: previous == null ? null : Math.round(previous * 10) / 10,
    letter,
    gpa: gpaFromPercent(percent),
    color: colorFromPercent(percent),
    declining: previous != null && percent != null && percent < previous - 0.4,
    assignments: scored,
  };
}

function overallFromCourses(courses) {
  const scored = (courses || []).filter((course) => course.percent != null);
  if (!scored.length) {
    return { percent: null, letter: "—", gpa: null };
  }
  const percent = scored.reduce((sum, course) => sum + course.percent, 0) / scored.length;
  const gpa = scored.reduce((sum, course) => sum + (course.gpa || 0), 0) / scored.length;
  return {
    percent: Math.round(percent * 10) / 10,
    letter: letterFromPercent(percent),
    gpa: Math.round(gpa * 100) / 100,
  };
}

module.exports = {
  letterFromPercent,
  gpaFromPercent,
  colorFromPercent,
  summarizeCourseGrades,
  overallFromCourses,
};
