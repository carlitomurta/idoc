import { forwardMetric } from "../metrics";

export function GET(request: Request) {
  return forwardMetric(request, "count");
}
