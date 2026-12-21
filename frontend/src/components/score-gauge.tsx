/** Half-circle dial for a score out of 10. */
export function ScoreGauge({ score }: { score: number }) {
  const share = Math.min(Math.max(score / 10, 0), 1);
  const length = Math.PI * 80;
  return (
    <div className="relative mx-auto w-full max-w-64">
      <svg
        viewBox="0 0 200 110"
        className="w-full"
        role="img"
        aria-label={`Score ${score} out of 10`}
      >
        <path
          d="M 20 100 A 80 80 0 0 1 180 100"
          fill="none"
          strokeWidth="18"
          strokeLinecap="round"
          className="stroke-design-ink"
          opacity="0.2"
        />
        <path
          d="M 20 100 A 80 80 0 0 1 180 100"
          fill="none"
          strokeWidth="14"
          strokeLinecap="round"
          className="stroke-secondary"
        />
        <path
          d="M 20 100 A 80 80 0 0 1 180 100"
          fill="none"
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={`${share * length} ${length}`}
          className="stroke-design-lime"
        />
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center">
        <p className="font-display text-5xl font-semibold leading-none" data-testid="score">
          {score.toFixed(2)}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">out of 10</p>
      </div>
    </div>
  );
}
