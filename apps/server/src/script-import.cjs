// Keep script resolution in Node's own ESM loader, including when a host
// such as Vite transforms the server's import() expressions. Only native ESM
// invokes the per-generation resolve hook registered in scripts.js.
module.exports = (url) => import(url);
