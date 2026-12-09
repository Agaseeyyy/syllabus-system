const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const path = require("node:path");

const SRC = path.resolve(__dirname, "../src");
const {
  createSafeLookup,
  fetchUrlSource,
  isBlockedAddress,
  resolveAndValidate,
} = require(path.join(SRC, "modules/annotations/sources"));

// A resolver stub: every hostname in `map` answers with the given addresses.
function lookupFrom(map) {
  const calls = [];
  const lookup = async (hostname, options) => {
    calls.push({ hostname, options });
    const value = map[hostname];
    if (!value) throw Object.assign(new Error("ENOTFOUND"), { code: "ENOTFOUND" });
    return (Array.isArray(value) ? value : [value]).map(address => ({ address, family: address.includes(":") ? 6 : 4 }));
  };
  lookup.calls = calls;
  return lookup;
}

test("address matrix: loopback, private, link-local, CGNAT, multicast and metadata are blocked", () => {
  const blocked = [
    "127.0.0.1", "127.1.2.3", "10.0.0.5", "172.16.4.4", "172.31.255.255",
    "192.168.0.1", "169.254.169.254", "100.64.0.9", "0.0.0.0", "224.0.0.1",
    "240.0.0.1", "198.18.0.2", "::1", "::", "fd00::1", "fc00::abcd",
    "fe80::1", "ff02::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1",
  ];
  for (const address of blocked) {
    assert.equal(isBlockedAddress(address), true, `${address} must be blocked`);
  }
  const allowed = ["8.8.8.8", "93.184.216.34", "203.0.114.5", "2606:4700:4700::1111"];
  for (const address of allowed) {
    assert.equal(isBlockedAddress(address), false, `${address} must be allowed`);
  }
});

test("URL validation: protocol, hostname and every resolved address are checked", async () => {
  await assert.rejects(() => resolveAndValidate("file:///etc/passwd"), /http\(s\)/);
  await assert.rejects(() => resolveAndValidate("ftp://example.com/x"), /http\(s\)/);
  await assert.rejects(() => resolveAndValidate("not a url"), /valid http\(s\) URL/);
  await assert.rejects(() => resolveAndValidate("http://localhost:8080/"), /not allowed/);
  await assert.rejects(() => resolveAndValidate("http://127.0.0.1/"), /not allowed/);
  await assert.rejects(() => resolveAndValidate("http://169.254.169.254/latest/meta-data/"), /not allowed/);
  await assert.rejects(() => resolveAndValidate("http://[::1]/"), /not allowed/);
  await assert.rejects(() => resolveAndValidate("http://metadata.google.internal/"), /not allowed/);

  // A public-looking hostname that resolves into the private space is refused,
  // including when only the second address is private.
  await assert.rejects(
    () => resolveAndValidate("http://internal.example.com/", lookupFrom({ "internal.example.com": ["93.184.216.34", "10.1.2.3"] })),
    /resolves to a private or reserved address/,
  );
  await assert.rejects(
    () => resolveAndValidate("http://nope.example.com/", lookupFrom({})),
    /could not be resolved/,
  );
  const ok = await resolveAndValidate("https://public.example.com/page", lookupFrom({ "public.example.com": "93.184.216.34" }));
  assert.equal(ok.href, "https://public.example.com/page");
});

test("a loopback server is refused before any request reaches it", async () => {
  let requests = 0;
  const server = http.createServer((req, res) => {
    requests += 1;
    res.end("<html><body>secret</body></html>");
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    await assert.rejects(() => fetchUrlSource(`http://127.0.0.1:${port}/`), /not allowed/);
    await assert.rejects(() => fetchUrlSource(`http://localhost:${port}/`), /not allowed/);
    assert.equal(requests, 0, "the stub server must never see a request");
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test("connect-time lookup refuses blocked addresses even after a public pre-check", async () => {
  const rebinding = createSafeLookup(async () => [{ address: "127.0.0.1", family: 4 }]);
  const call = (hostname = "rebind.example.com") => new Promise((resolve, reject) => {
    rebinding(hostname, { all: true }, (error, addresses) => (error ? reject(error) : resolve(addresses)));
  });

  await assert.rejects(call, error => error.code === "EBLOCKED" && /127\.0\.0\.1/.test(error.message));

  const matrix = [
    ["93.184.216.34", false],
    ["10.1.2.3", true],
    ["169.254.169.254", true],
    ["::ffff:127.0.0.1", true],
    ["::1", true],
    ["2606:4700:4700::1111", false],
  ];
  for (const [address, blocked] of matrix) {
    const lookup = createSafeLookup(async () => [{ address, family: address.includes(":") ? 6 : 4 }]);
    const result = await new Promise(resolve => lookup("host.example", { all: false }, (error, resolved) =>
      resolve(error ? { blocked: true, code: error.code } : { blocked: false, resolved })));
    assert.equal(result.blocked, blocked, `${address}: expected blocked=${blocked}`);
  }

  const publicLookup = createSafeLookup(async () => [{ address: "93.184.216.34", family: 4 }]);
  const single = await new Promise((resolve, reject) => publicLookup("host.example", {}, (error, address, family) =>
    (error ? reject(error) : resolve({ address, family }))));
  assert.deepEqual(single, { address: "93.184.216.34", family: 4 });
});

test("a redirect to a blocked address is refused on the hop, not followed", async () => {
  const request = async target => {
    assert.equal(target.href, "https://public.example.com/start");
    return { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data/" }, body: "" };
  };
  await assert.rejects(
    () => fetchUrlSource("https://public.example.com/start", { lookup: lookupFrom({ "public.example.com": "93.184.216.34" }), request }),
    /not allowed/,
  );
});

test("a rebinding host is refused at connect time, before the socket dials", async () => {
  // The pre-check sees a public address; the connect-time lookup sees loopback.
  let answers = 0;
  const rebindingLookup = async (hostname, options) => {
    answers += 1;
    if (options?.all && answers > 1) return [{ address: "127.0.0.1", family: 4 }];
    return [{ address: "93.184.216.34", family: 4 }];
  };
  const request = async (target, { lookup }) => {
    await new Promise((resolve, reject) => lookup(target.hostname, { all: true }, (error) => (error ? reject(error) : resolve())));
    throw new Error("the socket must never be dialed");
  };
  await assert.rejects(
    () => fetchUrlSource("https://rebind.example.com/page", { lookup: rebindingLookup, request }),
    /resolves to a private or reserved address/,
  );
});

test("redirects are capped at three hops", async () => {
  let hops = 0;
  const request = async target => {
    hops += 1;
    return { status: 302, headers: { location: `${target.href}/next` }, body: "" };
  };
  const source = await fetchUrlSource("https://public.example.com/a", {
    lookup: lookupFrom({ "public.example.com": "93.184.216.34" }),
    request,
  });
  assert.equal(source.state, "pending");
  assert.match(source.message, /redirected too many times/);
  assert.equal(hops, 4, "the original request plus three redirects");
});

test("an allowed page is stored as a ready snapshot with its fetch date", async () => {
  const request = async () => ({
    status: 200,
    headers: { "content-type": "text/html" },
    body: "<html><body><p>Gender and development policy</p></body></html>",
  });
  const source = await fetchUrlSource("https://public.example.com/policy", {
    lookup: lookupFrom({ "public.example.com": "93.184.216.34" }),
    request,
  });
  assert.equal(source.state, "ready");
  assert.match(source.text, /Gender and development policy/);
  assert.ok(source.fetchedAt);
});
