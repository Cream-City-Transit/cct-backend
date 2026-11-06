import {Router} from "express";
import path from "node:path";

const OTP_DIRECTORY = path.join(process.cwd(), "otp");
const STOPS_OUTPUT_DIRECTORY = path.join(OTP_DIRECTORY, "stops.json");

const router = Router();

router.post("/",(req, res) => {
    res.sendFile(STOPS_OUTPUT_DIRECTORY, (error) => {
        if (error) {
            res.status(500).json({error: "Failed to send JSON file"});
        }
    })
})
export default router;