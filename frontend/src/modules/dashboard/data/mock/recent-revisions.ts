import type { SyllabusRevision } from "../../components/recent-revisions-table/columns";

export const DEFAULT_REVISIONS: SyllabusRevision[] = [
  {
    id: "1",
    course: "CS 401 - Software Engineering 2",
    faculty: "Dr. R. Alcantara",
    lastModified: "2 hours ago",
    status: "Pending Review",
    actionLabel: "Review",
    actionHref: "/program-chair/review-queue",
  },
  {
    id: "2",
    course: "IT 102 - Computer Programming 1",
    faculty: "Prof. M. Cruz",
    lastModified: "Yesterday",
    status: "Revision Req.",
    actionLabel: "Details",
    actionHref: "/program-chair/review-queue",
  },
  {
    id: "3",
    course: "CS 101 - Intro to Computing",
    faculty: "Prof. J. Santos",
    lastModified: "Oct 24, 2023",
    status: "Approved",
    actionLabel: "View",
    actionHref: "/program-chair/repository",
  },
  {
    id: "4",
    course: "IT 201 - Data Structures",
    faculty: "Prof. G. Lim",
    lastModified: "3 days ago",
    status: "Pending Review",
    actionLabel: "Review",
    actionHref: "/program-chair/review-queue",
  },
  {
    id: "5",
    course: "CS 301 - Algorithms",
    faculty: "Dr. R. Alcantara",
    lastModified: "1 week ago",
    status: "Approved",
    actionLabel: "View",
    actionHref: "/program-chair/repository",
  },
];
