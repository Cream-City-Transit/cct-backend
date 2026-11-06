import {Router} from "express";
import {STOPS_OUTPUT_DIRECTORY} from "../../scripts/updateGTFS";

const router = Router();

router.post("/",(req, res) => {
    res.sendFile(STOPS_OUTPUT_DIRECTORY, (error) => {
        if (error) {
            res.status(500).json({error: "Failed to send JSON file"});
        }
    })
})
export default router;