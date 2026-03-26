"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// index.ts
var index_exports = {};
__export(index_exports, {
  Template: () => Template
});
module.exports = __toCommonJS(index_exports);

// schemas/schema.ts
var import_zod = require("zod");
var Template = import_zod.z.object({
  name: import_zod.z.string().min(4, "Name must be at least 4 characters").max(100, "Name must be less than 100 characters"),
  description: import_zod.z.string().optional(),
  status: import_zod.z.enum(["active", "archived", "deprecated"]).optional(),
  path: import_zod.z.string(),
  version: import_zod.z.number().optional()
});
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  Template
});
