import { describe, expect, it } from "vitest";
import {
  buildAllStrandPaths,
  TopologyGraph,
  traceFromStart,
  validateBulkPigtailNames,
  validateCableSameCluster,
  validateConnectionPlacement,
  validateSiteClusterMove,
  validateSplicePlacement,
  validateWirelessLinkPlacement,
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
          cableId: null,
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
          cableId: null,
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
          cableId: null,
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
    expect(titles).toContain("pigtail (A-white)");
    expect(titles).toContain("Splice in splicebox1");
    expect(titles).toContain("A — white");
    expect(titles).toContain("Terminates at 2-roof");

    // Bidirectional trace starting from the pigtail (strand 2) covers both splice side & equipment port side
    const pigtailHops = traceFromStart(graph, { type: "strand", id: 2 });
    const pigtailTitles = pigtailHops.map((h) => h.title);
    expect(pigtailTitles).toContain("Terminates at 2-roof");
    expect(pigtailTitles).toContain("A — white");
    expect(pigtailTitles).toContain("Splice in splicebox1");
    expect(pigtailTitles).toContain("pigtail (A-white)");
    expect(pigtailTitles).toContain("fiber media converter : fiber1");
    expect(pigtailTitles).toContain("switch1 : port5");

    // Bidirectional trace starting from the inter-site strand (strand 1) covers both ends
    const strandHops = traceFromStart(graph, { type: "strand", id: 1 });
    const strandTitles = strandHops.map((h) => h.title);
    expect(strandTitles).toContain("switch1 : port5");
    expect(strandTitles).toContain("pigtail (A-white)");
    expect(strandTitles).toContain("Splice in splicebox1");
    expect(strandTitles).toContain("A — white");
    expect(strandTitles).toContain("Terminates at 2-roof");
  });

  it("supports direct port-to-port ethernet cable tracing across sites", () => {
    const ethCable = {
      id: 30,
      name: "Eth-1-2",
      category: "ethernet",
      siteAId: 1,
      siteBId: 2,
    };

    const errValid = validateConnectionPlacement({
      siteId: 1,
      portA: { id: 10, siteId: 1, label: "sw1 : port1" },
      kind: "cable",
      cable: ethCable,
      splices: [],
      connections: [],
    });
    expect(errValid).toBeNull();

    const graph: TopologyGraph = {
      sites: new Map([
        [1, { id: 1, name: "1-roof" }],
        [2, { id: 2, name: "2-roof" }],
      ]),
      cables: new Map([[30, ethCable]]),
      strands: new Map(),
      spliceBoxes: new Map(),
      splices: [],
      equipment: new Map([
        [1, { id: 1, siteId: 1, name: "sw1", type: "switch" }],
        [2, { id: 2, siteId: 2, name: "sw2", type: "switch" }],
      ]),
      ports: new Map([
        [10, { id: 10, equipmentId: 1, name: "port1", portType: "ethernet" }],
        [20, { id: 20, equipmentId: 2, name: "port1", portType: "ethernet" }],
      ]),
      connections: [
        {
          id: 1,
          siteId: 1,
          portAId: 10,
          kind: "cable",
          strandId: null,
          cableId: 30,
          portBId: null,
          externalText: null,
          label: null,
        },
        {
          id: 2,
          siteId: 2,
          portAId: 20,
          kind: "cable",
          strandId: null,
          cableId: 30,
          portBId: null,
          externalText: null,
          label: null,
        },
      ],
    };

    const hops = traceFromStart(graph, { type: "port", id: 10 });
    expect(hops.map((h) => h.title)).toEqual([
      "sw1 : port1",
      "Cable Eth-1-2 (ethernet)",
      "sw2 : port1",
    ]);
    expect(hops[0]).toMatchObject({
      equipmentId: 1,
      equipmentName: "sw1",
      portId: 10,
      portName: "port1",
      siteId: 1,
    });
    expect(hops[1]).toMatchObject({
      cableId: 30,
      cableName: "Eth-1-2",
    });
    expect(hops[2]).toMatchObject({
      equipmentId: 2,
      equipmentName: "sw2",
      portId: 20,
      portName: "port1",
      siteId: 2,
    });
  });

  it("supports intra-site fiber_patch cable linking two ports without strands", () => {
    const patchCable = {
      id: 40,
      name: "Patch-LC-1",
      category: "fiber_patch",
      siteAId: 1,
      siteBId: 1,
    };

    const graph: TopologyGraph = {
      sites: new Map([[1, { id: 1, name: "3-root" }]]),
      cables: new Map([[40, patchCable]]),
      strands: new Map(),
      spliceBoxes: new Map(),
      splices: [],
      equipment: new Map([
        [1, { id: 1, siteId: 1, name: "odf1", type: "patch_panel" }],
        [2, { id: 2, siteId: 1, name: "sw1", type: "switch" }],
      ]),
      ports: new Map([
        [10, { id: 10, equipmentId: 1, name: "lc1", portType: "fiber" }],
        [20, { id: 20, equipmentId: 2, name: "sfp1", portType: "sfp" }],
      ]),
      connections: [
        {
          id: 1,
          siteId: 1,
          portAId: 10,
          kind: "cable",
          strandId: null,
          cableId: 40,
          portBId: null,
          externalText: null,
          label: null,
        },
        {
          id: 2,
          siteId: 1,
          portAId: 20,
          kind: "cable",
          strandId: null,
          cableId: 40,
          portBId: null,
          externalText: null,
          label: null,
        },
      ],
    };

    const hops = traceFromStart(graph, { type: "port", id: 10 });
    expect(hops.map((h) => h.title)).toEqual([
      "odf1 : lc1",
      "Cable Patch-LC-1 (fiber_patch)",
      "sw1 : sfp1",
    ]);
  });

  it("builds complete multi-site spliced strand paths for Strand View", () => {
    const graph: TopologyGraph = {
      sites: new Map([
        [1, { id: 1, name: "2-roof" }],
        [2, { id: 2, name: "3-roof" }],
        [3, { id: 3, name: "5-roof" }],
        [4, { id: 4, name: "6-roof" }],
      ]),
      cables: new Map([
        [10, { id: 10, name: "pigtail-2r", category: "pigtail", siteAId: 1, siteBId: 1 }],
        [11, { id: 11, name: "A", category: "fiber", siteAId: 1, siteBId: 2 }],
        [12, { id: 12, name: "B", category: "fiber", siteAId: 2, siteBId: 3 }],
        [13, { id: 13, name: "D", category: "fiber", siteAId: 3, siteBId: 4 }],
        [14, { id: 14, name: "pigtail-6r", category: "pigtail", siteAId: 4, siteBId: 4 }],
      ]),
      strands: new Map([
        [1, { id: 1, cableId: 10, label: "pigtail-2r", colorHex: "#e2e8f0" }],
        [2, { id: 2, cableId: 11, label: "green", colorHex: "#16a34a" }],
        [3, { id: 3, cableId: 12, label: "black", colorHex: "#18181b" }],
        [4, { id: 4, cableId: 13, label: "black", colorHex: "#18181b" }],
        [5, { id: 5, cableId: 14, label: "pigtail-6r", colorHex: "#e2e8f0" }],
      ]),
      spliceBoxes: new Map([
        [101, { id: 101, siteId: 1, name: "sb-2roof" }],
        [102, { id: 102, siteId: 2, name: "sb-3roof" }],
        [103, { id: 103, siteId: 3, name: "sb-5roof" }],
        [104, { id: 104, siteId: 4, name: "sb-6roof" }],
      ]),
      splices: [
        { id: 1, spliceBoxId: 101, strandAId: 1, strandBId: 2, tray: "1" },
        { id: 2, spliceBoxId: 102, strandAId: 2, strandBId: 3, tray: "1" },
        { id: 3, spliceBoxId: 103, strandAId: 3, strandBId: 4, tray: "1" },
        { id: 4, spliceBoxId: 104, strandAId: 4, strandBId: 5, tray: "1" },
      ],
      equipment: new Map([
        [1, { id: 1, siteId: 4, name: "ont-6", type: "ont" }],
      ]),
      ports: new Map([
        [50, { id: 50, equipmentId: 1, name: "pon1", portType: "direct_fiber" }],
      ]),
      connections: [
        {
          id: 1,
          siteId: 4,
          portAId: 50,
          kind: "strand",
          strandId: 5,
          cableId: null,
          portBId: null,
          externalText: null,
          label: null,
        },
      ],
    };

    const paths = buildAllStrandPaths(graph);
    expect(paths).toHaveLength(1);
    const p = paths[0];
    expect(p.spliceCount).toBe(4);
    expect(p.hasMismatch).toBe(true);
    expect(p.startEndpoint.siteName).toBe("2-roof");
    expect(p.endEndpoint.siteName).toBe("6-roof");
    expect(p.endEndpoint.portLabel).toBe("ont-6 : pon1");

    const segmentLabels = p.nodes
      .filter((n) => n.kind === "segment")
      .map((n) => `${n.cableName}:${n.strandLabel}`);
    expect(segmentLabels).toEqual([
      "pigtail-2r:pigtail-2r",
      "A:green",
      "B:black",
      "D:black",
      "pigtail-6r:pigtail-6r",
    ]);
  });

  it("stops traces at optical splitters and summarizes each port's furthest endpoint", () => {
    const graph: TopologyGraph = {
      sites: new Map([
        [1, { id: 1, name: "3-root" }],
        [2, { id: 2, name: "2-roof" }],
        [3, { id: 3, name: "5-roof" }],
        [4, { id: 4, name: "6-roof" }],
      ]),
      cables: new Map([
        [10, { id: 10, name: "A", category: "fiber", siteAId: 1, siteBId: 2 }],
        [11, { id: 11, name: "B", category: "fiber", siteAId: 1, siteBId: 3 }],
        [12, { id: 12, name: "C", category: "fiber", siteAId: 1, siteBId: 4 }],
      ]),
      strands: new Map([
        [1, { id: 1, cableId: 10, label: "blue", colorHex: "#2563eb" }],
        [2, { id: 2, cableId: 11, label: "red", colorHex: "#dc2626" }],
        [3, { id: 3, cableId: 12, label: "yellow", colorHex: "#eab308" }],
      ]),
      spliceBoxes: new Map(),
      splices: [],
      equipment: new Map([
        [1, { id: 1, siteId: 1, name: "splitter1", type: "splitter" }],
      ]),
      ports: new Map([
        [100, { id: 100, equipmentId: 1, name: "in", portType: "direct_fiber" }],
        [101, { id: 101, equipmentId: 1, name: "out1", portType: "direct_fiber" }],
        [102, { id: 102, equipmentId: 1, name: "out2", portType: "direct_fiber" }],
        [103, { id: 103, equipmentId: 1, name: "out3", portType: "direct_fiber" }],
      ]),
      connections: [
        {
          id: 1,
          siteId: 1,
          portAId: 100,
          kind: "strand",
          strandId: 1,
          cableId: null,
          portBId: null,
          externalText: null,
          label: null,
        },
        {
          id: 2,
          siteId: 1,
          portAId: 101,
          kind: "strand",
          strandId: 2,
          cableId: null,
          portBId: null,
          externalText: null,
          label: null,
        },
        {
          id: 3,
          siteId: 1,
          portAId: 102,
          kind: "strand",
          strandId: 3,
          cableId: null,
          portBId: null,
          externalText: null,
          label: null,
        },
      ],
    };

    // Tracing from input shows upstream path into splitter1 summary box (out1, out2, out3)
    const downHops = traceFromStart(graph, { type: "port", id: 100 });
    expect(downHops.map((h) => h.title)).toEqual([
      "Terminates at 2-roof",
      "A — blue",
      "splitter1",
    ]);
    const inSplitter = downHops[2];
    expect(inSplitter.kind).toBe("splitter");
    expect(inSplitter.portName).toBe("in");
    expect(inSplitter.splitterPorts).toMatchObject([
      { portName: "out1", role: "output", connected: true, endpointTitle: "Terminates at 5-roof" },
      { portName: "out2", role: "output", connected: true, endpointTitle: "Terminates at 6-roof" },
      { portName: "out3", role: "output", connected: false },
    ]);

    // Tracing from out1 stops at splitter1 showing only input's furthest endpoint (NOT out2/out3)
    const upHops = traceFromStart(graph, { type: "port", id: 101 });
    expect(upHops.map((h) => h.title)).toEqual([
      "Terminates at 5-roof",
      "B — red",
      "splitter1",
    ]);
    const outSplitter = upHops[2];
    expect(outSplitter.kind).toBe("splitter");
    expect(outSplitter.portName).toBe("out1");
    expect(outSplitter.splitterPorts).toMatchObject([
      { portName: "in", role: "input", connected: true, endpointTitle: "Terminates at 2-roof" },
    ]);
  });

  it("enforces same-cluster cable constraint and blocks site moves with cross-cluster cables", () => {
    const siteA = { id: 1, name: "3-root", clusterId: 10 };
    const siteB = { id: 2, name: "2-roof", clusterId: 10 };
    const siteC = { id: 3, name: "south-hub", clusterId: 20 };

    expect(validateCableSameCluster(siteA, siteB)).toBeNull();
    expect(validateCableSameCluster(siteA, null)).toBeNull();
    expect(validateCableSameCluster(siteA, siteA)).toBeNull();

    const crossErr = validateCableSameCluster(siteA, siteC);
    expect(crossErr).toContain("different clusters");

    const siteMap = new Map([
      [1, siteA],
      [2, siteB],
      [3, siteC],
    ]);

    // Moving siteA from cluster 10 -> 20 fails when cable A links to siteB (still in 10)
    const moveErr = validateSiteClusterMove(
      1,
      20,
      [
        { name: "pigtail-1", siteAId: 1, siteBId: 1 },
        { name: "A", siteAId: 1, siteBId: 2 },
      ],
      siteMap
    );
    expect(moveErr).toContain('cable "A"');

    // Moving siteA when it only has intra-site cables succeeds
    const intraOnlyOk = validateSiteClusterMove(
      1,
      20,
      [{ name: "pigtail-1", siteAId: 1, siteBId: 1 }],
      siteMap
    );
    expect(intraOnlyOk).toBeNull();
  });

  it("validates bulk pigtail names uniquely within a site", () => {
    expect(
      validateBulkPigtailNames(
        [{ name: "pigtail-1" }, { name: "pigtail-2" }],
        ["A", "pigtail-3"]
      )
    ).toBeNull();

    expect(
      validateBulkPigtailNames(
        [{ name: "pigtail-1" }, { name: "PIGTAIL-1" }],
        []
      )
    ).toContain("Duplicate pigtail name");

    expect(
      validateBulkPigtailNames(
        [{ name: "pigtail-1" }, { name: "pigtail-2" }],
        ["pigtail-2"]
      )
    ).toContain("already exists at this site");
  });

  it("stops at cascaded splitters without expanding secondary splitters and marks inter-site hops", () => {
    const graph: TopologyGraph = {
      sites: new Map([
        [1, { id: 1, name: "olt-pop" }],
        [2, { id: 2, name: "splitter-hub" }],
        [3, { id: 3, name: "edge-b" }],
      ]),
      cables: new Map([
        [10, { id: 10, name: "FEED-1", category: "fiber", siteAId: 1, siteBId: 2 }],
        [11, { id: 11, name: "pt-in", category: "pigtail", siteAId: 2, siteBId: 2 }],
        [12, { id: 12, name: "patch-1", category: "fiber_patch", siteAId: 2, siteBId: 2 }],
        [13, { id: 13, name: "patch-cascade", category: "fiber_patch", siteAId: 2, siteBId: 2 }],
        [14, { id: 14, name: "pt-drop", category: "pigtail", siteAId: 2, siteBId: 2 }],
        [15, { id: 15, name: "DROP-1", category: "fiber", siteAId: 2, siteBId: 3 }],
      ]),
      strands: new Map([
        [1, { id: 1, cableId: 10, label: "blue", colorHex: "#2563eb" }],
        [2, { id: 2, cableId: 11, label: "pt-in", colorHex: "#e2e8f0" }],
        [3, { id: 3, cableId: 14, label: "pt-drop", colorHex: "#e2e8f0" }],
        [4, { id: 4, cableId: 15, label: "green", colorHex: "#16a34a" }],
      ]),
      spliceBoxes: new Map([
        [1, { id: 1, siteId: 2, name: "hub-box" }],
        [2, { id: 2, siteId: 3, name: "edge-box" }],
      ]),
      splices: [
        { id: 1, spliceBoxId: 1, strandAId: 1, strandBId: 2, tray: "1" },
        { id: 2, spliceBoxId: 1, strandAId: 3, strandBId: 4, tray: "2" },
      ],
      equipment: new Map([
        [1, { id: 1, siteId: 2, name: "splitter-1", type: "splitter" }],
        [2, { id: 2, siteId: 2, name: "splitter-2", type: "splitter" }],
        [3, { id: 3, siteId: 2, name: "ont-local", type: "ont" }],
        [4, { id: 4, siteId: 3, name: "ont-edge", type: "ont" }],
      ]),
      ports: new Map([
        [100, { id: 100, equipmentId: 1, name: "in", portType: "direct_fiber" }],
        [101, { id: 101, equipmentId: 1, name: "out1", portType: "direct_fiber" }],
        [102, { id: 102, equipmentId: 1, name: "out2", portType: "direct_fiber" }],
        [103, { id: 103, equipmentId: 1, name: "out3", portType: "direct_fiber" }],
        [200, { id: 200, equipmentId: 2, name: "in", portType: "direct_fiber" }],
        [201, { id: 201, equipmentId: 2, name: "out1", portType: "direct_fiber" }],
        [300, { id: 300, equipmentId: 3, name: "fiber1", portType: "direct_fiber" }],
        [400, { id: 400, equipmentId: 4, name: "fiber1", portType: "direct_fiber" }],
      ]),
      connections: [
        { id: 1, siteId: 2, portAId: 100, kind: "strand", strandId: 2, cableId: null, portBId: null, externalText: null, label: null },
        { id: 2, siteId: 2, portAId: 101, kind: "cable", strandId: null, cableId: 12, portBId: null, externalText: null, label: null },
        { id: 3, siteId: 2, portAId: 300, kind: "cable", strandId: null, cableId: 12, portBId: null, externalText: null, label: null },
        { id: 4, siteId: 2, portAId: 102, kind: "cable", strandId: null, cableId: 13, portBId: null, externalText: null, label: null },
        { id: 5, siteId: 2, portAId: 200, kind: "cable", strandId: null, cableId: 13, portBId: null, externalText: null, label: null },
        { id: 6, siteId: 2, portAId: 201, kind: "strand", strandId: 3, cableId: null, portBId: null, externalText: null, label: null },
        { id: 7, siteId: 3, portAId: 400, kind: "external", strandId: null, cableId: null, portBId: null, externalText: "Customer", label: null },
      ],
    };

    const hops = traceFromStart(graph, { type: "strand", id: 2 });
    expect(hops.map((h) => h.title)).toEqual([
      "Terminates at olt-pop",
      "FEED-1 — blue",
      "Splice in hub-box",
      "pt-in (FEED-1-blue)",
      "splitter-1",
    ]);
    expect(hops[1].isInterSite).toBe(true);
    expect(hops[4].kind).toBe("splitter");
    expect(hops[4].splitterPorts).toMatchObject([
      {
        portName: "out1",
        role: "output",
        connected: true,
        endpointEquipmentName: "ont-local",
        endpointPortName: "fiber1",
      },
      {
        portName: "out2",
        role: "output",
        connected: true,
        endpointEquipmentName: "splitter-2",
        endpointPortName: "in",
      },
      {
        portName: "out3",
        role: "output",
        connected: false,
      },
    ]);

    // Tracing from local ONT stops at splitter-1 showing input's furthest endpoint
    const fromOnt = traceFromStart(graph, { type: "port", id: 300 });
    expect(fromOnt.map((h) => h.title)).toEqual([
      "ont-local : fiber1",
      "Cable patch-1 (fiber_patch)",
      "splitter-1",
    ]);
    expect(fromOnt[2].splitterPorts).toMatchObject([
      {
        portName: "in",
        role: "input",
        connected: true,
        endpointTitle: "Terminates at olt-pop",
      },
    ]);
  });

  it("validates wireless links and traces PtP and PtMP wireless hops", () => {
    const sitesById = new Map([
      [1, { id: 1, name: "POP-A", clusterId: 1 }],
      [2, { id: 2, name: "Tower-B", clusterId: 1 }],
      [3, { id: 3, name: "Tower-C", clusterId: 1 }],
      [4, { id: 4, name: "Other-Cluster", clusterId: 2 }],
    ]);

    expect(
      validateWirelessLinkPlacement(
        { id: 10, name: "AP-1", type: "wireless_radio", siteId: 1 },
        { id: 10, name: "AP-1", type: "wireless_radio", siteId: 1 },
        sitesById,
        []
      )
    ).toMatch(/cannot link to itself/i);

    expect(
      validateWirelessLinkPlacement(
        { id: 10, name: "SW-1", type: "switch", siteId: 1 },
        { id: 11, name: "ST-1", type: "wireless_radio", siteId: 2 },
        sitesById,
        []
      )
    ).toMatch(/Wireless Radio/i);

    expect(
      validateWirelessLinkPlacement(
        { id: 10, name: "AP-1", type: "wireless_radio", siteId: 1 },
        { id: 12, name: "ST-Other", type: "wireless_radio", siteId: 4 },
        sitesById,
        []
      )
    ).toMatch(/different clusters/i);

    expect(
      validateWirelessLinkPlacement(
        { id: 10, name: "AP-1", type: "wireless_radio", siteId: 1 },
        { id: 11, name: "ST-1", type: "wireless_radio", siteId: 2 },
        sitesById,
        [{ id: 1, apEquipmentId: 10, stationEquipmentId: 11 }]
      )
    ).toMatch(/already exists/i);

    // PtP trace: Switch A -> PowerBeam A -> Wireless Link -> PowerBeam B -> Switch B
    const ptpGraph: TopologyGraph = {
      sites: new Map([
        [1, { id: 1, name: "POP-A" }],
        [2, { id: 2, name: "Tower-B" }],
      ]),
      cables: new Map(),
      strands: new Map(),
      spliceBoxes: new Map(),
      splices: [],
      equipment: new Map([
        [1, { id: 1, siteId: 1, name: "SW-A", type: "switch" }],
        [
          2,
          {
            id: 2,
            siteId: 1,
            name: "PBE-A",
            type: "wireless_radio",
            ssid: "PtP-AB",
            frequency: "5800 MHz",
            channelWidth: "40 MHz",
          },
        ],
        [
          3,
          {
            id: 3,
            siteId: 2,
            name: "PBE-B",
            type: "wireless_radio",
            ssid: "PtP-AB",
            frequency: "5800 MHz",
            channelWidth: "40 MHz",
          },
        ],
        [4, { id: 4, siteId: 2, name: "SW-B", type: "switch" }],
      ]),
      ports: new Map([
        [10, { id: 10, equipmentId: 1, name: "eth1", portType: "ethernet" }],
        [20, { id: 20, equipmentId: 2, name: "eth0", portType: "ethernet" }],
        [30, { id: 30, equipmentId: 3, name: "eth0", portType: "ethernet" }],
        [40, { id: 40, equipmentId: 4, name: "eth1", portType: "ethernet" }],
      ]),
      connections: [
        {
          id: 1,
          siteId: 1,
          portAId: 10,
          kind: "port",
          strandId: null,
          cableId: null,
          portBId: 20,
          externalText: null,
          label: null,
        },
        {
          id: 2,
          siteId: 2,
          portAId: 30,
          kind: "port",
          strandId: null,
          cableId: null,
          portBId: 40,
          externalText: null,
          label: null,
        },
      ],
      wirelessLinks: [
        {
          id: 100,
          name: "Backhaul POP-A ↔ Tower-B",
          apEquipmentId: 2,
          stationEquipmentId: 3,
        },
      ],
    };

    const ptpHops = traceFromStart(ptpGraph, { type: "port", id: 10 });
    expect(ptpHops.map((h) => h.kind)).toEqual([
      "port",
      "port",
      "wireless_link",
      "port",
      "port",
    ]);
    expect(ptpHops[2]).toMatchObject({
      kind: "wireless_link",
      isInterSite: true,
      farSiteId: 2,
      farSiteName: "Tower-B",
      title: "Backhaul POP-A ↔ Tower-B",
      subtitle: "SSID: PtP-AB · 5800 MHz · 40 MHz",
    });

    // PtMP trace from AP with 2 stations produces wireless_ap summary hop
    ptpGraph.sites.set(3, { id: 3, name: "Tower-C" });
    ptpGraph.equipment.set(5, {
      id: 5,
      siteId: 3,
      name: "NS-C",
      type: "wireless_radio",
    });
    ptpGraph.equipment.set(6, { id: 6, siteId: 3, name: "SW-C", type: "switch" });
    ptpGraph.ports.set(50, { id: 50, equipmentId: 5, name: "eth0", portType: "ethernet" });
    ptpGraph.ports.set(60, { id: 60, equipmentId: 6, name: "eth1", portType: "ethernet" });
    ptpGraph.connections.push({
      id: 3,
      siteId: 3,
      portAId: 50,
      kind: "port",
      strandId: null,
      cableId: null,
      portBId: 60,
      externalText: null,
      label: null,
    });
    ptpGraph.wirelessLinks!.push({
      id: 101,
      name: "PtMP POP-A ↔ Tower-C",
      apEquipmentId: 2,
      stationEquipmentId: 5,
    });

    const ptmpHops = traceFromStart(ptpGraph, { type: "port", id: 10 });
    expect(ptmpHops.map((h) => h.kind)).toEqual(["port", "port", "wireless_ap"]);
    expect(ptmpHops[2].wirelessStations).toHaveLength(2);
    expect(ptmpHops[2].wirelessStations).toMatchObject([
      {
        stationEquipmentName: "PBE-B",
        connected: true,
        endpointEquipmentName: "SW-B",
      },
      {
        stationEquipmentName: "NS-C",
        connected: true,
        endpointEquipmentName: "SW-C",
      },
    ]);
  });
});
