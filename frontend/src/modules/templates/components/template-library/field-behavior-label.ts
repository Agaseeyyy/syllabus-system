type ValueSource = "template" | "program" | "course" | "grading" | "calendar" | "choice" | "user";

export function getFieldBehaviorLabel(valueSource: ValueSource) {
  switch (valueSource) {
    case "program":
    case "course":
    case "grading":
    case "calendar":
      return "Auto-filled";
    case "choice":
      return "Choice list";
    case "template":
      return "Template text";
    case "user":
      return "Instructor input";
  }
}
