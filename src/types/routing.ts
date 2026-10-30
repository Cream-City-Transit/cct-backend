export const VALID_TRANSPORT_MODES = [
    "MCTS",
    "Prowl Line",
    "U-PARK",
    "The Hop",
    "Bublr"
] as const;


export type TransportMode =
    typeof VALID_TRANSPORT_MODES[number];


export type RouteRequest = {
    originLat: number;
    originLon: number;

    destinationLat: number;
    destinationLon: number;

    modes: TransportMode[];
};


export type RoutePoint = {
    lat: number;
    lon: number;
};


export type RouteAgency = {
    gtfsId: string;
    name: string;
};


export type RouteInfo = {
    gtfsId: string;
    shortName: string | null;
    longName: string | null;
};


export type RouteLeg = {
    mode: string;
    duration: number;
    distance: number;

    agency: RouteAgency | null;

    from: {
        name: string;
        lat: number;
        lon: number;
    };

    to: {
        name: string;
        lat: number;
        lon: number;
    };

    route: RouteInfo | null;

    geometry: RoutePoint[];
};


export type RouteResult = {
    duration: number;
    start: string;
    end: string;

    legs: RouteLeg[];
};