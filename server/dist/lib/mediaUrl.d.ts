/** A cheap fingerprint: the length and the two ends (hashing nine megabytes on every feed would cost more than it saves). */
export declare function mediaVersion(dataUrl: string): string;
export interface Servable {
    servable: boolean;
}
/** `slot`: "i0".."i5" for a post's pictures, "a" for its recording. */
export declare function lightPostMedia(postId: string, slot: string, value: string | null | undefined, servable: boolean): string | null;
export declare function lightStoryImage(storyId: string, value: string | null | undefined): string | null;
/** What a browser needs to show a stored picture or play a stored sound, or null when it is not one we serve. */
export declare function decodeMedia(dataUrl: string | null | undefined): {
    type: string;
    bytes: Buffer;
} | null;
/** A post's pictures, as the feed lists them: the "image_urls" array when there is one, else the single column. */
export declare function postImages(imageUrls: unknown, single: string | null): string[];
//# sourceMappingURL=mediaUrl.d.ts.map