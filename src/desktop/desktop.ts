import { readJson } from "../../sdk/src/response";
import { html } from "../../ui/page";
import { secret } from "../shared/protocol";
import { localDefaults } from "./desktop-policy";
import { KiB } from "../shared/limits";
import { cueService } from "./service";

export async function desktop(...args: Parameters<typeof cueService>) {
  const [url, vault, engine, options = {}] = args;
  const { policy = localDefaults, port = 0 } = options;
  const admin = secret();
  const page = html
    .replace(
      "<body>",
      options.windowAction ? '<body class="native">' : "<body>",
    )
    .replace("%%pairingPage%%", encodeURIComponent(options.pairingPage ?? ""));
  let busy = false;
  let server: Bun.Server<undefined>;
  const { execute, close, pause, cancel } = await cueService(
    url,
    vault,
    engine,
    {
      ...options,
      onClose() {
        if (!server) return;
        server.stop(true);
        options.onClose?.();
      },
    },
  );
  try {
    server = Bun.serve({
      hostname: "127.0.0.1",
      port,
      idleTimeout: 10,
      maxRequestBodySize: policy.controlKiB * KiB,
      async fetch(req) {
        if (
          req.headers.get("host") !== server.url.host ||
          req.url !== server.url.href
        )
          return new Response(null, { status: 403 });
        if (req.method === "GET") {
          const nonce = secret();
          return new Response(page.replaceAll("%%nonce%%", nonce), {
            headers: {
              "content-type": "text/html;charset=utf-8",
              "content-security-policy": `default-src 'none'; img-src data:; font-src data:; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; sandbox allow-same-origin allow-scripts allow-forms`,
              "referrer-policy": "same-origin",
              "permissions-policy":
                "camera=(), microphone=(), geolocation=(), display-capture=(), usb=(), serial=(), payment=()",
              "x-content-type-options": "nosniff",
              "cache-control": "no-store",
            },
          });
        }
        // Windows WebView2 can omit Origin on same-origin POSTs.
        const origin = req.headers.get("origin");
        const local =
          origin === null
            ? req.headers.get("sec-fetch-site") === "same-origin" &&
              req.headers.get("referer") === server.url.href
            : origin === server.url.origin;
        if (
          req.method !== "POST" ||
          !local ||
          req.headers.get("authorization") !== "Bearer " + admin
        )
          return new Response(null, { status: 403 });

        const windowAction = req.headers.get("x-window");
        if (windowAction !== null) {
          if (
            !options.windowAction ||
            (windowAction !== "minimize" && windowAction !== "maximize")
          )
            return new Response(null, { status: 400 });
          options.windowAction(windowAction);
          return new Response(null, { status: 204 });
        }
        if (req.headers.get("x-stop") === "pause") {
          pause();
          return Response.json({ ok: true });
        }
        if (req.headers.get("x-stop") === "cancel") {
          cancel();
          return Response.json({ ok: true });
        }
        if (req.headers.get("x-stop") === "quit") {
          return Response.json(await execute({ op: "quit" }));
        }
        if (busy) return new Response(null, { status: 409 });
        busy = true;
        try {
          const command = await readJson(req, policy.controlKiB * KiB);
          // Authenticated scans run in batches. Keep the shorter timeout for incoming data.
          server.timeout(req, 120);
          return Response.json(await execute(command));
        } catch {
          return Response.json(
            {
              error:
                "Action failed. Check the gateway, code and credential store.",
            },
            { status: 400 },
          );
        } finally {
          busy = false;
        }
      },
    });
  } catch (error) {
    close();
    throw error;
  }
  return { url: server.url.href + "#" + admin, close, pause, cancel };
}
