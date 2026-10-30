import "dotenv/config";

import express from "express";
import cors from "cors";

import routingRouter from "./routes/routing";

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

app.listen(PORT, () => {
    console.log(`CCT backend running on http://localhost:${PORT}`);
});
