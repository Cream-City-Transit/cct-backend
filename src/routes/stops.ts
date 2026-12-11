import {Router} from "express";
import path from "node:path";

const OTP_DIRECTORY = path.join(process.cwd(), "otp");
const MCTS_STOPS_OUTPUT_DIRECTORY = path.join(OTP_DIRECTORY, "mcts_stops.json");
const HOP_STOPS_OUTPUT_DIRECTORY = path.join(OTP_DIRECTORY, "hop_stops.json");
const UWM_STOPS_OUTPUT_DIRECTORY = path.join(OTP_DIRECTORY, "uwm_stops.json")

const router = Router();

router.post("/",(req, res) => {
    console.log(req.body);
    const {agency_id} = req.body;
    if (typeof agency_id !== 'string' || agency_id.trim() === '') {
        return res.status(400).json({ error: 'must be a non empty string' });
    }
    let path: string;
    if (agency_id === 'mcts_routes') {
        path = MCTS_STOPS_OUTPUT_DIRECTORY;
    } else if (agency_id === 'hop_routes') {
        path = HOP_STOPS_OUTPUT_DIRECTORY;
    } else {
        path = UWM_STOPS_OUTPUT_DIRECTORY;
    }
    res.sendFile(path, (error) => {
        if (error) {
            res.status(500).json({error: "Failed to send JSON file"});
        }
    })
})
export default router;
