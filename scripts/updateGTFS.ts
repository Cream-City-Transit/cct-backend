import {mkdir, writeFile, readFile, rename, rm, stat, utimes} from "node:fs/promises";

import path from "node:path";

import {graphExists, buildOTPGraph} from "./updateOTP.js";

import {Readable} from "node:stream";

import AdmZip from "adm-zip";

import csv from "csv-parser";

import {parse} from "csv-parse";
import {transform} from "stream-transform";
import {stringify} from "csv-stringify";

import {text} from "node:stream/consumers";

const MCTS_GTFS_URL = "https://kamino.mcts.org/gtfs/google_transit.zip";

const HOP_GTFS_URL = "https://thehopmke.transloc.com/Secure/Admin/Reports/GTFSDownload.aspx";

const OTP_DIRECTORY = path.join(process.cwd(), "otp");

const MCTS_GTFS_PATH = path.join(OTP_DIRECTORY, "mcts-gtfs.zip");

const HOP_GTFS_PATH = path.join(OTP_DIRECTORY, "hop-gtfs.zip");

export const STOPS_OUTPUT_DIRECTORY = path.join(OTP_DIRECTORY, "stops.json");

async function getLastModified(filename: string): Promise<Date | null> {
    try {
        return (await stat(filename)).mtime;
    } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
        else throw e;
    }
}

async function updateGtfsFeed(name: string, url: string, destination: string): Promise<Boolean>
{
    console.log(`Checking ${name}...\n`);

    const head = await fetch(url, { method: "HEAD" });

    if (!head.ok) throw new Error(`${name} HEAD failed: ${head.status} ${head.statusText}`);

    // seems like the hop data lacks Last-Modified, download it at most once a week instead
    const lastModified = head.headers.get("Last-Modified");
    const newModified = new Date(lastModified ?? Date.now() - 604800000);
    const existingModified = await getLastModified(destination);

    if (existingModified !== null && existingModified.getTime() >= newModified.getTime()) {
        console.log(`${name}: No changes needed`);
        return false;
    }

    const response = await fetch(url);

    if(!response.ok) throw new Error(`${name} download failed: ${response.status} ${response.statusText}`);

    const Arraybuffer = await response.arrayBuffer();
    const downloaded = Buffer.from(Arraybuffer);

    const tempFile = `${destination}.tmp`;

    await writeFile(tempFile, downloaded);

    //force: true, makes it work even if there is no file
    await rm(destination, {force: true});
    await rename(tempFile, destination);
    if (lastModified !== null) await utimes(destination, newModified, newModified); // don't backdate hop data

    console.log(`${name}: Name change successful`);

    return true;
}

async function fixGTFSErrors(): Promise<void> {
    const ROUTES_PATH = "routes.txt";

    const hopZip = new AdmZip(HOP_GTFS_PATH);
    const hopMtime = await getLastModified(HOP_GTFS_PATH) ?? new Date();
    const mctsZip = new AdmZip(MCTS_GTFS_PATH);
    const mctsMtime = await getLastModified(MCTS_GTFS_PATH) ?? new Date();

    // hop incorrectly categorized as bus
    const hopRoutesFixed = await text(
        Readable.from(hopZip.readAsText(ROUTES_PATH))
            .pipe(parse({
                cast: true,
                columns: true
            }))
            .pipe(transform((row) => {
                if (row !== null && typeof row === "object" && "route_type" in row && row.route_type === 3) {
                    row.route_type = 0;
                }
                return row;
            }))
            .pipe(stringify({
                header: true
            }))
    );
    hopZip.updateFile(ROUTES_PATH, Buffer.from(hopRoutesFixed));
    // ideally this would use writeZipPromise, but it seems to be broken ("Invalid LOC header")
    hopZip.writeZip();
    await utimes(HOP_GTFS_PATH, hopMtime, hopMtime);
    console.log("GTFS errors corrected");
}

async function convertGTFStoJson():Promise<void>{
    const STOPS_PATH = "stops.txt";

    const hopZip = new AdmZip(HOP_GTFS_PATH);
    const mctsZip = new AdmZip(MCTS_GTFS_PATH);

    const stops : string[] = [];

    // TODO: update this to use csv-parse instead of csv-parser
    Readable.from(hopZip.readAsText(STOPS_PATH))
        .pipe(csv([
            'stop_id',
            'stop_code',
            'stop_name',
            'stop_desc',
            'stop_lat',
            'stop_lon',
            'stop_url',
            'location_type',
            'parent_station']))
        .on('data', (data: string): number => stops.push(data))
        .on('end', () => {})
        .on('error', (error: Error) => console.log(error));

    Readable.from(mctsZip.readAsText(STOPS_PATH))
        .pipe(csv([
            'stop_lat',
            'stop_code',
            'stop_lon',
            'timepoint',
            'stop_url',
            'stop_id',
            'stop_desc',
            'stop_name',
            'location_type',
            'zone_id']))
        .on('data', (data: string): number => stops.push(data))
        .on('end', async () => {
            const stopsJSON = JSON.stringify(stops);
            await writeFile(STOPS_OUTPUT_DIRECTORY, stopsJSON);})
        .on('error', (error: Error) => console.log(error));
}

async function main()
{
    console.log("Starting static GTFS update...");

    await mkdir(OTP_DIRECTORY, { recursive: true });

    const mctsChanged = await updateGtfsFeed("MCTS GTFS", MCTS_GTFS_URL, MCTS_GTFS_PATH);

    const hopChanged = await updateGtfsFeed("HOP GTFS", HOP_GTFS_URL, HOP_GTFS_PATH);

    const graphIsReal = await graphExists();

    const buildRequired = mctsChanged || hopChanged || !graphIsReal;

    if(buildRequired)
    {
        if(mctsChanged || hopChanged)
            console.log("One or more gtfs feeds updated");
        if(!graphIsReal)
            console.log("Graph does not exist yet");

        await fixGTFSErrors();

        console.log("OTP Graph building...");

        await buildOTPGraph();
        await convertGTFStoJson();

        console.log("\n GTFS update and Graph build successful!");
    }
    else
    {
        console.log("No changes needed");
    }
}

main().catch((err: unknown) => {(console.error("GTFS update failed: " + err));  process.exitCode = 1;});
