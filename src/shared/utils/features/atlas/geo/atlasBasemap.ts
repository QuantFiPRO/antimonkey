import { geoGraticule, geoPath } from "d3-geo";
import { feature, mesh } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
// `?url`: Vite ships each topology as its own static asset and hands back its
// URL, so the geometry stays out of the JS bundle, loads only when the Atlas
// opens, and resolves the same way in the desktop build and on the web.
import countriesCoarseUrl from "world-atlas/countries-110m.json?url";
import countriesFineUrl from "world-atlas/countries-50m.json?url";
import usStatesUrl from "us-atlas/states-10m.json?url";
import { atlasProjection } from "./atlasGeo";
import { ATLAS_ADVERSARIES } from "../../../../data/atlas/inventory/atlasCoverage";

/**
 * The Atlas base map as SVG path strings in the plane (see atlasGeo.ts).
 *
 * Two resolutions of the same Natural Earth coastlines: 1:110m is ~8k points
 * and cheap to redraw every frame of a pan or a flight; 1:50m is ~80k points,
 * drawn only once the map settles zoomed in, where the coarse coast would show
 * its corners. US state lines come from the Census 1:10m cut. All public
 * domain, all bundled — nothing is fetched from outside the app.
 */

export interface BasemapLayer {
  /** Land fill with its coastline. */
  land: string;
  /** Shared country borders, each drawn once. */
  borders: string;
  adversaries: { id: string; path: string }[];
}

export interface BasemapFrame {
  sphere: string;
  graticule: string;
}

type CountriesTopology = Topology<{ countries: GeometryCollection; land: GeometryCollection }>;
type StatesTopology = Topology<{ states: GeometryCollection; nation: GeometryCollection }>;

// Two decimals of a plane unit is ~0.4px at the deepest zoom.
const path = () => geoPath(atlasProjection()).digits(2);

async function fetchTopology<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Basemap ${url} returned HTTP ${response.status}`);
  return (await response.json()) as T;
}

function buildLayer(topology: CountriesTopology): BasemapLayer {
  const draw = path();
  const excluded = new Set(ATLAS_ADVERSARIES.map(country => country.id));
  const adversaries: BasemapLayer["adversaries"] = [];
  for (const country of feature(topology, topology.objects.countries).features) {
    if (excluded.has(String(country.id))) adversaries.push({ id: String(country.id), path: draw(country) ?? "" });
  }
  return {
    land: draw(feature(topology, topology.objects.land)) ?? "",
    borders: draw(mesh(topology, topology.objects.countries, (a, b) => a !== b)) ?? "",
    adversaries,
  };
}

// One load per session: the Atlas can be left and reopened without a refetch.
let coarse: Promise<BasemapLayer> | null = null;
let fine: Promise<BasemapLayer> | null = null;
let states: Promise<string> | null = null;
let frame: BasemapFrame | null = null;

/** Forget a failed load so the next visit tries again. */
function retryable<T>(promise: Promise<T>, reset: () => void): Promise<T> {
  promise.catch(reset);
  return promise;
}

export function loadCoarseLayer(): Promise<BasemapLayer> {
  coarse ??= retryable(fetchTopology<CountriesTopology>(countriesCoarseUrl).then(buildLayer), () => {
    coarse = null;
  });
  return coarse;
}

export function loadFineLayer(): Promise<BasemapLayer> {
  fine ??= retryable(fetchTopology<CountriesTopology>(countriesFineUrl).then(buildLayer), () => {
    fine = null;
  });
  return fine;
}

/** Interior state lines only — the coast and the Canada/Mexico borders come from the country layers. */
export function loadStateLines(): Promise<string> {
  states ??= retryable(
    fetchTopology<StatesTopology>(usStatesUrl).then(
      (topology) => path()(mesh(topology, topology.objects.states, (a, b) => a !== b)) ?? "",
    ),
    () => {
      states = null;
    },
  );
  return states;
}

/** The globe's outline and a 10° graticule; computed, not fetched. */
export function basemapFrame(): BasemapFrame {
  if (!frame) {
    const draw = path();
    frame = {
      sphere: draw({ type: "Sphere" }) ?? "",
      graticule: draw(geoGraticule().step([10, 10])()) ?? "",
    };
  }
  return frame;
}
