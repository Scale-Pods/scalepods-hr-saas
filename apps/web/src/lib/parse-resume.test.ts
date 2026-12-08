import { describe, expect, it } from "vitest";
import { parseResumeText } from "./parse-resume";

describe("parseResumeText", () => {
  const SAMPLE = `Sarah Johnson
Senior Product Designer
sarah.johnson@example.com | +1 (415) 555-0132 | San Francisco, CA
https://linkedin.com/in/sarahjohnson

SUMMARY
Product designer with 8 years of experience...

EXPERIENCE
Senior Product Designer, Acme Corp (2020-present)
...`;

  it("extracts email, phone, and name from a plain-text resume", () => {
    const parsed = parseResumeText(SAMPLE);
    expect(parsed.email).toBe("sarah.johnson@example.com");
    expect(parsed.phone).toBe("+14155550132");
    expect(parsed.name).toBe("Sarah Johnson");
  });

  it.each([
    ["(415) 555-0132", "+914155550132"],
    ["415-555-0132", "+914155550132"],
    ["415.555.0132", "+914155550132"],
    ["+44 20 7946 0958", "+442079460958"],
    ["call me: 555-0109", "+915550109"],
  ])("extracts phone %s", (input, expected) => {
    const text = `Emily Rodriguez\n${input}\nemily@acme.io\n...`;
    expect(parseResumeText(text).phone).toBe(expected);
  });

  it("handles resumes where contact is at the top without labels", () => {
    const text = `Michael Chen
555-0109
mchen@startup.io
Full Stack Developer
...`;
    const parsed = parseResumeText(text);
    expect(parsed.email).toBe("mchen@startup.io");
    expect(parsed.phone).toBe("+915550109");
    expect(parsed.name).toBe("Michael Chen");
  });

  it("skips job titles and section headers when guessing the name", () => {
    const text = `John Smith
Lead Engineer
Web Developer at Somewhere LLC
+1 (917) 555-0144
webdev@noreply.co
EXPERIENCE
Web Developer, Acme Corp
...`;
    const parsed = parseResumeText(text);
    expect(parsed.email).toBe("webdev@noreply.co");
    expect(parsed.phone).toBe("+19175550144");
    expect(parsed.name).toBe("John Smith");
  });

  it("returns no contact for text without any", () => {
    const parsed = parseResumeText(
      "This resume has neither an address book entry nor digits beyond 2023.",
    );
    expect(parsed.email).toBeUndefined();
    expect(parsed.phone).toBeUndefined();
    expect(parsed.name).toBeUndefined();
  });

  it("extracts a name from a PDF-style layout with preserved line breaks", () => {
    // Reconstructed from a real run-on PDF where the checker previously
    // surfaced the filename instead of the person's name.
    const text = `Aqib Firdous Khan
Full Stack Developer
aqibfirdous93@gmail.com
7780874496
Islamabad, Pakistan
...
PROJECTS
...`;
    const parsed = parseResumeText(text);
    expect(parsed.name).toBe("Aqib Firdous Khan");
    expect(parsed.email).toBe("aqibfirdous93@gmail.com");
    expect(parsed.phone).toBe("+917780874496");
  });

  it("extracts email when concatenated directly before another word in a PDF", () => {
    const text = `Priya Nair
priya.nair@gmail.comLinkedIn
Phone: +91 98765 43210`;
    const parsed = parseResumeText(text);
    expect(parsed.email).toBe("priya.nair@gmail.com");
    expect(parsed.phone).toBe("+919876543210");
    expect(parsed.name).toBe("Priya Nair");
  });

  it("ignores date ranges when picking phone numbers and prefers real phones", () => {
    const text = `Rohan Kulkarni
EXPERIENCE
Senior Analyst (2021 - 2024)
2019-2023 Bachelor of Engineering
Mobile: +91-98201-12345
rohan.kulkarni@outlook.com`;
    const parsed = parseResumeText(text);
    expect(parsed.phone).toBe("+919820112345");
    expect(parsed.email).toBe("rohan.kulkarni@outlook.com");
    expect(parsed.name).toBe("Rohan Kulkarni");
  });

  it("extracts Unicode names, particles, and names sharing a line with a job title", () => {
    const p1 = parseResumeText(`José de la Cruz\njose.cruz@gmail.com\n+1 415 555 0199`);
    expect(p1.name).toBe("José de la Cruz");

    const p2 = parseResumeText(
      `Ananya Verma Software Engineer\nananya.verma@yahoo.com\n9811122233`,
    );
    expect(p2.name).toBe("Ananya Verma");
    expect(p2.phone).toBe("+919811122233");
  });

  it("supports [at] / [dot] email obfuscation and mailto links", () => {
    const parsed = parseResumeText(
      `Vikram Mehta\nmailto:vikram.mehta[at]gmail[dot]com\ntel: +91 99887 76655`,
    );
    expect(parsed.email).toBe("vikram.mehta@gmail.com");
    expect(parsed.phone).toBe("+919988776655");
    expect(parsed.name).toBe("Vikram Mehta");
  });

  it("ignores single-word ALL-CAPS acronyms like SSC/HSC when guessing name", () => {
    const parsed = parseResumeText(
      `CONTACT\nPhone: 9321123978\nprernamhaske2006@gmail.com\nEDUCATION\nSSC\nHSC\nPRERNA MHASKE`,
    );
    expect(parsed.name).toBe("Prerna Mhaske");
    expect(parsed.email).toBe("prernamhaske2006@gmail.com");
    expect(parsed.phone).toBe("+919321123978");
  });

  it("never extracts year + percentage from academic tables (e.g. 2020 80.00) as a phone number", () => {
    const parsed = parseResumeText(
      `Shreya Dabaria
ACADEMIC DETAILS
M.B.A. Indian Institute of Technology, Roorkee 2026-2028 80.48
B. Tech (CSE) Govt. Women Engineering College, Ajmer 2020-2024 90.20
Class XII Defence Public School 2020 80.00
Class X Defence Public School 2018 91.66`,
    );
    expect(parsed.name).toBe("Shreya Dabaria");
    expect(parsed.phone).toBeUndefined();
  });
});
