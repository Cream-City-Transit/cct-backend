import "dotenv/config";

import express from "express";
import cors from "cors";

import polyline from "@mapbox/polyline";

const app = express();

const PORT = Number(process.env.PORT ?? 3000);

const OTP_URL =
    process.env.OTP_URL ??
    "http://localhost:8080/otp/gtfs/v1";

type RoutePoint =
{
    lat: number;
    lon: number;
};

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

function decodeGeometry(encoded: string): RoutePoint[]
{
    return polyline.decode(encoded).map(([lat,lon]) => ({lat,lon}));
}

app.use(cors());
app.use(express.json());

app.get("/api/health", (_req, res) => {
    res.json({
        status: "ok"
    });
});

app.post("/api/routes", async (req, res) => {

    const {
        originLat,
        originLon,
        destinationLat,
        destinationLon,
        modes
    } = req.body;


    //Validating coordinates
    if (
        typeof originLat !== "number" ||
        typeof originLon !== "number" ||
        typeof destinationLat !== "number" ||
        typeof destinationLon !== "number"
    ) {
        res.status(400).json({
            error:
                "originLat, originLon, destinationLat, " +
                "and destinationLon must all be numbers"
        });
        return;
    }

    //Validating transport modes
    const validModes = [
        "MCTS",
        "Prowl Line",
        "U-PARK",
        "The Hop",
        "Bublr"
    ];

    const selectedModes = modes.filter((mode:string) => mode !== "Bublr");
    const transitSelectors = selectedModes.map((service:string) => serviceFilters[service]);

    if(!Array.isArray(modes) || !modes.every(mode => typeof mode === "string"
    && validModes.includes(mode))) {
        res.status(400).json({
            error: "Invalid transport modes"
        });

        return;
    }


    //The following if statements check if the coordinates are geographically valid
    if (
        originLat < -90 ||
        originLat > 90 ||
        destinationLat < -90 ||
        destinationLat > 90
    ) {
        res.status(400).json({error: "Latitude must be between -90 and 90"});

        return;
    }


    if (
        originLon < -180 ||
        originLon > 180 ||
        destinationLon < -180 ||
        destinationLon > 180
    ) {
        res.status(400).json({error: "Longitude must be between -180 and 180"});

        return;
    }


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

                            legGeometry {
                                points
                            }
                        }
                    }
                }
            }
        }
    `;

    const hasTransit = selectedModes.length > 0;

    const useBublr = modes.includes("Bublr");

    let otpModes: Record<string, unknown>;

    if(modes.length === 0)
    {
        otpModes = {
            direct: ["CAR"],
            directOnly: true
        };
    } else if (hasTransit && !useBublr) {
        otpModes = {
            transitOnly: true,

            transit: {
                access: ["WALK"],
                egress: ["WALK"],
                transfer: ["WALK"]
            }
        };
    } else if (hasTransit && useBublr) {
        otpModes = {
            direct: ["WALK", "BICYCLE_RENTAL"],
            transit: {
                access:["WALK", "BICYCLE_RENTAL"],
                egress: ["WALK", "BICYCLE_RENTAL"],
                transfer: ["WALK"]
            }
        };

    } else {
        otpModes = {
            direct: ["WALK", "BICYCLE_RENTAL"],
            directOnly: true,
        }
    }

    const otpPreferences = hasTransit ? {
        transit : {
            filters: [{include: transitSelectors}]
        },

        street: {
            walk: {
                reluctance: 4.0
            }
        },

    } : undefined;

    //Converts the coordinates into an object OTP will accept
    const variables = {

        origin: {
            label: "Origin",

            location: {
                coordinate: {
                    latitude: originLat,
                    longitude: originLon
                }
            }
        },

        destination: {
            label: "Destination",

            location: {
                coordinate: {
                    latitude: destinationLat,
                    longitude: destinationLon
                }
            }
        },

        modes: otpModes,

        preferences: otpPreferences
    };


    try {

        //Sends GraphQL Query to OTP
        const otpResponse = await fetch(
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

        // This catches HTTP failures such as 404, 500, etc.
        if (!otpResponse.ok) {

            const text = await otpResponse.text();

            console.error("OTP HTTP error:", otpResponse.status, text);

            res.status(502).json({error: "OpenTripPlanner request failed"});

            return;
        }


        const otpData = await otpResponse.json();

        //GraphQL can return HTTP 200 while still containing GraphQL errors.
        if (
            typeof otpData === "object" &&
            otpData !== null &&
            "errors" in otpData
        ) {
            console.error("OTP GraphQL error:", otpData);

            res.status(502).json({
                error: "OpenTripPlanner returned a GraphQL error",
                details: otpData
            });

            return;
        }

        const data = otpData as any;

        const planConnection = data.data?.planConnection;

        if(!planConnection)
        {
            res.status(502).json({error: "OTP did not return PlanConnection"});
            return;
        }

        if(Array.isArray(planConnection.routingErrors) && planConnection.routingErrors.length > 0)
        {
            res.status(400).json({Error: "OTP did generate a route", routingErrors: planConnection.routingErrors});
            return;
        }

        const routes: RoutePoint[] =
            planConnection.edges.map((edge: any) =>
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

                        geometry: leg.legGeometry?.points ? decodeGeometry(leg.legGeometry.points) : []
                    }))
                };
            });

        res.json(routes);
    }
    catch (error) {
        console.error("Could not contact OTP:", error);

        res.status(502).json({error: "Could not contact OpenTripPlanner"});
    }
});

app.listen(PORT, () => {
    console.log(`CCT backend running on http://localhost:${PORT}`);
});
