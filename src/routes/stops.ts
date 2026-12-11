import {Router} from "express";
import path from "node:path";

const OTP_DIRECTORY = path.join(process.cwd(), "otp");
const MCTS_STOPS_OUTPUT_DIRECTORY = path.join(OTP_DIRECTORY, "mcts_stops.json");
const HOP_STOPS_OUTPUT_DIRECTORY = path.join(OTP_DIRECTORY, "hop_stops.json");

const router = Router();

router.post("/",(req, res) => {
    console.log(req.body);
    const {agency_id} = req.body;
    if (typeof agency_id !== 'string' || agency_id.trim() === '') {
        return res.status(400).json({ error: 'must be a non empty string' });
    }
    const path = agency_id === 'mcts_routes' ? MCTS_STOPS_OUTPUT_DIRECTORY : HOP_STOPS_OUTPUT_DIRECTORY;
    res.sendFile(path, (error) => {
        if (error) {
            res.status(500).json({error: "Failed to send JSON file"});
        }
    })
})
export default router;