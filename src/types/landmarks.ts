export type BoundingBox = 
    {
        south: number;
        west: number;
        north: number;
        east:number;
    };
    
export type Landmark = 
    {
        id: number;
        name: string;
        lat: number;
        lon: number;
        category: string;
        type: string;
    };