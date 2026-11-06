import "dotenv/config";

import express from "express";
import cors from "cors";

import routingRouter from "./routes/routing";
import landmarkRouter from "./routes/landmarks"

import {refreshLandmarks} from "./services/landmarkService";

const app = express();

const PORT = Number(process.env.PORT ?? 3000);

app.use(cors());
app.use(express.json());

app.get("/api/health", (_req, res) => {
    res.json({
        status: "ok"
    });
});

app.use("/api/routes", routingRouter);
app.use("/api/landmarks", landmarkRouter);

app.listen(PORT, () => {
    console.log(`CCT backend running on http://localhost:${PORT}`);

    refreshLandmarks().catch((error) =>
        {console.error("Could not initialize landmarks", error)})
});
