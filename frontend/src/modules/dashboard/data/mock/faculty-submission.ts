export interface FacultyMember {
  id: string;
  name: string;
  initials: string;
  coursesAssigned: number;
  submissionPercentage: number;
}

export const DEFAULT_FACULTY: FacultyMember[] = [
  {
    id: "1",
    name: "Dr. R. Alcantara",
    initials: "RA",
    coursesAssigned: 4,
    submissionPercentage: 100,
  },
  {
    id: "2",
    name: "Prof. M. Cruz",
    initials: "MC",
    coursesAssigned: 3,
    submissionPercentage: 66,
  },
  {
    id: "3",
    name: "Prof. J. Santos",
    initials: "JS",
    coursesAssigned: 5,
    submissionPercentage: 40,
  },
  {
    id: "4",
    name: "Prof. A. David",
    initials: "AD",
    coursesAssigned: 2,
    submissionPercentage: 0,
  },
  {
    id: "5",
    name: "Prof. G. Lim",
    initials: "GL",
    coursesAssigned: 3,
    submissionPercentage: 100,
  },
];
