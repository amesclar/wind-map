import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MapView } from "./MapView";
import { makeLocation } from "../test/fixtures";
import leaflet, {
  createdMarkers,
  createdPolylines,
  createdTileLayers,
  currentMap,
  markerAt,
  resetLeafletMock,
} from "../test/leafletMock";
import {
  CHART_BOUNDS,
  CHART_COVERAGE_MAX_LAT,
  CHART_EDGE_PANE,
  CHART_MIN_ZOOM,
  CHART_PANE,
  CHS_BOUNDS,
  CHS_COVERAGE_NOTICE,
  CHS_TILE_CLASS,
} from "./mapTiles";
import * as api from "../api/client";

vi.mock("leaflet", () => import("../test/leafletMock"));

// The Seamap style loads MapLibre on demand (SCRUM-206); its own module is covered by
// seamapLayer.test, so here only the mount, the pane and the cleanup matter.
const seamap = vi.hoisted(() => ({
  createSeamapLayer: vi.fn(),
  mountSeamapLayer: vi.fn(),
}));
vi.mock("./seamapLayer", () => seamap);

// The shared wind grid fetch lives in MapView (SCRUM-122).
vi.mock("../api/client", () => ({
  fetchWindGrid: vi.fn(),
  fetchPointTide: vi.fn(),
  parseQuotaExhausted: vi.fn(),
}));

beforeEach(() => {
  resetLeafletMock();
  vi.mocked(api.fetchWindGrid).mockReset();
  vi.mocked(api.fetchPointTide).mockReset();
});

const baseProps = {
  selectedLocation: null,
  onSelectLocation: () => {},
  weatherMap: {},
  tileLayerType: "carto_dark" as const,
  cartoApiKey: "",
  selectedModel: "best_match",
  windOverlayVisible: false,
  windColorOverlayVisible: false,
  selectedGridPoint: null,
  onGridPointSelect: () => {},
};

describe("MapView seamark overlay (SCRUM-175)", () => {
  const seamarkCalls = () =>
    leaflet.tileLayer.mock.calls.filter(
      ([, options]) =>
        (options as { pane?: string } | undefined)?.pane === "seamarkPane",
    );

  it("adds the OpenSeaMap layer into its own pane while the overlay is on, and removes it", async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([]);
    const { rerender } = render(
      <MapView {...baseProps} locations={[]} seamarksVisible />,
    );

    await waitFor(() => expect(seamarkCalls()).toHaveLength(1));
    expect(currentMap().createPane).toHaveBeenCalledWith("seamarkPane");
    expect(seamarkCalls()[0][0]).toContain("tiles.openseamap.org/seamark");
    const layer = leaflet.tileLayer.mock.results[
      leaflet.tileLayer.mock.calls.indexOf(seamarkCalls()[0])
    ].value as { remove: ReturnType<typeof vi.fn> };

    rerender(<MapView {...baseProps} locations={[]} seamarksVisible={false} />);
    await waitFor(() => expect(layer.remove).toHaveBeenCalled());
  });

  it("draws no seamarks on the paper chart and brings them back on another base (SCRUM-214)", async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([]);
    const { rerender } = render(
      <MapView
        {...baseProps}
        locations={[]}
        tileLayerType="paper_chart"
        seamarksVisible
      />,
    );

    await new Promise((r) => setTimeout(r, 0));
    expect(seamarkCalls()).toHaveLength(0);

    // Another base honours the stored preference without a reload.
    rerender(
      <MapView
        {...baseProps}
        locations={[]}
        tileLayerType="carto_dark"
        seamarksVisible
      />,
    );
    await waitFor(() => expect(seamarkCalls()).toHaveLength(1));

    // Back on the chart the layer goes again; the preference itself is untouched.
    rerender(
      <MapView
        {...baseProps}
        locations={[]}
        tileLayerType="paper_chart"
        seamarksVisible
      />,
    );
    await waitFor(() =>
      expect(
        createdTileLayers.filter(
          (layer) =>
            layer.options?.pane === "seamarkPane" &&
            layer.remove.mock.calls.length === 0,
        ),
      ).toHaveLength(0),
    );
  });

  it("adds no seamark layer when the overlay is off", async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([]);
    render(<MapView {...baseProps} locations={[]} />);

    await new Promise((r) => setTimeout(r, 0));
    expect(seamarkCalls()).toHaveLength(0);
  });
});

describe("MapView chart declutter (SCRUM-211)", () => {
  const barbs = () =>
    createdMarkers.filter((marker) =>
      ((marker.icon as { html?: string }).html ?? "").includes(
        "data-wind-barb",
      ),
    );

  it("drops grid barbs under a saved-location marker so its labelled barb reads", async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([
      {
        latitude: 48.5,
        longitude: -122,
        wind_speed_knots: 12,
        wind_direction_deg: 180,
        temperature_f: 55,
      },
      {
        latitude: 48,
        longitude: -121,
        wind_speed_knots: 20,
        wind_direction_deg: 90,
        temperature_f: 50,
      },
    ]);
    const location = makeLocation({ id: 3, latitude: 48.5, longitude: -122 });
    render(
      <MapView
        {...baseProps}
        locations={[location]}
        tileLayerType="paper_chart"
        windOverlayVisible
      />,
    );

    await waitFor(() => expect(barbs()).toHaveLength(1));
    expect(barbs()[0].latlng).toEqual([48, -121]);
    expect(markerAt(48.5, -122)).toBeDefined(); // the location marker itself stays
  });

  it("draws every grid barb on the other bases, keep-outs and thinning included", async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([
      {
        latitude: 48.5,
        longitude: -122,
        wind_speed_knots: 12,
        wind_direction_deg: 180,
        temperature_f: 55,
      },
      {
        latitude: 48,
        longitude: -121,
        wind_speed_knots: 20,
        wind_direction_deg: 90,
        temperature_f: 50,
      },
    ]);
    const location = makeLocation({ id: 3, latitude: 48.5, longitude: -122 });
    render(
      <MapView {...baseProps} locations={[location]} windOverlayVisible />,
    );

    await waitFor(() => expect(barbs()).toHaveLength(2));
  });
});

describe("MapView CHS chart base (SCRUM-342)", () => {
  const chsLayer = () =>
    createdTileLayers.find((layer) => layer.kind === "wms")!;

  it("mounts the CHS chart over its Canadian coverage box, in EPSG:4326", () => {
    render(<MapView {...baseProps} locations={[]} tileLayerType="chs_chart" />);

    const chart = chsLayer();
    expect(chart.url).toContain("ENC_MaritimeChartService");
    expect(chart.options?.pane).toBe(CHART_PANE);
    expect(chart.options?.minZoom).toBe(CHART_MIN_ZOOM);
    // The identity of the CRS object is what makes Leaflet send a lat,lon BBOX.
    expect(chart.options?.crs).toBe(leaflet.CRS.EPSG4326);
    expect(chart.options?.className).toBe(CHS_TILE_CLASS);
    const bounds = chart.options?.bounds as {
      getSouth: () => number;
      getNorth: () => number;
    };
    expect(bounds.getSouth()).toBe(CHS_BOUNDS.south);
    expect(bounds.getNorth()).toBe(CHS_BOUNDS.north);
  });

  it("draws no 49.6 N rule and names Canadian coverage when the view leaves it", async () => {
    render(<MapView {...baseProps} locations={[]} tileLayerType="chs_chart" />);
    const map = currentMap();

    await new Promise((r) => setTimeout(r, 0));
    expect(
      createdPolylines.filter((line) => line.remove.mock.calls.length === 0),
    ).toHaveLength(0);
    // The mock view (47-49 N, 123-121 W) sits inside the CHS box, so nothing is said.
    expect(screen.queryByTestId("chart-coverage-notice")).toBeNull();

    act(() => {
      map.bounds = { south: 37, north: 39, west: -123, east: -121 };
      map.fire("moveend");
    });
    expect(screen.getByTestId("chart-coverage-notice").textContent).toBe(
      CHS_COVERAGE_NOTICE,
    );
    expect(screen.queryByTestId("chart-edge-notice")).toBeNull();
  });
});

describe("MapView chart edge treatment (SCRUM-215)", () => {
  // The effect can be invoked twice by the test renderer; only the rule still on the map counts.
  const liveBoundary = () =>
    createdPolylines.filter((line) => line.remove.mock.calls.length === 0);

  it("draws the 49.6 N rule across the coverage box, only while the chart is selected", async () => {
    const { rerender } = render(
      <MapView {...baseProps} locations={[]} tileLayerType="paper_chart" />,
    );

    await waitFor(() => expect(liveBoundary()).toHaveLength(1));
    const boundary = liveBoundary()[0];
    expect(boundary.latlngs).toEqual([
      [CHART_BOUNDS.north, CHART_BOUNDS.west],
      [CHART_BOUNDS.north, CHART_BOUNDS.east],
    ]);
    expect(boundary.options.pane).toBe(CHART_EDGE_PANE);
    expect(boundary.options.dashArray).toBe("6 6");
    expect(boundary.options.interactive).toBe(false);
    // Above the tiles and below the depth shading, so soundings stay under the gradient only.
    expect(currentMap().panes[CHART_EDGE_PANE].style.zIndex).toBe("206");
    expect(currentMap().panes[CHART_EDGE_PANE].style.pointerEvents).toBe(
      "none",
    );

    rerender(
      <MapView {...baseProps} locations={[]} tileLayerType="carto_dark" />,
    );
    expect(boundary.remove).toHaveBeenCalled();
  });

  it("names the limit while the view crosses it, and stays quiet on either side", async () => {
    render(
      <MapView {...baseProps} locations={[]} tileLayerType="paper_chart" />,
    );
    const map = currentMap();

    // The mock view (47-49 N) sits entirely on charted water.
    await waitFor(() => expect(liveBoundary()).toHaveLength(1));
    expect(screen.queryByTestId("chart-edge-notice")).toBeNull();

    act(() => {
      map.bounds = { south: 48.5, north: 50.5, west: -124, east: -122 };
      map.fire("moveend");
    });
    expect(screen.getByTestId("chart-edge-notice").textContent).toContain(
      "49.6° N",
    );
    expect(screen.queryByTestId("chart-coverage-notice")).toBeNull();

    // Fully north of the clip: the coverage chip already explains that, so the edge one steps aside.
    act(() => {
      map.bounds = { south: 50, north: 51, west: -124, east: -122 };
      map.fire("moveend");
    });
    expect(screen.queryByTestId("chart-edge-notice")).toBeNull();
    expect(screen.getByTestId("chart-coverage-notice")).toBeTruthy();
  });

  it("shows no edge rule or notice on the other bases", async () => {
    render(<MapView {...baseProps} locations={[]} />);

    await new Promise((r) => setTimeout(r, 0));
    expect(liveBoundary()).toHaveLength(0);
    expect(screen.queryByTestId("chart-edge-notice")).toBeNull();
  });
});

describe("MapView paper chart base (SCRUM-203)", () => {
  const chartLayer = () =>
    createdTileLayers.find((layer) => layer.kind === "wms")!;

  it("mounts a CARTO substrate plus one clipped chart layer in its own pane", () => {
    render(
      <MapView {...baseProps} locations={[]} tileLayerType="paper_chart" />,
    );

    // SCRUM-301: the substrate is the CARTO base, never the OpenStreetMap volunteer tiles.
    const substrate = createdTileLayers.find((layer) => layer.kind === "xyz")!;
    expect(substrate.url).toContain("basemaps.cartocdn.com");
    expect(substrate.url).not.toContain("tile.openstreetmap.org");
    expect(substrate.options?.className).toBeUndefined();

    const chart = chartLayer();
    expect(chart.url).toContain("NOAAChartDisplay");
    expect(chart.options?.className).toBe("noaa-chart-tiles");
    expect(chart.options?.pane).toBe(CHART_PANE);
    expect(chart.options?.minZoom).toBe(CHART_MIN_ZOOM);
    const bounds = chart.options?.bounds as { getNorth: () => number };
    expect(bounds.getNorth()).toBe(CHART_COVERAGE_MAX_LAT);

    const pane = currentMap().panes[CHART_PANE];
    expect(pane.style.zIndex).toBe("205");
    expect(pane.style.pointerEvents).toBe("none");
  });

  it("replaces both layers when another base is chosen", () => {
    const { rerender } = render(
      <MapView {...baseProps} locations={[]} tileLayerType="paper_chart" />,
    );
    const substrate = createdTileLayers.find((layer) => layer.kind === "xyz")!;
    const chart = chartLayer();

    rerender(
      <MapView {...baseProps} locations={[]} tileLayerType="carto_dark" />,
    );

    expect(substrate.remove).toHaveBeenCalled();
    expect(chart.remove).toHaveBeenCalled();
    // No live chart layer is left behind.
    expect(
      createdTileLayers.filter(
        (layer) => layer.kind === "wms" && layer.remove.mock.calls.length === 0,
      ),
    ).toHaveLength(0);
  });

  it("zooms to the chart floor when the mode is selected below it, and leaves a deeper view alone", () => {
    const { rerender } = render(
      <MapView {...baseProps} locations={[]} tileLayerType="carto_dark" />,
    );
    const map = currentMap();

    // The app opens around z10, where the chart would not draw at all.
    map.zoom = CHART_MIN_ZOOM - 2;
    rerender(
      <MapView {...baseProps} locations={[]} tileLayerType="paper_chart" />,
    );
    expect(map.setZoom).toHaveBeenCalledWith(CHART_MIN_ZOOM);

    map.setZoom.mockClear();
    rerender(
      <MapView {...baseProps} locations={[]} tileLayerType="carto_dark" />,
    );
    map.zoom = CHART_MIN_ZOOM + 1;
    rerender(
      <MapView {...baseProps} locations={[]} tileLayerType="paper_chart" />,
    );
    expect(map.setZoom).not.toHaveBeenCalled();
  });

  it("explains the missing chart north of the clip and below the zoom floor only", () => {
    render(
      <MapView {...baseProps} locations={[]} tileLayerType="paper_chart" />,
    );
    expect(screen.queryByTestId("chart-coverage-notice")).toBeNull();

    const map = currentMap();
    act(() => {
      map.bounds = { south: 50.2, north: 51.5, west: -124, east: -122 };
      map.fire("moveend");
    });
    expect(screen.getByTestId("chart-coverage-notice")).toBeTruthy();

    act(() => {
      map.bounds = { south: 47, north: 49, west: -123, east: -121 };
      map.zoom = CHART_MIN_ZOOM - 1;
      map.fire("zoomend");
    });
    expect(screen.getByTestId("chart-coverage-notice")).toBeTruthy();

    act(() => {
      map.zoom = CHART_MIN_ZOOM;
      map.fire("zoomend");
    });
    expect(screen.queryByTestId("chart-coverage-notice")).toBeNull();
  });

  it("haloes the barbs and inverts the selected ring on the light base", async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([
      {
        latitude: 48,
        longitude: -122,
        wind_speed_knots: 12,
        wind_direction_deg: 180,
        temperature_f: 55,
      },
    ]);
    render(
      <MapView
        {...baseProps}
        locations={[]}
        tileLayerType="paper_chart"
        windOverlayVisible
        selectedGridPoint={{ latitude: 48, longitude: -122 }}
      />,
    );

    await waitFor(() => expect(createdMarkers).toHaveLength(1));
    const html = (createdMarkers[0].icon as { html: string }).html;
    expect(html).toContain('data-barb-outline="true"');
    // White would disappear on white water: the chart base draws the ring dark (SCRUM-203).
    expect(html).toContain("box-shadow:0 0 0 2px #161b22");
  });
});

describe("MapView chart tile failures (SCRUM-217)", () => {
  const chartLayerMock = () =>
    createdTileLayers.find(
      (layer) =>
        layer.kind === "wms" && layer.url?.includes("NOAAChartDisplay"),
    )!;

  it("ignores a single stray tile", () => {
    render(
      <MapView {...baseProps} locations={[]} tileLayerType="paper_chart" />,
    );

    act(() => {
      chartLayerMock().fire("tileerror");
      chartLayerMock().fire("load");
    });

    expect(screen.queryByTestId("chart-tile-error-notice")).toBeNull();
  });

  it("shows the notice and its retry once a batch fails, and clears it on a clean batch", () => {
    render(
      <MapView {...baseProps} locations={[]} tileLayerType="paper_chart" />,
    );

    act(() => {
      const chart = chartLayerMock();
      chart.fire("tileerror");
      chart.fire("tileerror");
      chart.fire("tileerror");
      // The load that follows an outage's failed tiles must not hide the notice again.
      chart.fire("load");
    });

    expect(screen.getByTestId("chart-tile-error-notice")).toBeTruthy();
    expect(screen.getByTestId("chart-retry")).toBeTruthy();

    // A recovered service clears it without the user doing anything.
    act(() => chartLayerMock().fire("load"));
    expect(screen.queryByTestId("chart-tile-error-notice")).toBeNull();
  });

  it("rebuilds the chart layer when Retry is clicked", async () => {
    render(
      <MapView {...baseProps} locations={[]} tileLayerType="paper_chart" />,
    );

    act(() => {
      const chart = chartLayerMock();
      chart.fire("tileerror");
      chart.fire("tileerror");
      chart.fire("tileerror");
    });

    fireEvent.click(screen.getByTestId("chart-retry"));

    await waitFor(() =>
      expect(
        createdTileLayers.filter((layer) => layer.kind === "wms"),
      ).toHaveLength(2),
    );
    const [first, second] = createdTileLayers.filter(
      (layer) => layer.kind === "wms",
    );
    expect(first.remove).toHaveBeenCalled();
    expect(second.url).toContain("NOAAChartDisplay");
    expect(screen.queryByTestId("chart-tile-error-notice")).toBeNull();
  });
});
