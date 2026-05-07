export type InstructorCourse = {
  id: string;
  courseCode: string;
  title: string;
  units: number;
  classes: { type: string; hours: number }[];
  programs: { id: string; name: string }[];
};

export type ProgramOption = {
  id: string;
  name: string;
};
