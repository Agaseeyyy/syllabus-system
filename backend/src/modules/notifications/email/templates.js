"use strict";

// Plain-text copy for both in-app notifications and Gmail emails. Pure
// builders only; no DB or transport access here.

const APP_NAME = "SAM";
// Acronym + expansion: first-time recipients only know the OAuth consent
// screen name ("CSPC Syllabus Assistant Manager"), so the footer introduces
// the nickname instead of assuming it.
const APP_FULL_NAME = "Syllabus Assistant Manager";

function courseLabel(syllabus) {
  const course = syllabus.courses;
  if (!course) return "a course";
  return `${course.courseCode} (${course.title})`;
}

/**
 * @param {string} type  NotificationType value
 * @param {object} ctx   { actorName, syllabus, note }
 * @returns {{ title: string, body: string }}
 */
function buildNotificationContent(type, { actorName, syllabus, note }) {
  const { semester, academicYear } = syllabus;
  const term = `${semester} · ${academicYear}`;
  const label = courseLabel(syllabus);

  switch (type) {
    case "SYLLABUS_SUBMITTED":
      return {
        title: `${actorName} submitted a syllabus for review`,
        body: `${actorName} submitted the syllabus for ${label} (${term}). Open the app to review it.`,
      };
    case "SYLLABUS_APPROVED":
      return {
        title: `Your syllabus was approved`,
        body: `${actorName} approved the syllabus for ${label} (${term}).`,
      };
    case "SYLLABUS_REVISION_REQUESTED":
      return {
        title: `Revisions requested on your syllabus`,
        body: `${actorName} requested revisions on the syllabus for ${label} (${term}).${note ? `\n\nNotes:\n${note}` : ""}`,
      };
    case "SYLLABUS_RETURNED":
      return {
        title: `Your checked syllabus was returned for correction`,
        body: `${actorName} returned the syllabus for ${label} (${term}) after the format check.${note ? `\n\nNotes:\n${note}` : ""}`,
      };
    default:
      throw new Error(`Unknown notification type: ${type}`);
  }
}

/**
 * Copy for the courses-module assignment event. Different ctx from the
 * syllabus matrix (a placement, not a syllabus), so its own builder.
 */
function buildCourseAssignedContent({ actorName, courseLabel, curriculumName, semester }) {
  const curriculum = curriculumName ? `, ${curriculumName}` : "";
  const term = semester ? ` (${semester})` : "";
  return {
    title: `${actorName} assigned you to ${courseLabel}`,
    body:
      `You are now an instructor for ${courseLabel}${curriculum}${term}. ` +
      "Open the app to start creating its syllabus.",
  };
}

/**
 * Copy for the courses-module approval events. `kind` is the English noun
 * ("course" / "curriculum"), so one pair of builders serves both entities.
 */
function buildApprovalPendingContent({ actorName, kind, entityLabel }) {
  return {
    title: `${actorName} submitted a new ${kind} for approval`,
    body: `${actorName} created ${entityLabel}, which is awaiting PC approval. Open the app to review it.`,
  };
}

function buildApprovalDecidedContent({ actorName, kind, entityLabel }) {
  return {
    title: `Your ${kind} was approved`,
    body: `${actorName} approved ${entityLabel}. It is now available to the program.`,
  };
}

/**
 * Copy for the assignment-request events. A request is addressed to a
 * placement, not to a whole course, so the builders name the placement and the
 * person asking. `kind` is the AssignmentRequestKind value: "SELF_JOIN" |
 * "ADD_INSTRUCTOR".
 */
function buildAssignmentRequestedContent({ actorName, kind, courseLabel, placementName }) {
  const place = placementName ? ` (${placementName})` : "";
  if (kind === "ADD_INSTRUCTOR") {
    return {
      title: `${actorName} requested an instructor be added to ${courseLabel}`,
      body: `${actorName} asked to add an instructor to ${courseLabel}${place}. Open the app to approve or reject it.`,
    };
  }
  return {
    title: `${actorName} asked to join ${courseLabel}`,
    body: `${actorName} asked to join the teaching roster for ${courseLabel}${place}. Open the app to approve or reject it.`,
  };
}

function buildAssignmentResolvedContent({ actorName, approved, kind, courseLabel, placementName }) {
  const place = placementName ? ` (${placementName})` : "";
  const outcome = approved ? "approved" : "rejected";
  const asked =
    kind === "ADD_INSTRUCTOR"
      ? `Your request to add an instructor to ${courseLabel}`
      : `Your request to join ${courseLabel}`;
  return {
    title: `${asked} was ${outcome}`,
    body: `${actorName} ${outcome} your assignment request for ${courseLabel}${place}.`,
  };
}

function buildEmailText({ title, body, frontendUrl }) {
  return [
    `${title}`,
    "",
    body,
    "",
    `Open the app: ${frontendUrl}`,
    "",
    `-- ${APP_NAME} · ${APP_FULL_NAME}`,
  ].join("\n");
}

module.exports = {
  buildNotificationContent,
  buildCourseAssignedContent,
  buildApprovalPendingContent,
  buildApprovalDecidedContent,
  buildAssignmentRequestedContent,
  buildAssignmentResolvedContent,
  buildEmailText,
};
