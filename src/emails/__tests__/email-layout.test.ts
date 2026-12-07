import { render, Text } from "@react-email/components";
import { createElement } from "react";
import { describe, expect, it } from "vitest";

import { EmailLayout } from "@/emails/components/email-layout";

/** Gmail drops the attributes of <html> and <body>, so RTL there alone is lost. */
function asGmailShowsIt(html: string): string {
  return html.replace(/<html[^>]*>/, "<html>").replace(/<body[^>]*>/, "<body>");
}

describe("EmailLayout", () => {
  it("keeps the content right-to-left after Gmail strips <html> and <body>", async () => {
    // children arrive as the third argument; the cast only satisfies the props type.
    const props = { preview: "p" } as Parameters<typeof EmailLayout>[0];
    const email = createElement(EmailLayout, props, createElement(Text, null, "שלום, עולם."));
    const html = asGmailShowsIt(await render(email));
    const body = html.slice(html.indexOf("<body>"));
    expect(body).toMatch(/dir="rtl"/);
    expect(body).toMatch(/direction:\s*rtl/);
  });
});
