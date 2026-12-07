import { describe, expect, it } from "vitest";
import {
  TopologyGraph,
  traceFromStart,
  validateConnectionPlacement,
  validateSplicePlacement,
} from "../topology-rules";

describe("topology-rules", () => {
  it("allows mismatched fiber color splices and rejects duplicate site terminations", () => {
    const strandGreen = {
      id: 1,
      cableId: 10,
      cableName: "A",
      label: "green",
      colorHex: "#16a34a",
      siteAId: 1,
      siteBId: 2,
    };
    const strandBlack = {
      id: 2,
      cableId: 20,
      cableName: "B",
      label: "black",
      colorHex: "#18181b",
      siteAId: 1,
      siteBId: 3,
    };

    const ok = validateSplicePlacement({
      siteId: 1,
      strandA: strandGreen,
      strandB: strandBlack,
      splices: [],
      connections: [],
    });
    expect(ok).toBeNull();

    // Already spliced at site 1 -> cannot splice again at site 1
    const dupAtSite1 = validateSplicePlacement({
      siteId: 1,
      strandA: strandGreen,
      strandB: strandBlack,
      splices: [
        {
          id: 99,
          spliceBoxId: 5,
          siteId: 1,
          strandAId: 1,
          strandBId: 999,
        },
      ],
      connections: [],
    });
    expect(dupAtSite1).toMatch(/already has all available terminations/i);

    // Can still terminate at site 2 (far end of cable A)
    const farStrand = {
      id: 3,
      cableId: 30,
      cableName: "D",
      label: "green",
      colorHex: "#16a34a",
      siteAId: 2,
      siteBId: 4,
    };
    const okAtSite2 = validateSplicePlacement({
      siteId: 2,
      strandA: strandGreen,
      strandB: farStrand,
      splices: [
        {
          id: 99,
          spliceBoxId: 5,
          siteId: 1,
          strandAId: 1,
          strandBId: 2,
        },
      ],
      connections: [],
    });
    expect(okAtSite2).toBeNull();
  });

  it("allows intra-site pigtail to be spliced once and connected to a port once, but not a third time", () => {
    const pigtail = {
      id: 50,
      cableId: 500,
      cableName: "pigtail",
      label: "pigtail",
      colorHex: "#e2e8f0",
      siteAId: 1,
      siteBId: 1,
    };

    const spliceAtSite1 = [
      { id: 1, spliceBoxId: 10, siteId: 1, strandAId: 1, strandBId: 50 },
    ];

    // Second termination (port connection) is allowed
    const errConn = validateConnectionPlacement({
      siteId: 1,
      portA: { id: 100, siteId: 1, label: "FMC : fiber1" },
      kind: "strand",
      strand: pigtail,
      splices: spliceAtSite1,
      connections: [],
    });
    expect(errConn).toBeNull();

    // Third termination is rejected
    const errThird = validateConnectionPlacement({
      siteId: 1,
      portA: { id: 101, siteId: 1, label: "FMC : fiber2" },
      kind: "strand",
      strand: pigtail,
      splices: spliceAtSite1,
      connections: [
        {
          id: 200,
          siteId: 1,
          portAId: 100,
          kind: "strand",
          strandId: 50,
          portBId: null,
          externalText: null,
        },
      ],
    });
    expect(errThird).toMatch(/already has all available terminations/i);
  });

  it("traces full 3-root path from switch1:port5 through FMC and pigtail to 2-roof", () => {
    const graph: TopologyGraph = {
      sites: new Map([
        [1, { id: 1, name: "3-root" }],
        [2, { id: 2, name: "2-roof" }],
      ]),
      cables: new Map([
        [10, { id: 10, name: "A", category: "fiber", siteAId: 1, siteBId: 2 }],
        [20, { id: 20, name: "pigtail", category: "pigtail", siteAId: 1, siteBId: 1 }],
      ]),
      strands: new Map([
        [1, { id: 1, cableId: 10, label: "white", colorHex: "#f8fafc" }],
        [2, { id: 2, cableId: 20, label: "pigtail", colorHex: "#e2e8f0" }],
      ]),
      spliceBoxes: new Map([[5, { id: 5, siteId: 1, name: "splicebox1" }]]),
      splices: [{ id: 1, spliceBoxId: 5, strandAId: 1, strandBId: 2, tray: "1" }],
      equipment: new Map([
        [1, { id: 1, siteId: 1, name: "fiber media converter", type: "media_converter" }],
        [2, { id: 2, siteId: 1, name: "switch1", type: "switch" }],
      ]),
      ports: new Map([
        [11, { id: 11, equipmentId: 1, name: "fiber1", portType: "fiber" }],
        [12, { id: 12, equipmentId: 1, name: "eth1", portType: "ethernet" }],
        [25, { id: 25, equipmentId: 2, name: "port5", portType: "ethernet" }],
      ]),
      connections: [
        {
          id: 1,
          siteId: 1,
          portAId: 11,
          kind: "strand",
          strandId: 2,
          portBId: null,
          externalText: null,
          label: null,
        },
        {
          id: 2,
          siteId: 1,
          portAId: 12,
          kind: "port",
          strandId: null,
          portBId: 25,
          externalText: null,
          label: null,
        },
      ],
    };

    const hops = traceFromStart(graph, { type: "port", id: 25 });
    const titles = hops.map((h) => h.title);

    expect(titles).toContain("switch1 : port5");
    expect(titles).toContain("fiber media converter : eth1");
    expect(titles).toContain("Media Conversion (fiber media converter)");
    expect(titles).toContain("fiber media converter : fiber1");
    expect(titles).toContain("pigtail — pigtail");
    expect(titles).toContain("Splice in splicebox1");
    expect(titles).toContain("A — white");
    expect(titles).toContain("Terminates at 2-roof");
  });
});
