import {Router} from "express";
import {OtpServiceError, requestRoutes} from "../services/opt_service";
import {VALID_TRANSPORT_MODES} from "../types/routing";
import type{TransportMode} from "../types/routing";

const router = Router();

function isTransportMode(value:unknown): value is TransportMode
{
    return (typeof value === "string" && (VALID_TRANSPORT_MODES as readonly string[]).includes(value));
}

router.post("/",
    async (req, res) =>
    {
        const {
            originLat,
            originLon,
            destinationLat,
            destinationLon,
            modes
        } = req.body ?? {};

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

        if(!Array.isArray(modes) || !modes.every(isTransportMode)) {
            res.status(400).json({
                error: "Invalid transport modes"
            });

            return;
        }

        try{
            const routes =
                await requestRoutes({
                    originLat,
                    originLon,

                    destinationLat,
                    destinationLon,

                    modes
                });

            res.json(routes);
        } catch (error) {
            if(error instanceof OtpServiceError) {
                res.status(error.status).json({error:error.message, details: error.details});
                return;
            }

            console.error("Unexpected routing error: ", error);

            res.status(500).json({error: "Unexpected routing error"});
        }
    });
export default router;

