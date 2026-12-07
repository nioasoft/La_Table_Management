import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  applyReportParams,
  buildReportBody,
  classifyReportReply,
  reportParam,
  toReportDate,
} from "@/lib/hconnect-reports";

const params = [
  { p_name: "__MUSTACH_P0__", id: "0", type: "long", defVal: "100" },
  { p_name: "__MUSTACH_P4__", id: "2", type: "date", defVal: "01/01/2026" },
];
const creds = { token: "tok", station: "st-1", passportId: "pp-1" };

describe("report parameters", () => {
  it("names parameters the way Hashavshevet does and formats dates MM/DD/YYYY", () => {
    expect(reportParam(4)).toBe("__MUSTACH_P4__");
    expect(toReportDate("2026-10-31")).toBe("10/31/2026");
  });

  it("changes only defVal, by p_name", () => {
    const out = applyReportParams(params, { [reportParam(0)]: "102" });
    expect(out[0]).toEqual({ ...params[0], defVal: "102" });
    expect(out[1]).toEqual(params[1]);
    expect(params[0].defVal).toBe("100");
  });

  it("refuses a parameter the report does not have", () => {
    expect(() => applyReportParams(params, { __MUSTACH_P9__: "x" })).toThrow(/P9/);
  });
});

describe("buildReportBody", () => {
  it("signs exactly the pluginData it sends", () => {
    const body = buildReportBody("smminna", { encryptReportData: "enc", paramsData: params }, {}, creds);
    const parsed = JSON.parse(body);
    expect(parsed).toMatchObject({ station: "st-1", plugin: "reports", company: "smminna" });
    expect(parsed.message.netPassportID).toBe("pp-1");
    const data = JSON.stringify(parsed.message.pluginData);
    expect(parsed.signature).toBe(createHash("md5").update(data + "tok", "utf8").digest("hex"));
    expect(parsed.message.pluginData.encrypt_reportData).toBe("enc");
  });
});

describe("classifyReportReply", () => {
  it("returns the rows of an ok reply", () => {
    const out = classifyReportReply(200, '{"apiRes":{"res":"ok","data":[{"a":1}]}}');
    expect(out).toEqual({ kind: "ok", rows: [{ a: 1 }] });
  });

  it("reads an ok reply with no rows as an empty report", () => {
    expect(classifyReportReply(200, '{"apiRes":{"res":"ok","data":[]}}')).toEqual({ kind: "ok", rows: [] });
  });

  it("recognises the missing `reports` permission", () => {
    const body = '{"apiRes":{"err":"reports module error:  Error: you are not allowed to use reports module"}}';
    expect(classifyReportReply(500, body).kind).toBe("no_permission");
  });

  it("treats any other failure as an error with a short message", () => {
    expect(classifyReportReply(502, "<html>Bad gateway</html>")).toMatchObject({ kind: "error" });
    expect(classifyReportReply(500, '{"apiRes":{"err":"netPassportError"}}')).toMatchObject({
      kind: "error",
      message: expect.stringContaining("netPassportError"),
    });
  });
});
