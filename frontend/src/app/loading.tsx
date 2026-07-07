import { Spinner } from "@/shared/components/ui/spinner";

export default function Loading() {
  return (
    <div className="fixed inset-0 min-h-screen z-50 flex flex-col items-center justify-center bg-background">
      <div className="w-full max-w-md space-y-4 px-6">
        <div className="text-center text-3xl font-bold">
          Welcome to Syllabus<span className="text-primary">Pilot</span>
        </div>
        <Spinner className="mx-auto size-8" />
        <p className="text-center text-base text-muted-foreground">
          Loading please wait...
        </p>
      </div>
    </div>
  );
}
