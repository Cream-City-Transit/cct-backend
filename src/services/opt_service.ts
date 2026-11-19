import polyline from "@mapbox/polyline";

import type {
    RoutePoint,
    RouteRequest,
    RouteResult,
    TransportMode
} from "../types/routing.js";


const OTP_URL =
    process.env.OTP_URL ??
    "http://localhost:8080/otp/gtfs/v1";

type TransitSelector =
    {
        agencies?: string[];
        routes?: string[];
    };

const serviceFilters: Record<string, TransitSelector> =
    {
        "MCTS": {
            agencies: ["mcts:MCTS"]
        },

        "The Hop": {
            agencies: ["hop:1292"]
        },

        "Prowl Line": {
            routes: ["REPLACE_WITH_PROWL_ROUTE_GTFS_ID"] //Placeholder
        },

        "U-PARK": {
            routes: ["REPLACE_WITH_UPARK_ROUTE_GTFS_ID"] //Placeholder
        }
    };

const query = `
        query FindRoute(
            $origin: PlanLabeledLocationInput!,
            $destination: PlanLabeledLocationInput!,
            $modes: PlanModesInput,
            $preferences: PlanPreferencesInput,
        ) {
            planConnection(
                origin: $origin,
                destination: $destination,
                modes: $modes,
                preferences: $preferences,
                first: 3
            ) {
                routingErrors {
                    code
                    description
                    inputField
                }
                edges {
                    node {
                        duration
                        start
                        end

                        legs {
                            mode
                            duration
                            distance
                            
                            agency {
                                gtfsId
                                name
                            }

                            from {
                                name
                                lat
                                lon
                            }

                            to {
                                name
                                lat
                                lon
                            }

                            route {
                                gtfsId
                                shortName
                                longName
                                
                                agency {
                                    gtfsId
                                    name
                                }
                            }

                            steps {
                                relativeDirection
                                streetName
                                distance
                                lat
                                lon
                            }

                            legGeometry {
                                points
                            }
                        }
                    }
                }
            }
        }
    `;

export class OtpServiceError extends Error
{
    status: number;
    details?: unknown;


    constructor(
        message: string,
        status: number,
        details?: unknown
    ) {
        super(message);

        this.name = "OtpServiceError";
        this.status = status;
        this.details = details;
    }
}

function decodeGeometry(encoded: string): RoutePoint[]
{
    return polyline.decode(encoded).map(([lat,lon]) => ({lat,lon}));
}

function buildOtpModes(modes: TransportMode[]): Record<string, unknown>
{
    const selectedModes = modes.filter((mode:string) => mode !== "Bublr");

    const hasTransit = selectedModes.length > 0;

    const useBublr = modes.includes("Bublr");

    if(modes.length === 0)
    {
        return {
            direct: ["CAR"],
            directOnly: true
        };
    } else if (hasTransit && !useBublr) {
        return {
            transitOnly: true,

            transit: {
                access: ["WALK"],
                egress: ["WALK"],
                transfer: ["WALK"]
            }
        };
    } else if (hasTransit && useBublr) {
        return {
            direct: ["WALK", "BICYCLE_RENTAL"],
            transit: {
                access:["WALK", "BICYCLE_RENTAL"],
                egress: ["WALK", "BICYCLE_RENTAL"],
                transfer: ["WALK"]
            }
        };

    } else {
        return {
            direct: ["WALK", "BICYCLE_RENTAL"],
            directOnly: true,
        }
    }
}

function buildOtpPreferences(modes: TransportMode[]): Record<string, unknown> | undefined
{
    const selectedModes = modes.filter((mode:string) => mode !== "Bublr");

    if(selectedModes.length === 0)
    {
        return undefined;
    }

    const transitSelectors =
        selectedModes.map( service => {
            const selector = serviceFilters[service];

            if(!selector)
            {
                throw new OtpServiceError(`Transit service ${service} is not configured yet`,400);
            }

            return selector;
        });

    return {
        transit : {
            filters: [{include: transitSelectors}]
        },

        street: {
            walk: {
                reluctance: 4.0
            }
        }
    };
}

function buildVariables(request: RouteRequest)
{
    return {

        origin: {
            label: "Origin",

            location: {
                coordinate: {
                    latitude: request.originLat,
                    longitude: request.originLon
                }
            }
        },

        destination: {
            label: "Destination",

            location: {
                coordinate: {
                    latitude: request.destinationLat,
                    longitude: request.destinationLon
                }
            }
        },

        modes: buildOtpModes(request.modes),

        preferences: buildOtpPreferences(request.modes)
    };
}

function parseRoutes(planConnection: any): RouteResult[]
{
    return planConnection.edges.map((edge: any) =>
    {
        const itinerary = edge.node;

        return{
            duration: itinerary.duration,
            start: itinerary.start,
            end: itinerary.end,

            legs: itinerary.legs.map((leg: any) => ({
                mode: leg.mode,
                duration: leg.duration,
                distance: leg.distance,

                agency: leg.agency? {
                        gtfsId: leg.agency.gtfsId,
                        name: leg.agency.name
                    }
                    : null,

                from:{
                    name: leg.from.name,
                    lat: leg.from.lat,
                    lon: leg.from.lon,
                },

                to: {
                    name: leg.to.name,
                    lat: leg.to.lat,
                    lon: leg.to.lon,
                },

                route: leg.route ?{
                    shortName: leg.route.shortName,
                    longName: leg.route.longName,
                } : null,

                // turn-by-turn directions (OTP returns an empty list for transit legs)
                steps: (leg.steps ?? []).map((step: any) => ({
                    relativeDirection: step.relativeDirection,
                    streetName: step.streetName,
                    distance: step.distance,
                    lat: step.lat,
                    lon: step.lon,
                })),

                geometry: leg.legGeometry?.points ? decodeGeometry(leg.legGeometry.points) : []
            }))
        };
    });
}

export async function requestRoutes(request: RouteRequest): Promise<RouteResult[]>
{
    const variables = buildVariables(request);

    let otpResponse: Response;

    try {
        otpResponse = await fetch(
            OTP_URL,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    query,
                    variables
                })
            }
        );
    } catch (error) {
        console.error("Could not contact OTP:", error);
        throw new OtpServiceError("Could not contact OpenTripPlanner", 502);
    }

    if (!otpResponse.ok)
    {
        const text = await otpResponse.text();
        console.error("OTP HTTP error:", otpResponse.status, text);
        throw new OtpServiceError("OpenTripPlanner requst failed", 502, text);
    }

    const otpData = await otpResponse.json();

    if(Array.isArray(otpData.errors) && otpData.errors.length > 0)
    {
        console.error("OTP GraphQl Error:", otpData.errors);
        throw new OtpServiceError("OpenTripPlanner returned a Graph QL error", 502, otpData.errors);
    }

    const planConnection = otpData.data?.planConnection;

    if(!planConnection)
    {
        throw new OtpServiceError("OTP did not return PlanConnection", 502);
    }

    if(Array.isArray(planConnection.routingErrors) && planConnection.routingErrors.length > 0)
    {
        throw new OtpServiceError("OTP did generate a route", 400, planConnection.routingErrors);
    }

    return parseRoutes(planConnection);
}