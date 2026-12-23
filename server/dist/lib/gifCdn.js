/**
 * Which links are a GIF we will show: the media hosts of the search providers (routes/gifRoutes.ts), and Tenor's —
 * its API is gone, but the GIFs already sent still load from there. Never any other address: the link becomes an
 * <img> on other people's phones.
 */
const HOSTS = ['klipy.com', 'klipy.co', 'giphy.com', 'tenor.com'];
export function isGifCdnUrl(url) {
    if (typeof url !== 'string' || url.length > 500)
        return false;
    try {
        const u = new URL(url);
        return u.protocol === 'https:' && !u.username && !u.password && HOSTS.some(h => u.hostname === h || u.hostname.endsWith(`.${h}`));
    }
    catch {
        return false;
    }
}
//# sourceMappingURL=gifCdn.js.map