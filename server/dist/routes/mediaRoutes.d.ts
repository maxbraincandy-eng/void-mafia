import { Router } from 'express';
export interface MediaSource {
    post(id: string): Promise<{
        image_url: string | null;
        image_urls: string | null;
        audio_url: string | null;
        visibility: string | null;
        hidden: boolean;
        deleted_at: number | null;
    } | null>;
    story(id: string): Promise<{
        image_url: string | null;
        expires_at: number;
    } | null>;
    /** an event's cover ('cover') or one of its slides */
    event?(id: string, slot: string): Promise<string | null>;
}
export declare function createMediaRouter(source?: MediaSource): Router;
//# sourceMappingURL=mediaRoutes.d.ts.map