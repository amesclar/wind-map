import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MapView } from "./MapView";
import {
  WIND_COLOR_OPACITY,
  WIND_COLOR_OPACITY_ON_CHART,
  WIND_COLOR_PANE,
} from "./WindColorOverlay";
import {
  createdMarkers,
  currentMap,
  resetLeafletMock,
} from "../test/leafletMock";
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

describe("MapView shared wind grid (SCRUM-122)", () => {
  it("fetches once per view change while the barbs are shown", async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([]);
    render(<MapView {...baseProps} locations={[]} windOverlayVisible />);

    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(1));
    const map = currentMap();

    // Same viewport: the overlay and the map both re-render, but nothing refetches.
    map.fire("moveend");
    await new Promise((r) => setTimeout(r, 0));
    expect(api.fetchWindGrid).toHaveBeenCalledTimes(1);

    map.bounds = { south: 46, north: 50, west: -124, east: -120 };
    map.fire("moveend");
    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(2));
  });

  it("does not fetch the grid when no layer needs it", async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([]);
    render(
      <MapView {...baseProps} locations={[]} windOverlayVisible={false} />,
    );

    await new Promise((r) => setTimeout(r, 0));
    expect(api.fetchWindGrid).not.toHaveBeenCalled();
  });
});

describe("MapView wind color gradient (SCRUM-124)", () => {
  beforeEach(() => {
    // jsdom has no canvas backend, so the gradient layer draws nothing here; the drawing
    // itself is covered by WindColorOverlay.test.tsx.
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  });

  afterEach(() => vi.restoreAllMocks());

  it("draws the gradient, shows the legend, and shares the grid fetch", async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([]);
    render(<MapView {...baseProps} locations={[]} windColorOverlayVisible />);

    expect(screen.getByTestId("wind-color-legend")).toBeTruthy();
    // The barbs are off but the gradient still needs the grid, and asks for it once.
    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(1));
  });

  it("hides the barbs when only the gradient is on, and shows them again when toggled back (SCRUM-185)", async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([
      {
        latitude: 48,
        longitude: -122,
        wind_speed_knots: 12,
        wind_direction_deg: 180,
        temperature_f: 55,
      },
    ]);
    const { rerender } = render(
      <MapView {...baseProps} locations={[]} windColorOverlayVisible />,
    );

    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(1));
    // The gradient keeps the shared grid alive, but the barbs have their own toggle.
    await new Promise((r) => setTimeout(r, 0));
    expect(createdMarkers).toHaveLength(0);
    expect(screen.getByTestId("wind-color-legend")).toBeTruthy();

    rerender(
      <MapView
        {...baseProps}
        locations={[]}
        windColorOverlayVisible
        windOverlayVisible
      />,
    );
    await waitFor(() => expect(createdMarkers).toHaveLength(1));
  });

  it("keeps the legend hidden and fetches nothing when both layers are off", async () => {
    render(<MapView {...baseProps} locations={[]} />);

    expect(screen.queryByTestId("wind-color-legend")).toBeNull();
    await new Promise((r) => setTimeout(r, 0));
    expect(api.fetchWindGrid).not.toHaveBeenCalled();
  });

  it("draws the chart’s lighter gradient on any base when high contrast is on (SCRUM-213)", async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([
      {
        latitude: 48,
        longitude: -122,
        wind_speed_knots: 12,
        wind_direction_deg: 180,
        temperature_f: 55,
      },
    ]);
    // jsdom has no canvas backend; the opacity is written on each paint, so give it a 2D context.
    const context = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue({
        clearRect: vi.fn(),
        fillRect: vi.fn(),
      } as unknown as CanvasRenderingContext2D);
    const { rerender } = render(
      <MapView {...baseProps} locations={[]} windColorOverlayVisible />,
    );

    const canvas = () =>
      currentMap().panes[WIND_COLOR_PANE].querySelector(
        "canvas",
      ) as HTMLCanvasElement;
    await waitFor(() =>
      expect(canvas().style.opacity).toBe(String(WIND_COLOR_OPACITY)),
    );

    rerender(
      <MapView
        {...baseProps}
        locations={[]}
        windColorOverlayVisible
        windColorHighContrast
      />,
    );
    expect(canvas().style.opacity).toBe(String(WIND_COLOR_OPACITY_ON_CHART));
    context.mockRestore();
  });

  it("keeps the crisp outline on the barbs while the gradient is on", async () => {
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
        windOverlayVisible
        windColorOverlayVisible
      />,
    );

    await waitFor(() => expect(createdMarkers).toHaveLength(1));
    const html = (createdMarkers[0].icon as { html: string }).html;
    expect(html).toContain('data-barb-outline="true"');
    expect(html).not.toContain("wind-barb-halo");
  });
});
