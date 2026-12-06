// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Trans } from "./index";

describe("Trans with a file name", () => {
  it("shows a file name with tag-like text literally", () => {
    const name = "<b>q3</b> & <name/>.pdf";
    const { container } = render(
      <Trans
        i18nKey="toolPages.compare.intro"
        components={{ name: <span data-testid="n">{name}</span> }}
      />,
    );
    expect(container.querySelector("[data-testid=n]")?.textContent).toBe(name);
    expect(container.textContent).toContain("with a second PDF");
  });
});
