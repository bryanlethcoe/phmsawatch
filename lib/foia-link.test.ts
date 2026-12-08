import assert from "node:assert/strict";
import test from "node:test";
import { loadFoiaInventory } from "@/lib/foia-inventory";
import { foiaFileName, foiaFileNameNeeded, foiaOpenUrl, isDirectFoiaFile } from "@/lib/foia-link";
import { discoverFoiaFiles } from "@/lib/foia-refresh";

const listing = "https://www.phmsa.dot.gov/foia/equitrans-midstream-corporation-first-quarterly-report-january-3-2024-additional-released-records-june-12-2024";

test("a FOIA entry opens its own file and falls back to the listing page", () => {
  const file = "https://www.phmsa.dot.gov/sites/phmsa.dot.gov/files/2024-06/B20-998B-Job-Daily-Record-Redacted.pdf";
  assert.equal(foiaOpenUrl(file, listing), file);
  assert.equal(foiaOpenUrl("", listing), listing);
  assert.equal(foiaOpenUrl(listing, listing), listing);
  assert.equal(isDirectFoiaFile(file), true);
  assert.equal(isDirectFoiaFile(listing), false);
});

test("a shared title or listing page shows the decoded file name", () => {
  const shared = [
    { title: "Quarterly report", pageUrl: listing },
    { title: "Quarterly report", pageUrl: listing },
  ];
  assert.equal(foiaFileNameNeeded(shared, shared[0]!), true);
  assert.equal(
    foiaFileName("MVP_Operator%20Requests%20Informal%20Consultation.pdf", "https://www.phmsa.dot.gov/files/MVP_Operator%20Requests%20Informal%20Consultation.pdf"),
    "MVP_Operator Requests Informal Consultation.pdf",
  );
  const unique = [{ title: "One file", pageUrl: "https://www.phmsa.dot.gov/foia/one" }];
  assert.equal(foiaFileNameNeeded(unique, unique[0]!), false);
});

test("the MVP NOPSO files that share a listing page keep distinct file URLs", () => {
  const files = loadFoiaInventory().filter((document) => document.links.some((link) => link.target_id === "12023053NOPSO"));
  const june = files.filter((document) => document.page_url === listing);
  assert.ok(june.length >= 2);
  assert.equal(new Set(june.map((document) => document.title)).size, 1);
  assert.equal(new Set(june.map((document) => foiaOpenUrl(document.file_url, document.page_url))).size, june.length);
  assert.equal(new Set(june.map((document) => foiaFileName(document.file_name, document.file_url))).size, june.length);
  for (const document of june) {
    assert.equal(foiaOpenUrl(document.file_url, document.page_url), document.file_url);
    assert.equal(document.file_url.includes(listing), false);
  }
});

test("a listing page crawl keeps each PDF and zip, not the shared page", () => {
  const html = `
    <h4>Mountain Valley Pipeline</h4>
    <a href="${listing}">Quarterly report</a>
    <a href="https://www.phmsa.dot.gov/sites/phmsa.dot.gov/files/2024-06/B20-998B-Job-Daily-Record-Redacted.pdf">B20-998B-Job-Daily-Record-Redacted.pdf</a>
    <a href="https://www.phmsa.dot.gov/sites/phmsa.dot.gov/files/MVP-NOPSO-Reports-Redacted.zip">MVP-NOPSO-Reports-Redacted.zip</a>
  `;
  const found = discoverFoiaFiles(html, listing);
  assert.deepEqual(
    found.map((file) => file.fileUrl),
    [
      "https://www.phmsa.dot.gov/sites/phmsa.dot.gov/files/2024-06/B20-998B-Job-Daily-Record-Redacted.pdf",
      "https://www.phmsa.dot.gov/sites/phmsa.dot.gov/files/MVP-NOPSO-Reports-Redacted.zip",
    ],
  );
  assert.equal(found.every((file) => file.pageUrl === listing && isDirectFoiaFile(file.fileUrl)), true);
});
