import {access} from "node:fs/promises";
import childProcess from "node:child_process";
import path from "node:path";

const OTP_IMAGE = "docker.io/opentripplanner/opentripplanner:2.10.0";
const OTP_RUN_MEMORY = "-Xmx4g";
const OTP_DIRECTORY = path.join(process.cwd(), "otp");
const GRAPH_FILE = path.join(OTP_DIRECTORY, "graph.obj");


async function graphExists():Promise<void>
{
    try
    {
        await access(GRAPH_FILE);
    }
    catch
    {
        throw new Error("graph does not exist. Run 'npm run otp:build' first");
    }
}

async function runOTP():Promise<void>
{
    console.log("Preparing to start OpenTripPlanner...\n");

    await graphExists();

    const dockerArgs = ["run", "--rm", "-i", "-t","-p", "8080:8080", "-e",
        `JAVA_TOOL_OPTIONS=${OTP_RUN_MEMORY}`, "-v",
        `${OTP_DIRECTORY}:/var/opentripplanner:Z`, OTP_IMAGE, "--load", "--serve"];


    console.log("OTP IMAGE: " + OTP_IMAGE);
    console.log("Press CTRL+C to stop OpenTripPlanner.\n");

    await new Promise<void>(
        (resolve, reject) =>
        {
            const dockerProcess = childProcess.spawn("docker", dockerArgs, {stdio: "inherit"});

            dockerProcess.on("error", (err) =>
            {new Error("Could not start OpenTripPlanner: " + err);});

            dockerProcess.on("close", exitCode =>
            {
                if(exitCode === 0 || exitCode === null)
                {
                    resolve();
                    return;
                }

                reject(new Error("OpenTripPlanner stopped with exitCode: " + exitCode));

            })
        }
    )
}

runOTP().catch((error:unknown) =>
{
    console.error("Failed to start OpenTripPlanner: " + error);
    process.exitCode = 1;
});

