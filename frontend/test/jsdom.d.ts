// Ambient shim: @types/jsdom is not installed in this workspace and installing it
// is out of scope; the node-environment hook tests only need the module to typecheck.
declare module "jsdom";
