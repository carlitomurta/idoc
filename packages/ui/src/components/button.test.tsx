import { expect, test } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Button } from "./button";
test("link buttons keep native download semantics", () => {
  expect(
    renderToStaticMarkup(
      <Button asChild>
        <a download="copy.pdf" href="blob:local">
          Download
        </a>
      </Button>,
    ),
  ).toContain('download="copy.pdf"');
});
