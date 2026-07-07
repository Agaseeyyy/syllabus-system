import { Button } from "@/shared/components/ui/button";

type HomePageProps = {
  data: {
    message?: string;
  };
};

export default function HomePage({ data }: HomePageProps) {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 p-8">
      <h2 className="text-3xl font-bold tracking-tight">
        {data.message ?? "Welcome to the Syllabus System"}
      </h2>
      <p className="text-slate-500 text-center max-w-md">
        Manage and organize your course syllabi in one place.
      </p>
      <div className="flex gap-2">
        <Button>Get Started</Button>
        <Button variant="outline">Learn More</Button>
      </div>
    </div>
  );
}
