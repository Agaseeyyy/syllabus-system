import { Button } from "@/shared/components/ui/button";
import Link from "next/link";
import { redirect } from "next/navigation";

export default function Home() {
  redirect("/login");
  return (
    <div className="flex flex-col items-center justify-center min-h-[80vh] gap-4 p-8">
      <h2 className="text-3xl font-bold tracking-tight">
        Welcome to the <span className="text-primary">Syllabus System</span>
      </h2>
      <p className="text-center max-w-md">
        Manage and organize your course syllabi in one place.
      </p>
      <div className="flex gap-2">
        <Button variant="default">
          <Link href="/instructors/dashboard">Get Started</Link>
        </Button>
        {/*<Button variant="outline">Learn More</Button>*/}
      </div>
    </div>
  );
}
