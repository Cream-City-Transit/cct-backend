import {Router} from "express";
import {getLandmarks} from "../services/landmarkService";

const router = Router();

router.get('/', 
        async (req, res) => {
            const south = Number(req.query.south);
            const west = Number(req.query.west);
            const north = Number(req.query.north);
            const east = Number(req.query.east);
            
            
            if(!Number.isFinite(south)||
            !Number.isFinite(west) ||
            !Number.isFinite(north) ||
            !Number.isFinite(east))
            {
                res.status(400).json({error: "south, west, north, and east are required"});
                return;
            }

            if(south < -90 ||
            north > 90 ||
            south >= north)
            {
                res.status(400).json({error:"Invalid latitude bounds"});
                return;
            }

            if(west < -180 ||
                east > 180 ||
                west >= east)
            {
                res.status(400).json({error:"Invalid longitude bounds"});
                return;
            }
            
            try{
                const landmarks = await getLandmarks({south,west,north,east});

                res.json(landmarks);
            } catch (error) {
                console.error("Landmarks error:", error);

                res.status(502).json({error:"Could not get landmarks"});
            }
        }
    );

export default router;