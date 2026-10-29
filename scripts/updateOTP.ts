import {access, readdir} from "node:fs/promises";

import childProcess from "node:child_process";

import path from "path";

const OTP_IMAGE = "docker.io/opentripplanner/opentripplanner:2.10.0";

const OTP_BUILD_MEMORY = "-Xmx8g";

const OTP_DIRECTORY = path.join(process.cwd(), "otp");

const GRAPH_FILE = path.join(OTP_DIRECTORY, "graph.obj");

export async function graphExists(): Promise<boolean>
{
    try
    {
        await access(GRAPH_FILE);

        return true;
    }
    catch
    {
        return false;
    }
}

async function OSMExists(): Promise<void>
{
    const files = await readdir(OTP_DIRECTORY);

    const osmFile = files.find(
        (file) => file.toLowerCase().endsWith(".osm.pbf"));

    if(osmFile === undefined)
        throw new Error("osm.pbf file doesn't exist");

    console.log("Using OSM file: " + osmFile);

}

async function gtfsExists(): Promise<void>
{
    const files = await readdir(OTP_DIRECTORY);

    const mctsExists = files.includes("mcts-gtfs.zip");
    const hopExists = files.includes("hop-gtfs.zip");

    if(!mctsExists)
        throw new Error("mcts-gtfs.zip doesn't exist");
    if(!hopExists)
        throw new Error("hop-gtfs.zip doesn't exist");
}

export async function buildOTPGraph(): Promise<void>
{
    console.log("\nAttempting build of OTP Graph")

    await OSMExists();
    await gtfsExists();

    const dockerArgs = ["run", "--rm", "-e", `JAVA_TOOL_OPTIONS=${OTP_BUILD_MEMORY}`, "-v",
    `${OTP_DIRECTORY}:/var/opentripplanner:Z`, OTP_IMAGE, "--build", "--save"];

    console.log("\nStarting OTP Graph build...");

    console.log("OTP IMAGE: " + OTP_IMAGE);
    console.log("OTP DIRECTORY: " + OTP_DIRECTORY + "\n");

    await new Promise<void>((resolve, reject) =>
    {
        const dockerProcess =
            childProcess.spawn("docker", dockerArgs, { stdio: "inherit" });

        dockerProcess.on("error", (err) =>
        {
            reject(new Error("Could not start Docker: " + err));
        });

        dockerProcess.on("close", existCode =>
        {
            if (existCode === 0)
                resolve();
            else
            {
                reject(new Error("OTP Graph build failed.\n" +
                    "Docker exited with : " + existCode));
            }
        });

    });

    if(!await graphExists())
        throw new Error("OTP reported success but graph.obj is not found");

    console.log("\nOTP graph built successfully!");
}


