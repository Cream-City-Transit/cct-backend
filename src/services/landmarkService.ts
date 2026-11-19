import {BoundingBox, Landmark} from "../types/landmarks";


const OVERPASS_URL = "https://overpass-api.de/api/interpreter"

const CACHE_LIFETIME =  24 * 60 * 60 * 1000; //24 hours

let landmarkCache: Landmark[] = [];
let lastUpdated = 0;

export async function refreshLandmarks(): Promise<void>
{
    const query =`
        [out:json][timeout:60];
        
        area["wikidata"="Q37836"]->.milwaukee;
        
        
        (
            nwr(area.milwaukee)["amenity"]["name"];
            nwr(area.milwaukee)["tourism"]["name"];
            nwr(area.milwaukee)["leisure"]["name"];
            nwr(area.milwaukee)["shop"]["name"];
            nwr(area.milwaukee)["historic"]["name"];
        );
        
        
        out center qt;
    `;

    const response = await fetch(OVERPASS_URL, {
        method: "POST",

        headers:{ "ContentType": "application/x-www-form-urlencoded",
            "Accept": "application/json",
            "User-Agent": "CreamCityTransit (UWM capstone project)"
        },

        body: new URLSearchParams({data: query})
    });

    if(!response.ok)
    {
        const errorText =
            await response.text();

        console.error(
            "Overpass HTTP error:",
            response.status,
            response.statusText
        );

        console.error(
            "Overpass response:",
            errorText
        );

        throw new Error(
            `Overpass API response failed: ${response.status}`
        );
    }

    const data:any = await response.json();

    const landmarks:Landmark[] = data.elements.map((landmark:any) => {
        const lat = landmark.lat ? landmark.lat : landmark.center?.lat;
        const lon = landmark.lon ? landmark.lon : landmark.center?.lon;

        if(lat === undefined || lon === undefined)
            return null;

        let category = "";
        let type = "";

        if(landmark.tags.amenity)
        {
            category = "amenity";
            type = landmark.tags.amenity;
        } else if(landmark.tags.tourism)
        {
            category = "tourism";
            type = landmark.tags.tourism;
        } else if (landmark.tags.leisure)
        {
            category = "leisure";
            type = landmark.tags.leisure;
        } else if (landmark.tags.shop)
        {
            category = "shop";
            type = landmark.tags.shop;
        } else if (landmark.tags.historic)
        {
            category = "historic";
            type = landmark.tags.historic;
        }

        return {id: `${landmark.type}/${landmark.id}`,
            name: landmark.tags.name,
            lat,
            lon,
            category,
            type
        };
    }).filter((landmark: Landmark | null): landmark is Landmark => landmark !== null);

    
    landmarkCache = landmarks;
    
    lastUpdated = Date.now();

    console.log(`landmark cache refreshed: ${landmarkCache.length} landmarks`);
}

export async function getLandmarks(bounds: BoundingBox): Promise<Landmark[]>
{
    const cacheExpired = Date.now() - lastUpdated > CACHE_LIFETIME;

    if(landmarkCache.length === 0 || cacheExpired)
        await refreshLandmarks();
    
    return landmarkCache.filter(
        landmark => 
            landmark.lat >= bounds.south &&
            landmark.lat <= bounds.north &&
            landmark.lon >= bounds.west &&
            landmark.lon <= bounds.east
    );
}

