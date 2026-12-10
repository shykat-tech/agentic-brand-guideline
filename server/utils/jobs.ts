export type Job = {
  status: "running" | "done" | "failed" | "cancelled";
  step: string;
  error: string | null;
  startedAt: string;
  /** False once the kit files are being written, so a cancel can't leave a half-written kit. */
  cancellable: boolean;
};

/** Generation jobs by kit slug. In memory: lost when the server restarts. */
export const jobs = new Map<string, Job>();

/** Abort handles for running jobs. Kept apart from Job, which is sent to the page. */
export const jobAborts = new Map<string, AbortController>();
