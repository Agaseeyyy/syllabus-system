interface DonutChartProps {
  percentage: number;
  size?: number;
}

export function DonutChart({ percentage, size = 180 }: DonutChartProps) {
  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percentage / 100) * circumference;

  return (
    <div className="relative flex items-center justify-center">
      <svg
        width={size}
        height={size}
        viewBox="0 0 160 160"
        className="-rotate-90"
        aria-hidden
      >
        <circle
          cx="80"
          cy="80"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="14"
          className="text-muted/40"
        />
        <circle
          cx="80"
          cy="80"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="14"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="text-primary transition-all duration-700 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-4xl font-bold text-foreground leading-none">
          {percentage}%
        </span>
        <span className="text-[10px] font-medium text-muted-foreground tracking-widest mt-1 uppercase">
          Compliant
        </span>
      </div>
    </div>
  );
}
