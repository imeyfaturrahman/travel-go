export function getActiveDestination(order: any) {
  if (order.status === "menuju_jemput") {
    return {
      lat: order.pickup_lat,
      lng: order.pickup_lng,
      name: order.pickup_name || "Titik Jemput",
      label: "Menuju Titik Jemput",
    };
  }
  return {
    lat: order.dest_lat,
    lng: order.dest_lng,
    name: order.dest_name || "Titik Tujuan",
    label: "Menuju Tempat Tujuan",
  };
}

export function buildGoogleMapsUrl(
  origin: { lat: number; lng: number },
  dest: { lat: number; lng: number }
) {
  return `https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${dest.lat},${dest.lng}&travelmode=driving`;
}