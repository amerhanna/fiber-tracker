import { describe, expect, it } from "vitest";
import {
  compareSiteNames,
  suggestCableName,
  suggestNextEquipmentName,
  suggestNextSiteName,
  suggestNextSpliceBoxName,
} from "../naming";

describe("compareSiteNames", () => {
  it("orders numeric site names numerically rather than lexicographically", () => {
    expect(["10", "2", "1", "3o", "3b", "3"].sort(compareSiteNames)).toEqual([
      "1",
      "2",
      "3",
      "3b",
      "3o",
      "10",
    ]);
  });

  it("places numeric names before non-numeric names", () => {
    expect(["POP", "2", "1o"].sort(compareSiteNames)).toEqual([
      "1o",
      "2",
      "POP",
    ]);
  });
});

describe("suggestNextSiteName", () => {
  it("returns 1 for an empty cluster and fills gaps", () => {
    expect(suggestNextSiteName([])).toBe("1");
    expect(suggestNextSiteName(["1", "2", "1o"])).toBe("3");
    expect(suggestNextSiteName(["1", "3"])).toBe("2");
  });
});

describe("suggestNextSpliceBoxName", () => {
  it("returns sb1 for an empty site and fills gaps", () => {
    expect(suggestNextSpliceBoxName([])).toBe("sb1");
    expect(suggestNextSpliceBoxName(["sb1", "SB2"])).toBe("sb3");
    expect(suggestNextSpliceBoxName(["sb1", "sb3"])).toBe("sb2");
  });
});

describe("suggestCableName", () => {
  it("names inter-site fiber, ethernet, and other cables with lower site first and hyphen", () => {
    expect(
      suggestCableName({
        category: "fiber",
        siteAId: 3,
        siteAName: "3",
        siteBId: 2,
        siteBName: "2",
        existingNamesAtSiteA: [],
        existingNamesInCluster: [],
      })
    ).toBe("f2-3");

    expect(
      suggestCableName({
        category: "ethernet",
        siteAId: 10,
        siteAName: "3o",
        siteBId: 9,
        siteBName: "3b",
        existingNamesAtSiteA: [],
        existingNamesInCluster: [],
      })
    ).toBe("e3b-3o");

    expect(
      suggestCableName({
        category: "other",
        siteAId: 2,
        siteAName: "2",
        siteBId: 3,
        siteBName: "3",
        existingNamesAtSiteA: [],
        existingNamesInCluster: [],
      })
    ).toBe("c2-3");
  });

  it("appends -2, -3 when an inter-site cable name already exists in the cluster", () => {
    expect(
      suggestCableName({
        category: "ethernet",
        siteAId: 9,
        siteAName: "3b",
        siteBId: 10,
        siteBName: "3o",
        existingNamesAtSiteA: [],
        existingNamesInCluster: ["e3b-3o"],
      })
    ).toBe("e3b-3o-2");

    expect(
      suggestCableName({
        category: "ethernet",
        siteAId: 9,
        siteAName: "3b",
        siteBId: 10,
        siteBName: "3o",
        existingNamesAtSiteA: [],
        existingNamesInCluster: ["e3b-3o", "e3b-3o-2"],
      })
    ).toBe("e3b-3o-3");
  });

  it("names intra-site cables with two-letter prefix and incrementing number", () => {
    expect(
      suggestCableName({
        category: "pigtail",
        siteAId: 1,
        siteAName: "1",
        siteBId: 1,
        siteBName: "1",
        existingNamesAtSiteA: ["pg-1"],
        existingNamesInCluster: ["pg-1", "pg-2"],
      })
    ).toBe("pg-2");

    expect(
      suggestCableName({
        category: "fiber_patch",
        siteAId: 1,
        siteAName: "1",
        siteBId: 1,
        siteBName: "1",
        existingNamesAtSiteA: [],
        existingNamesInCluster: ["fp-1"],
      })
    ).toBe("fp-1");

    expect(
      suggestCableName({
        category: "ethernet",
        siteAId: 1,
        siteAName: "1",
        siteBId: null,
        siteBName: null,
        existingNamesAtSiteA: ["ep-1", "ep-2"],
        existingNamesInCluster: [],
      })
    ).toBe("ep-3");

    expect(
      suggestCableName({
        category: "other",
        siteAId: 1,
        siteAName: "1",
        siteBId: null,
        siteBName: null,
        existingNamesAtSiteA: [],
        existingNamesInCluster: [],
      })
    ).toBe("c-1");
  });
});

describe("suggestNextEquipmentName", () => {
  it("suggests sequential role-based names like sw1, mc1, wr1", () => {
    expect(suggestNextEquipmentName("switch", [])).toBe("sw1");
    expect(suggestNextEquipmentName("switch", ["SW1", "sw2"])).toBe("sw3");
    expect(suggestNextEquipmentName("media_converter", ["mc1"])).toBe("mc2");
    expect(suggestNextEquipmentName("wireless_radio", [])).toBe("wr1");
    expect(suggestNextEquipmentName("splitter", ["sp1"])).toBe("sp2");
  });
});
