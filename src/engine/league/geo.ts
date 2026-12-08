const EARTH_RADIUS_MILES = 3958.8
const rad = (deg: number) => (deg * Math.PI) / 180

interface Point { lat: number; lon: number }

// Great-circle distance (haversine)
export function distanceMiles(a: Point, b: Point): number {
  const dLat = rad(b.lat - a.lat)
  const dLon = rad(b.lon - a.lon)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.sqrt(h))
}

// Simple average: fine for a cluster of nearby cities. Needs at least one point.
export function centroid(points: Point[]): Point {
  const n = points.length
  return {
    lat: points.reduce((sum, p) => sum + p.lat, 0) / n,
    lon: points.reduce((sum, p) => sum + p.lon, 0) / n,
  }
}
