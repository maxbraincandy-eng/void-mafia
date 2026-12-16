// One start command for both Railway services that read this repo-root railway.toml.
// The client service can end up reading this file instead of client/railway.toml (a wrong "Config File" path in its
// settings made every client deploy fail its health check for days, because the server entrypoint exited there for
// lack of the server's variables). So: a service whose name says "client" serves the built client; everything else
// is the server.
const name = process.env.RAILWAY_SERVICE_NAME ?? '';
if (/client/i.test(name)) {
  await import('../client/scripts/serve-dist.mjs');
} else {
  process.env.NODE_ENV = 'production';
  await import('../server/dist/index.js');
}
