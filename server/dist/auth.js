import { Router } from 'express';
import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import { Strategy as FacebookStrategy } from 'passport-facebook';
import AppleStrategy from 'passport-apple';
import { v4 as uuidv4 } from 'uuid';
import { sql } from './db.js';
import { getOrCreatePlayer } from './services/playerService.js';
import { bearerTokenFromHeader, issueSocketToken, verifySocketToken } from './services/socketAuth.js';
// ── DB helpers ────────────────────────────────────────────────────────
async function findUserIdByProvider(provider, providerUserId) {
    const rows = await sql `
    SELECT user_id FROM auth_accounts
    WHERE provider = ${provider} AND provider_user_id = ${providerUserId}
    LIMIT 1
  `;
    return rows[0]?.user_id ?? null;
}
async function upsertAuthAccount(userId, provider, providerUserId, email, displayName, avatarUrl) {
    const now = Date.now();
    await sql `
    INSERT INTO auth_accounts (id, user_id, provider, provider_user_id, email, display_name, avatar_url, created_at, updated_at)
    VALUES (${uuidv4()}, ${userId}, ${provider}, ${providerUserId}, ${email}, ${displayName}, ${avatarUrl}, ${now}, ${now})
    ON CONFLICT (provider, provider_user_id)
    DO UPDATE SET email = EXCLUDED.email, display_name = EXCLUDED.display_name, avatar_url = EXCLUDED.avatar_url, updated_at = EXCLUDED.updated_at
  `;
}
export async function getLinkedProviders(userId) {
    return sql `
    SELECT provider, email, display_name as "displayName"
    FROM auth_accounts WHERE user_id = ${userId}
  `;
}
async function findOrCreateOAuthUser(provider, providerUserId, email, displayName, avatarUrl) {
    // Check if this OAuth account is already linked to a user
    const existingUid = await findUserIdByProvider(provider, providerUserId);
    if (existingUid) {
        await upsertAuthAccount(existingUid, provider, providerUserId, email, displayName, avatarUrl);
        return existingUid;
    }
    // New OAuth user — create a fresh player record
    const newUid = `oauth_${provider.slice(0, 2)}_` + uuidv4().replace(/-/g, '').slice(0, 16);
    const sanitizedName = displayName.slice(0, 24) || 'Player';
    await getOrCreatePlayer(newUid, sanitizedName);
    await upsertAuthAccount(newUid, provider, providerUserId, email, displayName, avatarUrl);
    return newUid;
}
async function linkProviderToUser(userId, provider, providerUserId, email, displayName, avatarUrl) {
    // Check if this OAuth identity is already linked to a different account
    const existingUid = await findUserIdByProvider(provider, providerUserId);
    if (existingUid && existingUid !== userId) {
        return { ok: false, error: 'This account is already linked to a different player.' };
    }
    await upsertAuthAccount(userId, provider, providerUserId, email, displayName, avatarUrl);
    return { ok: true };
}
// ── Passport configuration ────────────────────────────────────────────
export function configurePassport() {
    // Passport serialize/deserialize are required even though we use stateless session uid
    passport.serializeUser((user, done) => done(null, user));
    passport.deserializeUser((user, done) => done(null, user));
    const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID ?? '';
    const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET ?? '';
    const FACEBOOK_APP_ID = process.env.FACEBOOK_APP_ID ?? '';
    const FACEBOOK_APP_SECRET = process.env.FACEBOOK_APP_SECRET ?? '';
    // Strip trailing slash to avoid double-slash in callback URL
    const SERVER_PUBLIC_URL = (process.env.SERVER_PUBLIC_URL ?? '').replace(/\/+$/, '');
    const googleCallbackURL = `${SERVER_PUBLIC_URL}/api/auth/google/callback`;
    const facebookCallbackURL = `${SERVER_PUBLIC_URL}/api/auth/facebook/callback`;
    console.log(`[Auth] Google callback URL = ${googleCallbackURL}`);
    if (!SERVER_PUBLIC_URL) {
        console.warn('[Auth] WARNING: SERVER_PUBLIC_URL is not set — OAuth callbacks will use the wrong host in production');
    }
    if (GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET) {
        passport.use(new GoogleStrategy({
            clientID: GOOGLE_CLIENT_ID,
            clientSecret: GOOGLE_CLIENT_SECRET,
            callbackURL: googleCallbackURL,
        }, async (_accessToken, _refreshToken, profile, done) => {
            try {
                const email = profile.emails?.[0]?.value ?? null;
                const displayName = profile.displayName || profile.name?.givenName || 'Player';
                const avatarUrl = profile.photos?.[0]?.value ?? null;
                done(null, { provider: 'google', providerUserId: profile.id, email, displayName, avatarUrl });
            }
            catch (e) {
                done(e);
            }
        }));
    }
    if (FACEBOOK_APP_ID && FACEBOOK_APP_SECRET) {
        passport.use(new FacebookStrategy({
            clientID: FACEBOOK_APP_ID,
            clientSecret: FACEBOOK_APP_SECRET,
            callbackURL: facebookCallbackURL,
            profileFields: ['id', 'displayName', 'emails', 'photos'],
        }, async (_accessToken, _refreshToken, profile, done) => {
            try {
                const email = profile.emails?.[0]?.value ?? null;
                const displayName = profile.displayName || 'Player';
                const avatarUrl = profile.photos?.[0]?.value ?? null;
                done(null, { provider: 'facebook', providerUserId: profile.id, email, displayName, avatarUrl });
            }
            catch (e) {
                done(e);
            }
        }));
    }
    const APPLE_CLIENT_ID = process.env.APPLE_CLIENT_ID ?? '';
    const APPLE_TEAM_ID = process.env.APPLE_TEAM_ID ?? '';
    const APPLE_KEY_ID = process.env.APPLE_KEY_ID ?? '';
    // Private key from .p8 file — newlines stored as literal \n in Railway env var
    const APPLE_PRIVATE_KEY = (process.env.APPLE_PRIVATE_KEY ?? '').replace(/\\n/g, '\n');
    const appleCallbackURL = `${SERVER_PUBLIC_URL}/api/auth/apple/callback`;
    if (APPLE_CLIENT_ID && APPLE_TEAM_ID && APPLE_KEY_ID && APPLE_PRIVATE_KEY) {
        passport.use(new AppleStrategy({
            clientID: APPLE_CLIENT_ID,
            teamID: APPLE_TEAM_ID,
            keyID: APPLE_KEY_ID,
            privateKeyString: APPLE_PRIVATE_KEY,
            callbackURL: appleCallbackURL,
            scope: ['name', 'email'],
            passReqToCallback: false,
        }, async (_accessToken, _refreshToken, idToken, _profile, done) => {
            try {
                // Apple only provides name/email on the very first login via idToken
                const sub = idToken.sub;
                const email = idToken.email ?? null;
                // Name is in profile on first auth only (Apple quirk)
                const firstName = _profile?.name?.firstName ?? '';
                const lastName = _profile?.name?.lastName ?? '';
                const displayName = [firstName, lastName].filter(Boolean).join(' ').trim() || email?.split('@')[0] || 'Player';
                done(null, { provider: 'apple', providerUserId: sub, email, displayName, avatarUrl: null });
            }
            catch (e) {
                done(e);
            }
        }));
    }
}
// ── Auth Router ───────────────────────────────────────────────────────
export function createAuthRouter() {
    const router = Router();
    // GET /api/auth/me — return uid if logged in via OAuth
    router.get('/me', (req, res) => {
        if (req.session.uid) {
            res.json({ ok: true, uid: req.session.uid, username: req.session.username });
        }
        else {
            res.json({ ok: false });
        }
    });
    // Mint a socket credential only from an OAuth session verified by this server.
    router.get('/socket-ticket', async (req, res) => {
        if (!req.session.uid) {
            res.status(401).json({ ok: false, error: 'Not authenticated.' });
            return;
        }
        res.json({ ok: true, sessionToken: await issueSocketToken(req.session.uid) });
    });
    // GET /api/auth/logout
    router.post('/logout', async (req, res) => {
        try {
            const uid = (await verifySocketToken(bearerTokenFromHeader(req.headers.authorization))) ?? req.session.uid;
            if (uid)
                await sql `UPDATE players SET auth_version = auth_version + 1 WHERE id = ${uid}`;
            req.session.destroy(() => res.json({ ok: true }));
        }
        catch {
            res.status(500).json({ ok: false, error: 'Could not end the session.' });
        }
    });
    // ── Google ──────────────────────────────────────────────────────
    // Resolve callbackURL at request time so Railway env var changes
    // take effect without a restart, and the startup-time value never
    // gets stale.
    function getGoogleCallbackURL() {
        const base = (process.env.SERVER_PUBLIC_URL ?? '').replace(/\/+$/, '');
        const url = `${base}/api/auth/google/callback`;
        console.log(`[Auth] Google callback URL = ${url}`);
        return url;
    }
    router.get('/google', (req, res, next) => {
        if (req.query.link === '1' && req.session.uid) {
            req.session.linkUid = req.session.uid;
        }
        passport.authenticate('google', {
            scope: ['profile', 'email'],
            session: false,
            callbackURL: getGoogleCallbackURL(),
        })(req, res, next);
    });
    router.get('/google/callback', (req, res, next) => {
        passport.authenticate('google', {
            session: false,
            callbackURL: getGoogleCallbackURL(),
            failureRedirect: `${process.env.CLIENT_URL ?? ''}/?oauth_error=1`,
        })(req, res, next);
    }, async (req, res) => {
        const CLIENT_URL = process.env.CLIENT_URL ?? '';
        try {
            const profile = req.user;
            const linkUid = req.session.linkUid;
            if (linkUid) {
                req.session.linkUid = undefined;
                const result = await linkProviderToUser(linkUid, profile.provider, profile.providerUserId, profile.email, profile.displayName, profile.avatarUrl);
                if (!result.ok) {
                    return res.redirect(`${CLIENT_URL}/?oauth_error=${encodeURIComponent(result.error ?? 'Link failed')}`);
                }
                return res.redirect(`${CLIENT_URL}/?oauth_linked=google`);
            }
            const uid = await findOrCreateOAuthUser(profile.provider, profile.providerUserId, profile.email, profile.displayName, profile.avatarUrl);
            const rows = await sql `SELECT username FROM players WHERE id = ${uid} LIMIT 1`;
            req.session.uid = uid;
            req.session.username = rows[0]?.username ?? 'Player';
            // Explicitly save session before redirect so the cookie is flushed
            await new Promise((resolve, reject) => req.session.save(err => (err ? reject(err) : resolve())));
            res.redirect(`${CLIENT_URL}/?oauth_success=1`);
        }
        catch (e) {
            console.error('[Auth] Google callback error', e);
            res.redirect(`${process.env.CLIENT_URL ?? ''}/?oauth_error=1`);
        }
    });
    // ── Facebook ─────────────────────────────────────────────────────
    router.get('/facebook', (req, res, next) => {
        if (req.query.link === '1' && req.session.uid) {
            req.session.linkUid = req.session.uid;
        }
        passport.authenticate('facebook', { scope: ['email'], session: false })(req, res, next);
    });
    router.get('/facebook/callback', passport.authenticate('facebook', { session: false, failureRedirect: `${process.env.CLIENT_URL ?? ''}/?oauth_error=1` }), async (req, res) => {
        const CLIENT_URL = process.env.CLIENT_URL ?? '';
        try {
            const profile = req.user;
            const linkUid = req.session.linkUid;
            if (linkUid) {
                req.session.linkUid = undefined;
                const result = await linkProviderToUser(linkUid, profile.provider, profile.providerUserId, profile.email, profile.displayName, profile.avatarUrl);
                if (!result.ok) {
                    return res.redirect(`${CLIENT_URL}/?oauth_error=${encodeURIComponent(result.error ?? 'Link failed')}`);
                }
                return res.redirect(`${CLIENT_URL}/?oauth_linked=facebook`);
            }
            const uid = await findOrCreateOAuthUser(profile.provider, profile.providerUserId, profile.email, profile.displayName, profile.avatarUrl);
            const rows = await sql `SELECT username FROM players WHERE id = ${uid} LIMIT 1`;
            req.session.uid = uid;
            req.session.username = rows[0]?.username ?? 'Player';
            res.redirect(`${CLIENT_URL}/?oauth_success=1`);
        }
        catch (e) {
            console.error('[Auth] Facebook callback error', e);
            res.redirect(`${process.env.CLIENT_URL ?? ''}/?oauth_error=1`);
        }
    });
    // ── Apple ──────────────────────────────────────────────────────
    // Apple sends the callback as a POST (form submission), not GET
    router.get('/apple', (req, res, next) => {
        if (req.query.link === '1' && req.session.uid) {
            req.session.linkUid = req.session.uid;
        }
        passport.authenticate('apple', { session: false })(req, res, next);
    });
    router.post('/apple/callback', passport.authenticate('apple', {
        session: false,
        failureRedirect: `${process.env.CLIENT_URL ?? ''}/?oauth_error=1`,
    }), async (req, res) => {
        const CLIENT_URL = process.env.CLIENT_URL ?? '';
        try {
            const profile = req.user;
            const linkUid = req.session.linkUid;
            if (linkUid) {
                req.session.linkUid = undefined;
                const result = await linkProviderToUser(linkUid, profile.provider, profile.providerUserId, profile.email, profile.displayName, profile.avatarUrl);
                if (!result.ok) {
                    return res.redirect(`${CLIENT_URL}/?oauth_error=${encodeURIComponent(result.error ?? 'Link failed')}`);
                }
                return res.redirect(`${CLIENT_URL}/?oauth_linked=apple`);
            }
            const uid = await findOrCreateOAuthUser(profile.provider, profile.providerUserId, profile.email, profile.displayName, profile.avatarUrl);
            const rows = await sql `SELECT username FROM players WHERE id = ${uid} LIMIT 1`;
            req.session.uid = uid;
            req.session.username = rows[0]?.username ?? 'Player';
            await new Promise((resolve, reject) => req.session.save(err => (err ? reject(err) : resolve())));
            res.redirect(`${CLIENT_URL}/?oauth_success=1`);
        }
        catch (e) {
            console.error('[Auth] Apple callback error', e);
            res.redirect(`${process.env.CLIENT_URL ?? ''}/?oauth_error=1`);
        }
    });
    // Start OAuth linking only for the identity proven by a signed socket credential.
    router.post('/init-link', async (req, res) => {
        const uid = await verifySocketToken(bearerTokenFromHeader(req.headers.authorization));
        if (!uid) {
            res.status(401).json({ ok: false, error: 'Not authenticated.' });
            return;
        }
        req.session.linkUid = uid;
        req.session.uid = uid;
        req.session.save(err => {
            if (err) {
                res.status(500).json({ ok: false, error: 'Could not start account linking.' });
                return;
            }
            res.json({ ok: true });
        });
    });
    // ── Linked accounts (for profile page) ───────────────────────────
    router.get('/linked', async (req, res) => {
        const uid = (await verifySocketToken(bearerTokenFromHeader(req.headers.authorization))) ?? req.session.uid;
        if (!uid) {
            res.status(401).json({ ok: false, error: 'Not authenticated.' });
            return;
        }
        try {
            const providers = await getLinkedProviders(uid);
            res.json({ ok: true, providers });
        }
        catch {
            res.status(500).json({ ok: false, error: 'DB error' });
        }
    });
    // DELETE /api/auth/unlink/:provider
    router.delete('/unlink/:provider', async (req, res) => {
        const uid = (await verifySocketToken(bearerTokenFromHeader(req.headers.authorization))) ?? req.session.uid;
        if (!uid) {
            res.status(401).json({ ok: false, error: 'Not authenticated.' });
            return;
        }
        const provider = String(req.params.provider ?? '');
        if (!['google', 'facebook', 'apple'].includes(provider)) {
            res.status(400).json({ ok: false, error: 'Invalid provider.' });
            return;
        }
        try {
            const [player] = await sql `SELECT password_hash FROM players WHERE id = ${uid} LIMIT 1`;
            const providers = await getLinkedProviders(uid);
            if (providers.length <= 1 && !player?.password_hash) {
                res.status(400).json({ ok: false, error: 'Add another sign-in method before disconnecting this one.' });
                return;
            }
            await sql `DELETE FROM auth_accounts WHERE user_id = ${uid} AND provider = ${provider}`;
            res.json({ ok: true });
        }
        catch {
            res.status(500).json({ ok: false, error: 'DB error' });
        }
    });
    return router;
}
//# sourceMappingURL=auth.js.map