const test = require("node:test");
const assert = require("node:assert/strict");
const router = require("../src/modules/templates/template.routes");

const authorizeExport = router.stack.find(layer => layer.route?.path === "/:id/export").route.stack[0].handle;

for (const role of ["STAFF", "INSTRUCTOR", "PC", "ADMIN"]) {
  test(`${role} can export a syllabus through the template export route`, () => {
    let allowed = false;
    authorizeExport({ user: { role } }, {
      status: () => assert.fail("Authenticated syllabus roles must be allowed to export"),
    }, () => { allowed = true; });
    assert.equal(allowed, true);
  });
}

for (const user of [undefined, {}, { role: "UNKNOWN" }]) {
  test(`template export rejects ${JSON.stringify(user) ?? "anonymous users"}`, () => {
    let status, body;
    authorizeExport({ user }, {
      status: (value) => { status = value; return { json: value => { body = value; } }; },
    }, () => assert.fail("Unrecognized roles must not export"));
    assert.equal(status, 403);
    assert.equal(body.error, "Forbidden: insufficient role");
  });
}
