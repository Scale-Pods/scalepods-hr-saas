import { describe, expect, it } from "vitest";
import { computeWhatsAppWindow, parseInboundWhatsAppMessage } from "./whatsapp-inbound";

describe("computeWhatsAppWindow", () => {
  it("returns closed when no inbound message exists", () => {
    const res = computeWhatsAppWindow(null, 1_700_000_000_000);
    expect(res.windowOpen).toBe(false);
    expect(res.windowExpiresAt).toBeNull();
    expect(res.remainingMs).toBe(0);
  });

  it("returns open within 24 hours of inbound message", () => {
    const inbound = new Date(1_700_000_000_000).toISOString();
    const twoHoursLater = 1_700_000_000_000 + 2 * 60 * 60 * 1000;
    const res = computeWhatsAppWindow(inbound, twoHoursLater);
    expect(res.windowOpen).toBe(true);
    expect(res.remainingMs).toBe(22 * 60 * 60 * 1000);
    expect(res.windowExpiresAt).toBe(
      new Date(1_700_000_000_000 + 24 * 60 * 60 * 1000).toISOString(),
    );
  });

  it("returns closed once 24 hours have elapsed", () => {
    const inbound = new Date(1_700_000_000_000).toISOString();
    const after24h = 1_700_000_000_000 + 24 * 60 * 60 * 1000 + 1;
    const res = computeWhatsAppWindow(inbound, after24h);
    expect(res.windowOpen).toBe(false);
    expect(res.remainingMs).toBe(0);
  });
});

describe("parseInboundWhatsAppMessage", () => {
  it("parses text messages and detects opt-out keywords", () => {
    const parsed = parseInboundWhatsAppMessage({
      id: "wamid.123",
      from: "919876543210",
      timestamp: "1700000000",
      type: "text",
      text: { body: "STOP" },
    });
    expect(parsed).not.toBeNull();
    expect(parsed?.messageType).toBe("text");
    expect(parsed?.bodyText).toBe("STOP");
    expect(parsed?.isOptOut).toBe(true);
  });

  it("parses quick-reply button payloads", () => {
    const parsed = parseInboundWhatsAppMessage({
      id: "wamid.btn1",
      from: "919876543210",
      timestamp: "1700000000",
      type: "button",
      context: { id: "wamid.parent" },
      button: { text: "Confirm Slot", payload: "CONFIRM_SLOT:round-1" },
    });
    expect(parsed?.messageType).toBe("button");
    expect(parsed?.bodyText).toBe("Confirm Slot");
    expect(parsed?.quickReplyPayload).toBe("CONFIRM_SLOT:round-1");
    expect(parsed?.replyToWamid).toBe("wamid.parent");
    expect(parsed?.isOptOut).toBe(false);
  });

  it("parses interactive button_reply and flow nfm_reply", () => {
    const btn = parseInboundWhatsAppMessage({
      id: "wamid.inter1",
      from: "919876543210",
      timestamp: "1700000000",
      type: "interactive",
      interactive: {
        type: "button_reply",
        button_reply: { id: "RESCHEDULE:round-2", title: "Reschedule" },
      },
    });
    expect(btn?.quickReplyPayload).toBe("RESCHEDULE:round-2");
    expect(btn?.bodyText).toBe("Reschedule");

    const flow = parseInboundWhatsAppMessage({
      id: "wamid.flow1",
      from: "919876543210",
      timestamp: "1700000000",
      type: "interactive",
      interactive: {
        type: "nfm_reply",
        nfm_reply: { body: "Slot Selected", response_json: '{"slot":"10:00"}' },
      },
    });
    expect(flow?.messageType).toBe("flow_reply");
    expect(flow?.quickReplyPayload).toBe('{"slot":"10:00"}');
  });

  it("parses document attachments", () => {
    const doc = parseInboundWhatsAppMessage({
      id: "wamid.doc1",
      from: "919876543210",
      timestamp: "1700000000",
      type: "document",
      document: {
        id: "media-999",
        filename: "Aarav_Resume.pdf",
        mime_type: "application/pdf",
      },
    });
    expect(doc?.messageType).toBe("document");
    expect(doc?.mediaId).toBe("media-999");
    expect(doc?.mediaFilename).toBe("Aarav_Resume.pdf");
    expect(doc?.mediaMimeType).toBe("application/pdf");
    expect(doc?.bodyText).toBe("Sent document: Aarav_Resume.pdf");
  });
});
