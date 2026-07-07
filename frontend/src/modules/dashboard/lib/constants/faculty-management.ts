export type FacultyMember = {
  id: string;
  initials: string;
  name: string;
  email: string;
  role: string;
  assignedCourses: string[];
  hiddenCourseCount?: number;
  completedCourses: number;
  totalCourses: number;
  progress: number;
};

export const FACULTY_MEMBERS: FacultyMember[] = [
  {
    id: "1",
    initials: "RA",
    name: "Dr. R. Alcantara",
    email: "ralcantara@cspc.edu.ph",
    role: "Full-time Professor",
    assignedCourses: ["CS 401", "CS 402"],
    hiddenCourseCount: 2,
    completedCourses: 4,
    totalCourses: 4,
    progress: 100,
  },
  {
    id: "2",
    initials: "MC",
    name: "Prof. M. Cruz",
    email: "mcruz@cspc.edu.ph",
    role: "Associate Professor",
    assignedCourses: ["IT 102", "IT 103"],
    completedCourses: 2,
    totalCourses: 3,
    progress: 66,
  },
  {
    id: "3",
    initials: "JS",
    name: "Prof. J. Santos",
    email: "jsantos@cspc.edu.ph",
    role: "Instructor I",
    assignedCourses: ["CS 101"],
    hiddenCourseCount: 4,
    completedCourses: 2,
    totalCourses: 5,
    progress: 40,
  },
  {
    id: "4",
    initials: "AD",
    name: "Prof. A. David",
    email: "adavid@cspc.edu.ph",
    role: "Visiting Lecturer",
    assignedCourses: ["CS 305", "CS 306"],
    completedCourses: 0,
    totalCourses: 2,
    progress: 0,
  },
  {
    id: "5",
    initials: "GL",
    name: "Prof. G. Lim",
    email: "glim@cspc.edu.ph",
    role: "Assistant Professor",
    assignedCourses: ["IT 301", "IT 302", "IT 303"],
    completedCourses: 3,
    totalCourses: 3,
    progress: 100,
  },
];
