import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { DeferredSelect } from "@/components/deferred-select";

describe("DeferredSelect", () => {
  it("shows the closed select without building its options", () => {
    const children = vi.fn(() => "options");
    const html = renderToStaticMarkup(
      createElement(DeferredSelect, {
        placeholder: "בחר ספק מהרשימה",
        triggerClassName: "w-[180px]",
        onValueChange: vi.fn(),
        children,
      })
    );
    expect(html).toContain('role="combobox"');
    expect(html).toContain("בחר ספק מהרשימה");
    expect(html).toContain("w-[180px]");
    expect(children).not.toHaveBeenCalled();
  });
});
