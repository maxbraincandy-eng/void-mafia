import { Router } from 'express';
export declare function createDecodeRouter(read?: (token: string) => Promise<{
    type: string;
    bytes: Buffer;
} | null>): Router;
//# sourceMappingURL=decodeRoutes.d.ts.map