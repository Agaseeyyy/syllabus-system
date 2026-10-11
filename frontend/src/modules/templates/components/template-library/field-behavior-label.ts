type ValueSource = "template" | "program" | "course" | "grading" | "choice" | "user";

export function getFieldBehaviorLabel(valueSource: ValueSource) {
  switch (valueSource) {
    case "program":
    case "course":
    case "grading":
      return "Auto-filled";
    case "choice":
      return "Choice list";
    case "template":
      return "Template text";
    case "user":
      return "Instructor input";
  }
}
