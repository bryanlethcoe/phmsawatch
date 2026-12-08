import assert from "node:assert/strict";
import test from "node:test";
import { groupsForCompany, groupsForOperator, indexByCompany, type FoiaCatalogItem } from "@/lib/foia-group";
import { FOIA_SOURCE } from "@/lib/foia-inventory";

const mobil = "MOBIL PIPE LINE COMPANY";

test("a Pegasus file follows the CPF's operator, not the ExxonMobil heading", () => {
  const fir = item({
    id: "fir",
    operatorHeading: "ExxonMobil Pipeline",
    links: [{ linkType: "case", targetId: "420135006H", opid: "300", operatorName: mobil, recordTitle: "Mobil Pegasus" }],
  });
  const plans = item({
    id: "plans",
    classification: "operator_level_only",
    operatorHeading: "ExxonMobil Pipeline",
    links: [],
  });
  const mobilGroups = groupsForOperator([fir, plans], "300", mobil);
  assert.deepEqual(
    mobilGroups.map((group) => group.documents.map((document) => document.id)),
    [["fir"]],
  );
  const exxonGroups = groupsForOperator([fir, plans], "999", "ExxonMobil Pipeline");
  assert.deepEqual(
    exxonGroups.flatMap((group) => group.documents.map((document) => document.id)),
    ["plans"],
  );
});

test("operators without a family are grouped by their database name, with Mountain Valley as a subheading", () => {
  const mvp = item({
    id: "mvp",
    classification: "operator_level_only",
    operatorHeading: "Mountain Valley Pipeline",
    links: [],
  });
  const nopso = item({
    id: "nopso",
    operatorHeading: "Equitrans, L.P.",
    links: [
      {
        linkType: "case",
        targetId: "12023053NOPSO",
        opid: "31604",
        operatorName: "EQUITRANS MIDSTREAM CORPORATION",
        recordTitle: "NOPSO",
      },
    ],
  });
  const keystone = item({
    id: "keystone",
    operatorHeading: "South Bow Keystone Pipeline Incident Records (NPS-30 MP-17)",
    links: [
      {
        linkType: "case",
        targetId: "32022074CAO",
        opid: "32334",
        operatorName: "TC OIL PIPELINE OPERATIONS INC",
        recordTitle: "CAO",
      },
    ],
  });
  const atlantic = item({
    id: "acp",
    classification: "no_matching_case_in_db",
    operatorHeading: "Atlantic Coast Pipeline",
    links: [],
  });
  const groups = groupsForOperator([mvp], "31604", "EQUITRANS MIDSTREAM CORPORATION");
  assert.deepEqual(groups.flatMap((group) => group.documents.map((document) => document.id)), ["mvp"]);
  const sections = indexByCompany([mvp, nopso, keystone, atlantic], []);
  const equitrans = sections.find((section) => section.operatorOpid === "31604");
  assert.equal(equitrans?.title, "EQUITRANS MIDSTREAM CORPORATION");
  assert.equal(equitrans?.documents.find((document) => document.id === "mvp")?.subheading, "Mountain Valley Pipeline");
  assert.equal(equitrans?.documents.find((document) => document.id === "nopso")?.subheading, null);
  assert.equal(sections.find((section) => section.operatorOpid === "32334")?.title, "TC OIL PIPELINE OPERATIONS INC");
  assert.deepEqual(
    sections.find((section) => section.title.startsWith("Not matched"))?.documents.map((document) => document.id),
    ["acp"],
  );
});

test("a company family matches member OpIDs exactly and headings through familySearchNames", () => {
  const colonial = item({
    id: "erp",
    classification: "operator_level_only",
    operatorHeading: "Colonial Pipeline",
    links: [],
  });
  const family = {
    slug: "colonial",
    display_name: "Colonial",
    members: [{ opid: "2552", name: "COLONIAL PIPELINE CO", excluded: false }],
  };
  const groups = groupsForCompany([colonial], family);
  assert.equal(groups[0]?.kind, "operator");
  assert.equal(groups[0]?.documents[0]?.id, "erp");
  const sections = indexByCompany([colonial], [family]);
  assert.equal(sections[0]?.slug, "colonial");
  assert.equal(sections.some((section) => section.title.includes("owned by")), false);
});

function item(partial: Partial<FoiaCatalogItem> & Pick<FoiaCatalogItem, "id" | "operatorHeading">): FoiaCatalogItem {
  return {
    title: partial.id,
    source: FOIA_SOURCE,
    pageUrl: "https://www.phmsa.dot.gov/foia/example",
    fileUrl: "https://www.phmsa.dot.gov/files/example.pdf",
    fileName: "example.pdf",
    documentDate: null,
    sizeBytes: null,
    pageCount: null,
    isScanned: false,
    isCompilation: false,
    operatorRedacted: false,
    matchConfidence: "high",
    note: null,
    classification: "new_for_existing_case",
    links: [],
    ...partial,
  };
}
