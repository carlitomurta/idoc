import { forwardMetric } from "../metrics";

export function POST(request: Request) {
  return forwardMetric(request, "events");
}
