import {mkdir, writeFile, rename, rm, stat, utimes, readFile} from "node:fs/promises";

import path from "node:path";

import {graphExists, buildOTPGraph} from "./updateOTP.js";

import {Readable} from "node:stream";

import AdmZip from "adm-zip";

import {parse} from "csv-parse";
import {parse as parseSync} from "csv-parse/sync";
import {transform} from "stream-transform";
import {stringify} from "csv-stringify";

import {text} from "node:stream/consumers";
import csv from "csv-parser";

const MCTS_GTFS_URL = "https://kamino.mcts.org/gtfs/google_transit.zip";

const HOP_GTFS_URL = "https://thehopmke.transloc.com/Secure/Admin/Reports/GTFSDownload.aspx";

const OTP_DIRECTORY = path.join(process.cwd(), "otp");

const MCTS_GTFS_PATH = path.join(OTP_DIRECTORY, "mcts-gtfs.zip");

const HOP_GTFS_PATH = path.join(OTP_DIRECTORY, "hop-gtfs.zip");

const UWM_GTFS_PATH = path.join(OTP_DIRECTORY, "uwm-gtfs.zip");

const STOPS_OUTPUT_DIRECTORY = path.join(OTP_DIRECTORY, "stops.json");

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

async function updateSyntheticGtfsFeed(name: string, destination: string): Promise<Boolean> {
    console.log(`Checking ${name}...\n`);

    // uwm-gtfs.zip should be generated from OTP_DIRECTORY/uwm-gtfs/
    const dir = destination.slice(0, -4);

    const sd = (parseSync(
        await readFile(path.join(dir, "feed_info.txt")),
        {columns: true}
    ) as {feed_start_date?: string}[])[0]?.feed_start_date ?? "";
    if (!/^\d{8}$/.test(sd)) throw new Error(`${name} feed_start_date "${sd}" is invalid`);
    const startDate = new Date(
        Number(sd.slice(0, 4)),
        Number(sd.slice(4, 6)) - 1,
        Number(sd.slice(6, 8))
    );

    const existingModified = await getLastModified(destination);
    if (existingModified !== null && existingModified.getTime() >= startDate.getTime()) {
        console.log(`${name}: No changes needed`);
        return false;
    }

    const destZip = new AdmZip();
    await destZip.addLocalFolderPromise(dir);
    await destZip.writeZipPromise(destination);

    console.log(`${name}: zipped files into ${destination}`);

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
    const csv = require('csv-parser');
    const AdmZip = require("adm-zip");
    const hopZip = new AdmZip("./otp/hop-gtfs.zip");
    const mctsZip = new AdmZip("./otp/mcts-gtfs.zip");
    const uwmZip = new AdmZip("./otp/uwm-gtfs.zip");
    const hopFile = hopZip.getEntry("stops.txt");
    const mctsFile = mctsZip.getEntry("stops.txt");
    const uwmFile = uwmZip.getEntry("stops.txt");
    const csvHopBuffer = hopZip.readFile(hopFile);
    const csvMCTSBuffer = mctsZip.readFile(mctsFile);
    const csvUWMBuffer = uwmZip.readFile(uwmFile);
    const stops : string[] = [];

    Readable.from(csvHopBuffer.toString('utf-8'))
        .pipe(csv({
            headers: [ 'id', null, 'name', null, 'lat', 'lon', null, null, null],
            skipLines: 1
        }))
        .on('data', (data:string):number => stops.push(data))
        .on('end', () => {})
        .on('error', (error: Error) => console.log(error));
    Readable.from(csvUWMBuffer.toString('utf-8'))
        .pipe(csv({
            headers: ['id', 'name', 'lat', 'lon'],
            skipLines: 1
        }))
        .on('data', (data: string): number => stops.push(data))
        .on('end', async () => {})
        .on('error', (error: Error) => console.log(error));
    Readable.from(csvMCTSBuffer.toString('utf-8'))
        .pipe(csv({
            headers: ['lat', 'code', 'lon', null, null, 'id', null, 'name', null, null],
            skipLines: 1
        }))
        .on('data', (data: string): number => stops.push(data))
        .on('end', async () => {
            const stopsJSON = JSON.stringify(stops);
            await writeFile(STOPS_OUTPUT_DIRECTORY, stopsJSON);})
        .on('error', (error: Error) => console.log(error));
}

async function main() {
    console.log("Starting static GTFS update...");

    await mkdir(OTP_DIRECTORY, { recursive: true });

    const mctsChanged = await updateGtfsFeed("MCTS GTFS", MCTS_GTFS_URL, MCTS_GTFS_PATH);

    const hopChanged = await updateGtfsFeed("Hop GTFS", HOP_GTFS_URL, HOP_GTFS_PATH);

    const uwmChanged = await updateSyntheticGtfsFeed("Prowl Line GTFS", UWM_GTFS_PATH);

    const graphIsReal = await graphExists();

    const buildRequired = mctsChanged || hopChanged || uwmChanged || !graphIsReal;

    if (buildRequired) {
        if (mctsChanged || hopChanged || uwmChanged)
            console.log("One or more gtfs feeds updated");
        if (!graphIsReal)
            console.log("Graph does not exist yet");

        await fixGTFSErrors();

        console.log("OTP Graph building...");

        await buildOTPGraph();
        await convertGTFStoJson();

        console.log("\n GTFS update and Graph build successful!");
    } else console.log("No changes needed");
}

main().catch((err: unknown) => {(console.error("GTFS update failed: " + err));  process.exitCode = 1;});
